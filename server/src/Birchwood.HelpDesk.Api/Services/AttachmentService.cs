using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Api.Data;
using Birchwood.HelpDesk.Api.Domain;
using Birchwood.HelpDesk.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Birchwood.HelpDesk.Api.Services;

public enum ScanOutcome { NotScanned, Clean, Infected, Error }

public sealed record ScanResult(ScanOutcome Outcome, string? Detail = null);

/// <summary>Antivirus hook. Every upload is scanned before it is stored; anything but Clean/NotScanned is refused.</summary>
public interface IAttachmentScanner
{
    Task<ScanResult> ScanAsync(string path, CancellationToken ct);
}

/// <summary>Development default: no scanning by the app.</summary>
public sealed class NoAttachmentScanner : IAttachmentScanner
{
    public Task<ScanResult> ScanAsync(string path, CancellationToken ct) => Task.FromResult(new ScanResult(ScanOutcome.NotScanned));
}

/// <summary>
/// Runs a configured command-line scanner (for example Microsoft Defender: MpCmdRun.exe -Scan -ScanType 3 -File {file} -DisableRemediation).
/// Fails closed: a timeout, an unknown exit code or a file removed by real-time protection all refuse the upload.
/// </summary>
public sealed partial class CommandLineAttachmentScanner(IOptions<AttachmentOptions> options, ILogger<CommandLineAttachmentScanner> log) : IAttachmentScanner
{
    public async Task<ScanResult> ScanAsync(string path, CancellationToken ct)
    {
        var o = options.Value.Scanner;
        if (!File.Exists(path)) return new ScanResult(ScanOutcome.Infected, "Removed by real-time protection");
        var psi = new System.Diagnostics.ProcessStartInfo(o.Command!)
        {
            UseShellExecute = false, RedirectStandardOutput = true, RedirectStandardError = true, CreateNoWindow = true,
        };
        foreach (var a in o.Arguments) psi.ArgumentList.Add(a.Replace("{file}", path, StringComparison.Ordinal));
        try
        {
            using var p = System.Diagnostics.Process.Start(psi) ?? throw new InvalidOperationException("Scanner did not start.");
            using var timeout = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timeout.CancelAfter(TimeSpan.FromSeconds(Math.Max(5, o.TimeoutSeconds)));
            var stdout = p.StandardOutput.ReadToEndAsync(timeout.Token);
            _ = p.StandardError.ReadToEndAsync(timeout.Token);
            try { await p.WaitForExitAsync(timeout.Token); }
            catch (OperationCanceledException) when (!ct.IsCancellationRequested)
            {
                p.Kill(entireProcessTree: true);
                return new ScanResult(ScanOutcome.Error, "Scanner timed out");
            }
            var output = await stdout;
            if (!File.Exists(path)) return new ScanResult(ScanOutcome.Infected, "Removed by real-time protection");
            if (o.CleanExitCodes.Contains(p.ExitCode)) return new ScanResult(ScanOutcome.Clean);
            if (o.InfectedExitCodes.Contains(p.ExitCode)) return new ScanResult(ScanOutcome.Infected, FirstLine(output));
            LogScannerExit(log, p.ExitCode);
            return new ScanResult(ScanOutcome.Error, $"Scanner exit code {p.ExitCode}");
        }
        catch (Exception ex) when (ex is System.ComponentModel.Win32Exception or InvalidOperationException or IOException)
        {
            LogScannerFailed(log, ex);
            return new ScanResult(ScanOutcome.Error, "Scanner could not run");
        }
    }

    private static string? FirstLine(string s)
    {
        var line = s.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries).FirstOrDefault(l => l.Length > 0);
        return line is { Length: > 150 } ? line[..150] : line;
    }

    [LoggerMessage(Level = LogLevel.Error, Message = "Attachment scanner returned unexpected exit code {ExitCode}")]
    private static partial void LogScannerExit(ILogger logger, int exitCode);

    [LoggerMessage(Level = LogLevel.Error, Message = "Attachment scanner failed to run")]
    private static partial void LogScannerFailed(ILogger logger, Exception ex);
}

public sealed record AttachmentDownload(string Path, string ContentType, string FileName);

public sealed class AttachmentService(
    HelpDeskDbContext db, TicketService tickets, IAttachmentScanner scanner,
    IOptions<AttachmentOptions> options, IWebHostEnvironment env, TimeProvider clock)
{
    private sealed record FileKind(string ContentType, Func<byte[], int, bool> Matches);

    private static bool StartsWith(byte[] b, int n, params byte[] sig) => n >= sig.Length && b.AsSpan(0, sig.Length).SequenceEqual(sig);
    private static readonly byte[] Zip = [0x50, 0x4B, 0x03, 0x04];

    /// <summary>Allowed types. The file's first bytes must match its extension; the browser's content type is ignored.</summary>
    private static readonly Dictionary<string, FileKind> Allowed = new(StringComparer.OrdinalIgnoreCase)
    {
        [".png"] = new("image/png", (b, n) => StartsWith(b, n, 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)),
        [".jpg"] = new("image/jpeg", (b, n) => StartsWith(b, n, 0xFF, 0xD8, 0xFF)),
        [".jpeg"] = new("image/jpeg", (b, n) => StartsWith(b, n, 0xFF, 0xD8, 0xFF)),
        [".gif"] = new("image/gif", (b, n) => StartsWith(b, n, "GIF87a"u8.ToArray()) || StartsWith(b, n, "GIF89a"u8.ToArray())),
        [".webp"] = new("image/webp", (b, n) => StartsWith(b, n, "RIFF"u8.ToArray()) && n >= 12 && b.AsSpan(8, 4).SequenceEqual("WEBP"u8)),
        [".pdf"] = new("application/pdf", (b, n) => StartsWith(b, n, "%PDF-"u8.ToArray())),
        [".docx"] = new("application/vnd.openxmlformats-officedocument.wordprocessingml.document", (b, n) => StartsWith(b, n, Zip)),
        [".xlsx"] = new("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", (b, n) => StartsWith(b, n, Zip)),
        [".txt"] = new("text/plain", IsText),
        [".log"] = new("text/plain", IsText),
        [".csv"] = new("text/csv", IsText),
    };

    public static IReadOnlyCollection<string> AllowedExtensions => Allowed.Keys;

    private static bool IsText(byte[] b, int n)
    {
        if (b.AsSpan(0, n).Contains((byte)0)) return false;
        try { _ = new UTF8Encoding(false, throwOnInvalidBytes: true).GetString(b, 0, TrimPartialUtf8(b, n)); return true; }
        catch (DecoderFallbackException) { return false; }
    }

    // The sniff buffer may cut a multi-byte character in half; ignore an incomplete trailing sequence.
    private static int TrimPartialUtf8(byte[] b, int n)
    {
        for (var i = n - 1; i >= Math.Max(0, n - 4); i--)
        {
            if ((b[i] & 0xC0) == 0x80) continue;          // continuation byte
            if ((b[i] & 0x80) == 0) return n;              // ASCII
            var need = (b[i] & 0xE0) == 0xC0 ? 2 : (b[i] & 0xF0) == 0xE0 ? 3 : 4;
            return n - i >= need ? n : i;
        }
        return n;
    }

    private string StorageRoot()
    {
        var path = options.Value.StoragePath;
        var root = Path.GetFullPath(Path.IsPathRooted(path) ? path : Path.Combine(env.ContentRootPath, path));
        if (env.WebRootPath is { } web && root.StartsWith(Path.GetFullPath(web), StringComparison.OrdinalIgnoreCase))
            throw new InvalidOperationException("Attachments:StoragePath must not be inside the web root.");
        Directory.CreateDirectory(root);
        return root;
    }

    public async Task<AttachmentDto> UploadAsync(int ticketNumber, IFormFile file, bool isInternal, Caller caller, CancellationToken ct)
    {
        var ticket = await tickets.LoadForCallerAsync(ticketNumber, caller, ct);
        if (isInternal && !caller.IsStaff) throw AppProblemException.Forbidden("Only IT can add internal attachments.");
        if (ticket.Status == TicketStatus.Closed && !caller.IsStaff) throw AppProblemException.BadRequest("This ticket is closed.");

        var opts = options.Value;
        if (file.Length <= 0) throw AppProblemException.BadRequest("The file is empty.");
        if (file.Length > opts.MaxFileBytes)
            throw AppProblemException.BadRequest($"Files can be at most {opts.MaxFileBytes / (1024 * 1024)} MB.");
        if (await db.Attachments.CountAsync(a => a.TicketId == ticket.Id, ct) >= opts.MaxFilesPerTicket)
            throw AppProblemException.BadRequest($"A ticket can have at most {opts.MaxFilesPerTicket} attachments.");

        var fileName = SafeFileName(file.FileName);
        var ext = Path.GetExtension(fileName);
        if (!Allowed.TryGetValue(ext, out var kind))
            throw AppProblemException.BadRequest("That file type isn't allowed. Allowed: " + string.Join(", ", Allowed.Keys));

        var root = StorageRoot();
        var stored = Guid.NewGuid().ToString("N");
        var finalPath = Path.Combine(root, stored);
        var tempPath = finalPath + ".upload";
        string sha;
        ScanResult scan;
        try
        {
            await using (var input = file.OpenReadStream())
            await using (var output = new FileStream(tempPath, FileMode.CreateNew, FileAccess.Write, FileShare.None, 81920, useAsync: true))
            {
                var head = new byte[8192];
                var n = await input.ReadAtLeastAsync(head, head.Length, throwOnEndOfStream: false, ct);
                if (!kind.Matches(head, n))
                    throw AppProblemException.BadRequest($"The file's contents don't match its {ext} extension.");

                using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
                hash.AppendData(head, 0, n);
                await output.WriteAsync(head.AsMemory(0, n), ct);
                var buffer = new byte[81920];
                long total = n;
                int read;
                while ((read = await input.ReadAsync(buffer, ct)) > 0)
                {
                    total += read;
                    if (total > opts.MaxFileBytes) throw AppProblemException.BadRequest("File is too large.");
                    hash.AppendData(buffer, 0, read);
                    await output.WriteAsync(buffer.AsMemory(0, read), ct);
                }
                sha = Convert.ToHexString(hash.GetHashAndReset());
            }

            scan = await scanner.ScanAsync(tempPath, ct);
            if (scan.Outcome is ScanOutcome.Infected or ScanOutcome.Error)
            {
                db.AddAuditEvent(scan.Outcome == ScanOutcome.Infected ? "AttachmentRejectedMalware" : "AttachmentScanFailed", nameof(Attachment), null,
                    new { Ticket = ticket.DisplayNumber, FileName = fileName, Sha256 = sha, scan.Detail });
                await db.SaveChangesAsync(ct);
                throw scan.Outcome == ScanOutcome.Infected
                    ? AppProblemException.BadRequest("The file was blocked by the virus scanner and was not uploaded.")
                    : new AppProblemException(StatusCodes.Status503ServiceUnavailable, "The file could not be checked for viruses.",
                        "It was not uploaded. Please try again in a few minutes; if it keeps happening, contact IT.");
            }
            File.Move(tempPath, finalPath);
        }
        finally
        {
            if (File.Exists(tempPath)) File.Delete(tempPath);
        }

        var now = clock.GetUtcNow();
        var att = new Attachment
        {
            Id = Guid.NewGuid(), TicketId = ticket.Id, UploadedById = caller.Id, OriginalFileName = fileName, StoredFileName = stored,
            ContentType = kind.ContentType, SizeBytes = file.Length, Sha256 = sha, IsInternal = isInternal, CreatedAt = now,
            ScanStatus = scan.Outcome == ScanOutcome.Clean ? AttachmentScanStatus.Clean : AttachmentScanStatus.NotScanned,
            ScannedAt = scan.Outcome == ScanOutcome.Clean ? now : null, ScanDetail = scan.Detail,
        };
        db.Attachments.Add(att);
        var uploader = await db.Users.FirstAsync(u => u.Id == caller.Id, ct);
        db.TicketActivities.Add(new TicketActivity
        {
            TicketId = ticket.Id, ActorId = caller.Id, Type = ActivityType.AttachmentAdded, IsInternal = isInternal, CreatedAt = now,
            Description = $"{uploader.DisplayName} attached {Truncate(fileName, 300)}",
        });
        try
        {
            await db.SaveChangesAsync(ct);
            // Bump "last updated" without a concurrency check: an upload never conflicts with an edit.
            await db.Tickets.Where(x => x.Id == ticket.Id).ExecuteUpdateAsync(s => s.SetProperty(x => x.UpdatedAt, now), ct);
        }
        catch { File.Delete(finalPath); throw; }

        return new AttachmentDto(att.Id, att.OriginalFileName, att.ContentType, att.SizeBytes, new PersonRef(uploader.Id, uploader.DisplayName),
            att.IsInternal, att.CreatedAt, att.ScanStatus);
    }

    public async Task<AttachmentDownload> GetForDownloadAsync(Guid id, Caller caller, CancellationToken ct)
    {
        var att = await db.Attachments.Include(a => a.Ticket).FirstOrDefaultAsync(a => a.Id == id, ct);
        var allowed = att is not null && (caller.IsStaff || (att.Ticket!.RequesterId == caller.Id && !att.IsInternal));
        if (!allowed)
        {
            if (att is not null)
            {
                db.AddAuditEvent("AccessDenied", nameof(Attachment), id.ToString(), new { Reason = "Attachment belongs to a ticket the user cannot see" });
                await db.SaveChangesAsync(ct);
            }
            throw AppProblemException.NotFound("Attachment");
        }
        db.AddAuditEvent("AttachmentDownloaded", nameof(Attachment), id.ToString(),
            new { Ticket = Ticket.FormatNumber(att!.Ticket!.Number), att.OriginalFileName });
        await db.SaveChangesAsync(ct);

        var path = Path.Combine(StorageRoot(), att.StoredFileName);
        if (!File.Exists(path)) throw AppProblemException.NotFound("Attachment file");
        return new AttachmentDownload(path, att.ContentType, att.OriginalFileName);
    }

    /// <summary>Keeps only the final file name, without path parts or characters that are unsafe in headers or on disk.</summary>
    internal static string SafeFileName(string? name)
    {
        var baseName = Path.GetFileName((name ?? "").Replace('\\', '/').Split('/').Last());
        var invalid = Path.GetInvalidFileNameChars().Concat(['"', '<', '>', '|', ':', '*', '?']).ToHashSet();
        var clean = new string(baseName.Where(c => !invalid.Contains(c) && !char.IsControl(c)).ToArray()).Trim().Trim('.');
        if (clean.Length == 0) clean = "file";
        if (clean.Length > 200)
        {
            var ext = Path.GetExtension(clean);
            clean = clean[..(200 - ext.Length)] + ext;
        }
        return clean;
    }

    private static string Truncate(string s, int n) => s.Length > n ? s[..n] : s;

    internal static string Describe(long bytes) => bytes < 1024 * 1024
        ? (bytes / 1024.0).ToString("0.#", CultureInfo.InvariantCulture) + " KB"
        : (bytes / (1024.0 * 1024)).ToString("0.#", CultureInfo.InvariantCulture) + " MB";
}

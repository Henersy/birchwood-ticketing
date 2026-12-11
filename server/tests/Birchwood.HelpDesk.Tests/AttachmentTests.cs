using System.Net;
using Birchwood.HelpDesk.Api.Contracts;
using Birchwood.HelpDesk.Tests.Infrastructure;

namespace Birchwood.HelpDesk.Tests;

public class AttachmentTests(TestApp app) : IClassFixture<TestApp>
{
    private static readonly byte[] PngHeader = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
    private static byte[] Png(int size = 2048) => [.. PngHeader, .. new byte[size]];

    [Fact]
    public async Task Requester_uploads_a_screenshot_and_only_authorized_people_can_download_it()
    {
        var dana = app.As(People.Dana);
        var t = await Tickets.CreateAsync(dana);
        var up = await dana.PostAsync($"/api/tickets/{t.Number}/attachments", HttpExtensions.File("error screen.png", Png()));
        Assert.Equal(HttpStatusCode.Created, up.StatusCode);
        var att = await up.ReadAsync<AttachmentDto>();
        Assert.Equal("image/png", att.ContentType);

        var own = await dana.GetAsync($"/api/attachments/{att.Id}");
        Assert.Equal(HttpStatusCode.OK, own.StatusCode);
        Assert.Equal("attachment", own.Content.Headers.ContentDisposition?.DispositionType); // never rendered inline
        Assert.Equal("image/png", own.Content.Headers.ContentType?.MediaType);
        Assert.Equal(Png(), await own.Content.ReadAsByteArrayAsync());

        Assert.Equal(HttpStatusCode.NotFound, (await app.As(People.Chris).GetAsync($"/api/attachments/{att.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.OK, (await app.As(People.Jordan).GetAsync($"/api/attachments/{att.Id}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await app.Anonymous().GetAsync($"/api/attachments/{att.Id}")).StatusCode);

        Assert.True(await app.SqlScalarAsync("SELECT COUNT(*) FROM AuditLogs WHERE Action = 'AttachmentDownloaded'") >= 2);
        Assert.True(await app.SqlScalarAsync("SELECT COUNT(*) FROM AuditLogs WHERE Action = 'AccessDenied' AND EntityType = 'Attachment'") >= 1);

        // Stored under a random name, not the uploaded one.
        Assert.False(File.Exists(Path.Combine(app.AttachmentPath, "error screen.png")));
        Assert.All(Directory.GetFiles(app.AttachmentPath), f => Assert.Matches("^[0-9a-f]{32}$", Path.GetFileName(f)));
    }

    [Theory]
    [InlineData("invoice.png", new byte[] { 0x4D, 0x5A, 0x90, 0x00, 0x03 })]        // Windows .exe renamed to .png
    [InlineData("report.pdf", new byte[] { 0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A })] // PNG pretending to be a PDF
    [InlineData("tool.exe", new byte[] { 0x4D, 0x5A, 0x90, 0x00 })]
    [InlineData("page.html", new byte[] { 0x3C, 0x68, 0x74, 0x6D, 0x6C, 0x3E })]
    [InlineData("script.svg", new byte[] { 0x3C, 0x73, 0x76, 0x67 })]
    [InlineData("notes.txt", new byte[] { 0x41, 0x00, 0x42 })]                         // binary posing as text
    public async Task Dangerous_or_mislabelled_files_are_rejected(string name, byte[] content)
    {
        var dana = app.As(People.Dana);
        var t = await Tickets.CreateAsync(dana);
        var r = await dana.PostAsync($"/api/tickets/{t.Number}/attachments", HttpExtensions.File(name, content));
        Assert.Equal(HttpStatusCode.BadRequest, r.StatusCode);
    }

    [Fact]
    public async Task Oversized_and_empty_files_are_rejected()
    {
        var dana = app.As(People.Dana);
        var t = await Tickets.CreateAsync(dana);
        var big = await dana.PostAsync($"/api/tickets/{t.Number}/attachments", HttpExtensions.File("big.png", Png(1024 * 1024 + 10)));
        Assert.True(big.StatusCode is HttpStatusCode.BadRequest or HttpStatusCode.RequestEntityTooLarge, big.StatusCode.ToString());
        var empty = await dana.PostAsync($"/api/tickets/{t.Number}/attachments", HttpExtensions.File("empty.png", []));
        Assert.Equal(HttpStatusCode.BadRequest, empty.StatusCode);
    }

    [Fact]
    public async Task Path_parts_in_file_names_are_stripped()
    {
        var dana = app.As(People.Dana);
        var t = await Tickets.CreateAsync(dana);
        var att = await (await dana.PostAsync($"/api/tickets/{t.Number}/attachments", HttpExtensions.File("..\\..\\windows\\evil.png", Png()))).ReadAsync<AttachmentDto>();
        Assert.Equal("evil.png", att.FileName);
    }

    [Fact]
    public async Task Internal_attachments_are_IT_only()
    {
        var dana = app.As(People.Dana);
        var t = await Tickets.CreateAsync(dana);
        Assert.Equal(HttpStatusCode.Forbidden,
            (await dana.PostAsync($"/api/tickets/{t.Number}/attachments", HttpExtensions.File("x.png", Png(), isInternal: true))).StatusCode);

        var jordan = app.As(People.Jordan);
        var att = await (await jordan.PostAsync($"/api/tickets/{t.Number}/attachments", HttpExtensions.File("switch-config.txt", "vlan 20\n"u8.ToArray(), isInternal: true))).ReadAsync<AttachmentDto>();
        Assert.True(att.IsInternal);
        Assert.Empty((await Tickets.GetAsync(dana, t.Number)).Attachments);
        Assert.Equal(HttpStatusCode.NotFound, (await dana.GetAsync($"/api/attachments/{att.Id}")).StatusCode);
        Assert.Single((await Tickets.GetAsync(jordan, t.Number)).Attachments);
    }
}

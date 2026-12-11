#!/usr/bin/env node
// DEVELOPMENT ONLY. Fills a local development API with realistic, FICTIONAL manufacturing IT tickets
// (Zebra printers, scanners, Windows PCs, Microsoft 365, network, production systems) through the normal API,
// signing in with the development header as the fictional seeded accounts. Refuses anything but localhost.
//   node server/scripts/dev/seed-sample-tickets.mjs http://localhost:5114
const base = process.argv[2] ?? "http://localhost:5114";
if (!/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(base)) { console.error("Refusing: development seeding only runs against localhost."); process.exit(1); }
const D = "@birchwood-demo.test";
const ADMIN = "alex.morgan" + D, JORDAN = "jordan.lee" + D, SAM = "sam.patel" + D;
const DANA = "dana.whitfield" + D, CHRIS = "chris.romero" + D, TAYLOR = "taylor.nguyen" + D;

async function call(as, method, path, body, form) {
  const res = await fetch(base + path, { method, headers: { "X-Dev-User": as, ...(body ? { "Content-Type": "application/json" } : {}) }, body: form ?? (body ? JSON.stringify(body) : undefined) });
  if (!res.ok) throw new Error(`${method} ${path} as ${as}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}
const lookups = await call(ADMIN, "GET", "/api/lookups");
const techs = await call(ADMIN, "GET", "/api/lookups/technicians");
const cat = (n) => lookups.categories.find((c) => c.name === n).id;
const loc = (n) => lookups.locations.find((l) => l.name === n).id;
const tech = (email) => techs.find((t) => email.startsWith(t.name.split(" ")[0].toLowerCase())).id;
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

async function ticket(as, t, steps = []) {
  const created = await call(as, "POST", "/api/tickets", t);
  for (const s of steps) await s(created.number);
  return created.number;
}
const assign = (who, to) => (n) => call(who, "POST", `/api/tickets/${n}/assign`, { assigneeId: tech(to) });
const reply = (who, body) => (n) => call(who, "POST", `/api/tickets/${n}/comments`, { body, isInternal: false });
const note = (who, body) => (n) => call(who, "POST", `/api/tickets/${n}/comments`, { body, isInternal: true });
const file = (who, name, internal = false) => (n) => { const f = new FormData(); f.append("file", new Blob([png], { type: "image/png" }), name); f.append("isInternal", String(internal)); return call(who, "POST", `/api/tickets/${n}/attachments`, null, f); };
const update = (who, change) => async (n) => { const cur = await call(who, "GET", `/api/tickets/${n}`); return call(who, "PATCH", `/api/tickets/${n}`, { rowVersion: cur.rowVersion, ...change }); };

await ticket(TAYLOR, { subject: "Excel crashes when opening the weekly yield report", description: "Excel closes without an error when I open the yield report from the shared drive.",
  categoryId: cat("Microsoft 365"), locationId: loc("Plant 2"), businessImpact: "SingleEmployeeAffected", computerNameOrAssetTag: "BW-P2-WS-031" },
  [assign(ADMIN, SAM), reply(SAM, "I've repaired Office on your PC and cleared the add-in cache. Can you try the report again?"), reply(TAYLOR, "It opens now, thank you!"),
    update(SAM, { status: "Resolved", resolutionNotes: "Repaired the Office installation and removed a corrupted add-in. The report opens normally." })]);
await ticket(CHRIS, { subject: "Request: label printer for new cross-dock lane", description: "We're opening lane 9 next month and will need a label printer and a mount.",
  categoryId: cat("Hardware Requests"), locationId: loc("Distribution Center"), businessImpact: "GeneralRequest" });
await ticket(DANA, { subject: "Outlook keeps asking for my password", description: "Since yesterday Outlook pops up a sign-in window every few minutes. Teams works fine.",
  categoryId: cat("Microsoft 365"), locationId: loc("Plant 1"), businessImpact: "SingleEmployeeAffected", computerNameOrAssetTag: "BW-P1-WS-114" },
  [assign(ADMIN, SAM), reply(SAM, "Does this happen on your desk PC, your laptop, or both? Did you change your password recently?"), update(SAM, { status: "WaitingOnRequester" })]);
await ticket(TAYLOR, { subject: "QA lab PC very slow when opening batch records", description: "Opening a batch record in the quality system takes 2–3 minutes. It used to take a few seconds.",
  categoryId: cat("Computer / Laptop"), locationId: loc("Plant 2"), departmentId: null, businessImpact: "SingleEmployeeAffected", computerNameOrAssetTag: "BW-P2-WS-031" });
await ticket(CHRIS, { subject: "Security camera at receiving door 3 is offline", description: "The camera view for receiving door 3 is black on the guard shack monitor.",
  categoryId: cat("Security Cameras"), locationId: loc("Distribution Center"), businessImpact: "SingleEmployeeAffected" }, [assign(ADMIN, SAM)]);
await ticket(DANA, { subject: "Line 4 HMI shows 'Recipe server unavailable'", description: "The operator panel on Line 4 can't load recipes. The line is running on the last loaded recipe but the 2 pm changeover will be blocked.",
  categoryId: cat("Production Systems"), locationId: loc("Plant 1"), businessImpact: "MultipleEmployeesAffected", productionLine: "Line 4" },
  [assign(ADMIN, JORDAN), reply(JORDAN, "Checking the network switch for Line 4 first. I won't change anything on the PLC or HMI; controls engineering owns those."),
    note(JORDAN, "Switch port Gi1/0/14 flapping since 06:10. Opened a case with controls engineering before touching anything on the OT side.")]);
await ticket(CHRIS, { subject: "Dock handheld scanners can't connect to Wi-Fi", description: "Three Honeywell CT45 scanners at docks 4–6 show 'No network' since shift change. We're scanning pallets by hand.",
  categoryId: cat("Barcode Scanner"), locationId: loc("Distribution Center"), businessImpact: "MultipleEmployeesAffected", computerNameOrAssetTag: "BW-DC-HH-07" }, [file(CHRIS, "scanner-no-network.png")]);
await ticket(DANA, { subject: "Line 2 Zebra label printer printing blank labels, case packing stopped",
  description: "The ZT411 on Line 2 started feeding blank labels about 20 minutes ago. Ribbon looks fine. We've stopped case packing until labels print. Restarting the printer didn't help.",
  categoryId: cat("Printer / Label Printer"), locationId: loc("Plant 1"), businessImpact: "ProductionOrShippingStopped", productionLine: "Line 2", computerNameOrAssetTag: "BW-P1-LBL-02",
  contactInfo: "Ext. 1452 or radio channel 3" },
  [file(DANA, "line2-blank-label.png"), assign(ADMIN, JORDAN), reply(JORDAN, "On my way to Line 2 now. Please keep the printer powered on so I can pull its configuration."),
    note(JORDAN, "Print head calibration lost after this morning's sanitation washdown. Bringing a spare ZT411 from IT stores in case recalibration fails."),
    file(JORDAN, "zt411-config-dump.png", true)]);
console.log("Seeded fictional sample tickets into", base);

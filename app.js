/* Birchwood Foods Service Desk: tickets are stored in this browser's localStorage. */
(() => {
  "use strict";

  // ---------- Configuration (edit these lists to match your sites and teams) ----------
  const CONFIG = {
    categories: [
      "IT / Computers", "Equipment & Maintenance", "Food Safety / Quality",
      "Production", "Shipping & Receiving", "Facilities", "Safety / EHS",
      "HR / Payroll", "Purchasing", "Other",
    ],
    priorities: ["Low", "Medium", "High", "Urgent"],
    statuses: ["Open", "In Progress", "Waiting on Requester", "Resolved", "Closed"],
    locations: ["Plant 1", "Plant 2", "Warehouse", "Office", "Remote"],
    assignees: ["Unassigned", "IT Team", "Maintenance", "QA Team", "Operations", "HR", "Facilities"],
    idPrefix: "BW-",
  };

  const STORE_KEY = "birchwood.tickets.v1";
  const OPEN_STATES = ["Open", "In Progress", "Waiting on Requester"];
  const PRIORITY_RANK = { Urgent: 0, High: 1, Medium: 2, Low: 3 };

  // ---------- State ----------
  let state = load();
  let statFilter = "";
  let openId = null;

  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(STORE_KEY));
      if (s && Array.isArray(s.tickets)) return s;
    } catch { /* corrupted data falls through to a fresh store */ }
    return { nextId: 1001, tickets: [] };
  }
  function save() { localStorage.setItem(STORE_KEY, JSON.stringify(state)); }

  // ---------- Helpers ----------
  const $ = (sel) => document.querySelector(sel);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cls = (v) => String(v).replace(/\s+/g, "-");
  const now = () => new Date().toISOString();
  const fmt = (iso) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const options = (list, selected) => list.map((v) =>
    `<option${v === selected ? " selected" : ""}>${esc(v)}</option>`).join("");
  const byId = (id) => state.tickets.find((t) => t.id === id);

  function fillSelect(el, list) { el.insertAdjacentHTML("beforeend", options(list)); }

  // ---------- Rendering ----------
  function renderStats() {
    const t = state.tickets;
    const cards = [
      { key: "", label: "All tickets", n: t.length },
      { key: "Open", label: "Open", n: t.filter((x) => x.status === "Open").length },
      { key: "In Progress", label: "In progress", n: t.filter((x) => x.status === "In Progress").length },
      { key: "Waiting on Requester", label: "Waiting", n: t.filter((x) => x.status === "Waiting on Requester").length },
      { key: "Resolved", label: "Resolved", n: t.filter((x) => x.status === "Resolved").length },
      { key: "urgent", label: "Urgent & unresolved", n: t.filter((x) => x.priority === "Urgent" && OPEN_STATES.includes(x.status)).length, cls: "urgent" },
    ];
    $("#stats").innerHTML = cards.map((c) =>
      `<button class="stat ${c.cls || ""} ${statFilter === c.key ? "active" : ""}" data-key="${esc(c.key)}">
         <div class="n">${c.n}</div><div class="l">${esc(c.label)}</div></button>`).join("");
  }

  function filtered() {
    const q = $("#search").value.trim().toLowerCase();
    const fs = $("#fStatus").value, fp = $("#fPriority").value;
    const fc = $("#fCategory").value, fl = $("#fLocation").value;
    let list = state.tickets.filter((t) => {
      if (statFilter === "urgent" && !(t.priority === "Urgent" && OPEN_STATES.includes(t.status))) return false;
      if (statFilter && statFilter !== "urgent" && t.status !== statFilter) return false;
      if (fs && t.status !== fs) return false;
      if (fp && t.priority !== fp) return false;
      if (fc && t.category !== fc) return false;
      if (fl && t.location !== fl) return false;
      if (q && ![t.id, t.title, t.description, t.requester, t.assignee].join(" ").toLowerCase().includes(q)) return false;
      return true;
    });
    const sort = $("#sort").value;
    list.sort((a, b) =>
      sort === "created" ? b.createdAt.localeCompare(a.createdAt)
      : sort === "priority" ? (PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]) || b.updatedAt.localeCompare(a.updatedAt)
      : b.updatedAt.localeCompare(a.updatedAt));
    return list;
  }

  function renderTable() {
    const list = filtered();
    $("#rows").innerHTML = list.map((t) => `
      <tr data-id="${esc(t.id)}">
        <td class="id">${esc(t.id)}</td>
        <td class="title">${esc(t.title)}</td>
        <td>${esc(t.category)}</td>
        <td>${esc(t.location)}</td>
        <td><span class="pill p-${cls(t.priority)}">${esc(t.priority)}</span></td>
        <td><span class="pill s-${cls(t.status)}">${esc(t.status)}</span></td>
        <td>${esc(t.assignee)}</td>
        <td class="muted">${fmt(t.updatedAt)}</td>
      </tr>`).join("");
    $("#empty").hidden = list.length > 0;
  }

  function renderDrawer() {
    const t = byId(openId);
    if (!t) return closeDrawer();
    $("#drawerBody").innerHTML = `
      <div class="drawer-head">
        <div>
          <div class="id">${esc(t.id)}</div>
          <h2>${esc(t.title)}</h2>
          <div class="meta">Submitted by <b>${esc(t.requester)}</b>${t.contact ? ` (${esc(t.contact)})` : ""} · ${fmt(t.createdAt)}</div>
        </div>
        <button class="close-x" data-close-drawer aria-label="Close">×</button>
      </div>
      <div class="desc">${esc(t.description)}</div>
      <div class="fields">
        <label>Status<select data-field="status">${options(CONFIG.statuses, t.status)}</select></label>
        <label>Priority<select data-field="priority">${options(CONFIG.priorities, t.priority)}</select></label>
        <label>Assignee<select data-field="assignee">${options(CONFIG.assignees, t.assignee)}</select></label>
        <label>Category<select data-field="category">${options(CONFIG.categories, t.category)}</select></label>
        <label>Location<select data-field="location">${options(CONFIG.locations, t.location)}</select></label>
      </div>
      <h3>Activity</h3>
      <ul class="activity">
        ${t.activity.map((a) => a.type === "comment"
          ? `<li><span class="who">${esc(a.by)}</span><span class="when">${fmt(a.at)}</span><div class="body">${esc(a.text)}</div></li>`
          : `<li class="event">${esc(a.text)} <span class="when">${fmt(a.at)}</span></li>`).join("")}
      </ul>
      <form class="comment-box" id="commentForm">
        <textarea name="text" rows="3" required placeholder="Add a comment or update…"></textarea>
        <div class="row">
          <input name="by" required maxlength="60" placeholder="Your name" value="${esc(localStorage.getItem("birchwood.name") || "")}" />
          <button class="btn primary small" type="submit">Post</button>
        </div>
      </form>
      <button class="danger" data-delete>Delete ticket</button>`;
  }

  function render() { renderStats(); renderTable(); if (openId) renderDrawer(); }

  // ---------- Actions ----------
  function createTicket(data) {
    const ts = now();
    const t = {
      id: CONFIG.idPrefix + state.nextId++,
      title: data.title.trim(), description: data.description.trim(),
      category: data.category, priority: data.priority, location: data.location,
      assignee: data.assignee || "Unassigned",
      requester: data.requester.trim(), contact: (data.contact || "").trim(),
      status: "Open", createdAt: ts, updatedAt: ts,
      activity: [{ type: "event", at: ts, text: `Ticket created by ${data.requester.trim()}` }],
    };
    state.tickets.push(t);
    localStorage.setItem("birchwood.name", t.requester);
    save();
    return t;
  }

  function updateField(id, field, value) {
    const t = byId(id);
    if (!t || t[field] === value) return;
    const ts = now();
    t.activity.push({ type: "event", at: ts, text: `${field[0].toUpperCase() + field.slice(1)} changed from “${t[field]}” to “${value}”` });
    t[field] = value;
    t.updatedAt = ts;
    save(); render();
  }

  function addComment(id, by, text) {
    const t = byId(id);
    const ts = now();
    t.activity.push({ type: "comment", at: ts, by: by.trim(), text: text.trim() });
    t.updatedAt = ts;
    localStorage.setItem("birchwood.name", by.trim());
    save(); render();
  }

  function openDrawer(id) {
    openId = id; renderDrawer();
    $("#drawer").classList.add("open"); $("#scrim").classList.add("open");
    $("#drawer").setAttribute("aria-hidden", "false");
  }
  function closeDrawer() {
    openId = null;
    $("#drawer").classList.remove("open"); $("#scrim").classList.remove("open");
    $("#drawer").setAttribute("aria-hidden", "true");
  }

  function download(name, content, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function exportCsv() {
    const cols = ["id", "title", "description", "category", "priority", "status", "location", "assignee", "requester", "contact", "createdAt", "updatedAt"];
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [cols.join(","), ...filtered().map((t) => cols.map((c) => q(t[c])).join(","))];
    download(`birchwood-tickets-${new Date().toISOString().slice(0, 10)}.csv`, lines.join("\r\n"), "text/csv");
  }

  // ---------- Wiring ----------
  const form = $("#newForm");
  fillSelect(form.category, CONFIG.categories);
  fillSelect(form.priority, CONFIG.priorities);
  fillSelect(form.location, CONFIG.locations);
  fillSelect(form.assignee, CONFIG.assignees);
  form.priority.value = "Medium";
  fillSelect($("#fStatus"), CONFIG.statuses);
  fillSelect($("#fPriority"), CONFIG.priorities);
  fillSelect($("#fCategory"), CONFIG.categories);
  fillSelect($("#fLocation"), CONFIG.locations);

  $("#newTicketBtn").addEventListener("click", () => {
    form.reset(); form.priority.value = "Medium";
    form.requester.value = localStorage.getItem("birchwood.name") || "";
    $("#newDialog").showModal();
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const t = createTicket(Object.fromEntries(new FormData(form)));
    $("#newDialog").close();
    render(); openDrawer(t.id);
  });
  document.querySelector("[data-close]").addEventListener("click", () => $("#newDialog").close());

  ["#search", "#fStatus", "#fPriority", "#fCategory", "#fLocation", "#sort"].forEach((s) =>
    $(s).addEventListener("input", renderTable));

  $("#stats").addEventListener("click", (e) => {
    const b = e.target.closest(".stat"); if (!b) return;
    statFilter = b.dataset.key; render();
  });
  $("#rows").addEventListener("click", (e) => {
    const r = e.target.closest("tr"); if (r) openDrawer(r.dataset.id);
  });

  $("#scrim").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && openId) closeDrawer(); });
  $("#drawer").addEventListener("change", (e) => {
    const f = e.target.dataset.field; if (f) updateField(openId, f, e.target.value);
  });
  $("#drawer").addEventListener("click", (e) => {
    if (e.target.closest("[data-close-drawer]")) closeDrawer();
    if (e.target.closest("[data-delete]") && confirm(`Delete ${openId}? This cannot be undone.`)) {
      state.tickets = state.tickets.filter((t) => t.id !== openId);
      save(); closeDrawer(); render();
    }
  });
  $("#drawer").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target;
    addComment(openId, f.by.value, f.text.value);
  });

  $("#exportCsv").addEventListener("click", exportCsv);
  $("#exportJson").addEventListener("click", () =>
    download(`birchwood-tickets-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(state, null, 2), "application/json"));
  $("#importJson").addEventListener("change", async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.tickets) || typeof data.nextId !== "number") throw new Error("bad format");
      if (confirm(`Restore ${data.tickets.length} tickets? This replaces the tickets currently in this browser.`)) {
        state = data; save(); closeDrawer(); render();
      }
    } catch { alert("That file is not a valid Birchwood ticket backup."); }
    e.target.value = "";
  });

  render();
})();

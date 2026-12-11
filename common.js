/* Birchwood Foods Help Desk: shared data, sign-in and ticket panel used by both pages.
 *
 * Storage: everything is kept in this browser's localStorage. All reads and writes go
 * through Store.load()/Store.save(), so a server-backed version only needs to replace those.
 * Roles here are a convenience, not security: anyone with the browser can change local data.
 */
const BW = (() => {
  "use strict";

  // ---------- Configuration (edit these lists to match your sites) ----------
  const CONFIG = {
    categories: [
      "Computer / Laptop", "Printer / Label Printer", "Email / Outlook", "Network / Wi-Fi",
      "Phone / Mobile", "Software / Application", "Account / Password", "Scanner / Handheld",
      "New Hire / Access Request", "Other",
    ],
    priorities: ["Low", "Medium", "High", "Urgent"],
    statuses: ["Open", "In Progress", "Waiting on Requester", "Resolved", "Closed"],
    locations: ["Plant 1", "Plant 2", "Warehouse", "Office", "Remote"],
    idPrefix: "BW-",
  };
  const ROLES = ["Requester", "IT Staff", "Admin"];
  const ROLE_HELP = {
    Requester: "Can submit tickets and see their own",
    "IT Staff": "Can see all tickets, update them and be assigned",
    Admin: "Everything IT Staff can do, plus manage people and roles",
  };
  const OPEN_STATES = ["Open", "In Progress", "Waiting on Requester"];
  const PRIORITY_RANK = { Urgent: 0, High: 1, Medium: 2, Low: 3 };

  const STORE_KEY = "birchwood.helpdesk.v2";
  const OLD_KEY = "birchwood.tickets.v1";
  const SESSION_KEY = "birchwood.session";

  // ---------- Helpers ----------
  const $ = (sel, root = document) => root.querySelector(sel);
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cls = (v) => String(v).replace(/\s+/g, "-");
  const now = () => new Date().toISOString();
  const fmt = (iso) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const options = (list, selected) => list.map((v) => {
    const [value, label] = Array.isArray(v) ? v : [v, v];
    return `<option value="${esc(value)}"${String(value) === String(selected ?? "") ? " selected" : ""}>${esc(label)}</option>`;
  }).join("");

  // ---------- Store ----------
  const Store = {
    load() {
      try {
        const s = JSON.parse(localStorage.getItem(STORE_KEY));
        if (s && Array.isArray(s.tickets) && Array.isArray(s.users)) return s;
      } catch { /* fall through */ }
      return migrateV1();
    },
    save(state) { localStorage.setItem(STORE_KEY, JSON.stringify(state)); },
  };

  // Carry tickets over from the first version, which stored names as plain text.
  function migrateV1() {
    const fresh = { version: 2, nextId: 1001, nextUserId: 1, users: [], tickets: [] };
    try {
      const old = JSON.parse(localStorage.getItem(OLD_KEY));
      if (old && Array.isArray(old.tickets)) {
        fresh.nextId = old.nextId || 1001;
        fresh.tickets = old.tickets.map((t) => ({
          ...t,
          requesterId: null,
          requesterName: t.requester || "Unknown",
          assigneeId: null,
          activity: [...(t.activity || []),
            ...(t.assignee && t.assignee !== "Unassigned"
              ? [{ type: "event", at: now(), text: `Previously assigned to team “${t.assignee}”` }] : [])],
        }));
        fresh.tickets.forEach((t) => { delete t.requester; delete t.assignee; });
      }
    } catch { /* ignore old data that cannot be read */ }
    return fresh;
  }

  let state = Store.load();
  const save = () => Store.save(state);
  const reload = () => { state = Store.load(); };

  // ---------- Users & roles ----------
  const userById = (id) => state.users.find((u) => u.id === id);
  const isStaff = (u) => !!u && (u.role === "IT Staff" || u.role === "Admin");
  const isAdmin = (u) => !!u && u.role === "Admin";
  const staff = () => state.users.filter(isStaff).sort((a, b) => a.name.localeCompare(b.name));
  const nameOf = (id, fallback = "Unknown") => userById(id)?.name || fallback;

  function currentUser() { return userById(Number(localStorage.getItem(SESSION_KEY))); }
  function signIn(id) { localStorage.setItem(SESSION_KEY, String(id)); }
  function signOut() { localStorage.removeItem(SESSION_KEY); }

  function addUser({ name, email, role }) {
    name = name.trim(); email = (email || "").trim().toLowerCase();
    if (!name) throw new Error("Name is required.");
    if (email && state.users.some((u) => u.email === email)) throw new Error("Someone with that email already exists.");
    // The very first person becomes the Admin so the system can be managed.
    const u = { id: state.nextUserId++, name, email, role: state.users.length === 0 ? "Admin" : (role || "Requester"), createdAt: now() };
    state.users.push(u);
    save();
    return u;
  }

  function setRole(userId, role, actor) {
    const u = userById(userId);
    if (!u || u.role === role) return;
    if (u.role === "Admin" && role !== "Admin" && state.users.filter(isAdmin).length === 1)
      throw new Error("There must be at least one Admin.");
    u.role = role;
    if (!isStaff(u)) unassignAll(u.id, actor, `${u.name} is no longer IT staff`);
    save();
  }

  function removeUser(userId, actor) {
    const u = userById(userId);
    if (!u) return;
    if (isAdmin(u) && state.users.filter(isAdmin).length === 1) throw new Error("You can't remove the only Admin.");
    unassignAll(u.id, actor, `${u.name} was removed`);
    state.tickets.forEach((t) => { if (t.requesterId === u.id) { t.requesterName = u.name; t.requesterId = null; } });
    state.users = state.users.filter((x) => x.id !== u.id);
    save();
  }

  function unassignAll(userId, actor, why) {
    state.tickets.forEach((t) => {
      if (t.assigneeId === userId) {
        t.assigneeId = null;
        t.updatedAt = now();
        t.activity.push({ type: "event", at: t.updatedAt, text: `Unassigned (${why}) by ${actor?.name || "system"}` });
      }
    });
  }

  // ---------- Tickets ----------
  const ticketById = (id) => state.tickets.find((t) => t.id === id);
  const requesterName = (t) => (t.requesterId ? nameOf(t.requesterId, t.requesterName) : t.requesterName);

  function createTicket(data, user) {
    const ts = now();
    const t = {
      id: CONFIG.idPrefix + state.nextId++,
      title: data.title.trim(), description: data.description.trim(),
      category: data.category, priority: data.priority, location: data.location,
      contact: (data.contact || "").trim(),
      requesterId: user.id, requesterName: user.name, assigneeId: null,
      status: "Open", createdAt: ts, updatedAt: ts,
      activity: [{ type: "event", at: ts, text: `Ticket submitted by ${user.name}` }],
    };
    state.tickets.push(t);
    save();
    return t;
  }

  const FIELD_LABEL = { status: "Status", priority: "Priority", category: "Category", location: "Location" };

  function updateTicket(id, field, value, actor) {
    const t = ticketById(id);
    if (!t) return;
    if (field === "assigneeId") {
      const next = value ? Number(value) : null;
      if (t.assigneeId === next) return;
      if (next && !isStaff(userById(next))) throw new Error("Tickets can only be assigned to IT Staff or Admins.");
      t.assigneeId = next;
      t.activity.push({ type: "event", at: now(), text: next ? `Assigned to ${nameOf(next)} by ${actor.name}` : `Unassigned by ${actor.name}` });
    } else {
      if (t[field] === value) return;
      t.activity.push({ type: "event", at: now(), text: `${FIELD_LABEL[field]} changed from “${t[field]}” to “${value}” by ${actor.name}` });
      t[field] = value;
    }
    t.updatedAt = now();
    save();
  }

  function addComment(id, text, actor) {
    const t = ticketById(id);
    t.updatedAt = now();
    t.activity.push({ type: "comment", at: t.updatedAt, by: actor.name, staff: isStaff(actor), text: text.trim() });
    // A requester replying to a "waiting" ticket puts it back in IT's queue.
    if (!isStaff(actor) && t.status === "Waiting on Requester") {
      t.status = "Open";
      t.activity.push({ type: "event", at: t.updatedAt, text: "Status changed to “Open” after requester replied" });
    }
    save();
  }

  function deleteTicket(id) { state.tickets = state.tickets.filter((t) => t.id !== id); save(); }

  // ---------- Shared UI: header user area, sign-in, ticket panel ----------
  function renderUserArea(el, user, onChange) {
    el.innerHTML = user
      ? `<span class="who-am-i">Signed in as <b>${esc(user.name)}</b> <span class="role role-${cls(user.role)}">${esc(user.role)}</span></span>
         <button class="btn ghost small" data-switch>Switch user</button>`
      : "";
    const b = $("[data-switch]", el);
    if (b) b.onclick = () => { signOut(); onChange(); };
  }

  /** Shows a sign-in dialog. Resolves with the chosen or newly created user. */
  function promptSignIn({ title = "Sign in", note = "" } = {}) {
    return new Promise((resolve) => {
      let dlg = $("#signinDialog");
      if (!dlg) {
        dlg = document.createElement("dialog");
        dlg.id = "signinDialog";
        document.body.appendChild(dlg);
      }
      const people = [...state.users].sort((a, b) => a.name.localeCompare(b.name));
      const first = people.length === 0;
      dlg.innerHTML = `
        <form method="dialog" class="signin">
          <img src="assets/logo.png" alt="Birchwood Foods" class="signin-logo" />
          <h2>${esc(title)}</h2>
          ${note ? `<p class="hint">${esc(note)}</p>` : ""}
          ${first ? `<p class="hint">No one is set up yet. The first person to sign up becomes the <b>Admin</b>.</p>` : `
          <label>I am
            <select name="existing"><option value="">Choose your name…</option>${options(people.map((u) => [u.id, `${u.name}${u.email ? ` (${u.email})` : ""}`]))}</select>
          </label>
          <div class="or"><span>or, if you're new</span></div>`}
          <div class="grid2">
            <label>Full name<input name="name" maxlength="60" /></label>
            <label>Work email<input name="email" type="email" maxlength="80" /></label>
          </div>
          <p class="error" hidden></p>
          <div class="dialog-actions"><button class="btn primary" type="submit">Continue</button></div>
        </form>`;
      const form = $("form", dlg);
      const err = $(".error", dlg);
      dlg.addEventListener("cancel", (e) => e.preventDefault()); // must pick someone
      form.onsubmit = (e) => {
        e.preventDefault();
        try {
          const existing = form.existing?.value;
          let u;
          if (existing) u = userById(Number(existing));
          else if (form.name.value.trim()) u = addUser({ name: form.name.value, email: form.email.value });
          else throw new Error("Choose your name, or enter your name to sign up.");
          signIn(u.id);
          dlg.close();
          resolve(u);
        } catch (ex) { err.textContent = ex.message; err.hidden = false; }
      };
      dlg.showModal();
    });
  }

  /**
   * Renders the ticket detail panel.
   * opts.manage: true for IT (editable fields + assignment); false for requesters (read-only + comments).
   */
  function renderTicketPanel(el, t, user, { manage, onClose, onChange }) {
    const assignOpts = [["", "Unassigned"], ...staff().map((u) => [u.id, u.name])];
    const field = (label, name, list, value) => manage
      ? `<label>${label}<select data-field="${name}">${options(list, value)}</select></label>`
      : `<div class="ro"><span>${label}</span><b>${esc(name === "assigneeId" ? (value ? nameOf(value) : "Not yet assigned") : value)}</b></div>`;

    el.innerHTML = `
      <div class="drawer-head">
        <div>
          <div class="id">${esc(t.id)}</div>
          <h2>${esc(t.title)}</h2>
          <div class="meta">Submitted by <b>${esc(requesterName(t))}</b>${t.contact ? ` (${esc(t.contact)})` : ""} · ${fmt(t.createdAt)}</div>
          ${manage ? "" : `<div class="status-line"><span class="pill s-${cls(t.status)}">${esc(t.status)}</span></div>`}
        </div>
        <button class="close-x" data-close-drawer aria-label="Close">×</button>
      </div>
      <div class="desc">${esc(t.description)}</div>
      <div class="fields">
        ${manage ? field("Status", "status", CONFIG.statuses, t.status) : ""}
        ${field("Assigned to", "assigneeId", assignOpts, t.assigneeId)}
        ${field("Priority", "priority", CONFIG.priorities, t.priority)}
        ${field("Category", "category", CONFIG.categories, t.category)}
        ${field("Location", "location", CONFIG.locations, t.location)}
      </div>
      ${manage && t.assigneeId !== user.id ? `<button class="btn ghost small" data-assign-me>Assign to me</button>` : ""}
      <h3>Activity</h3>
      <ul class="activity">
        ${t.activity.map((a) => a.type === "comment"
          ? `<li class="${a.staff ? "staff-note" : ""}"><span class="who">${esc(a.by)}</span>${a.staff ? ` <span class="role role-IT-Staff">IT</span>` : ""}<span class="when">${fmt(a.at)}</span><div class="body">${esc(a.text)}</div></li>`
          : `<li class="event">${esc(a.text)} <span class="when">${fmt(a.at)}</span></li>`).join("")}
      </ul>
      <form class="comment-box">
        <textarea name="text" rows="3" required placeholder="${manage ? "Reply to the requester or add a note…" : "Add more details or reply to IT…"}"></textarea>
        <div class="row"><span class="hint">Posting as ${esc(user.name)}</span><button class="btn primary small" type="submit">Post</button></div>
      </form>
      ${isAdmin(user) ? `<button class="danger" data-delete>Delete ticket</button>` : ""}`;

    const guard = (fn) => { try { fn(); onChange(); } catch (ex) { alert(ex.message); onChange(); } };
    el.onchange = (e) => { const f = e.target.dataset.field; if (f) guard(() => updateTicket(t.id, f, e.target.value, user)); };
    el.onsubmit = (e) => { e.preventDefault(); guard(() => addComment(t.id, e.target.text.value, user)); };
    el.onclick = (e) => {
      if (e.target.closest("[data-close-drawer]")) onClose();
      if (e.target.closest("[data-assign-me]")) guard(() => updateTicket(t.id, "assigneeId", user.id, user));
      if (e.target.closest("[data-delete]") && confirm(`Delete ${t.id}? This cannot be undone.`)) { deleteTicket(t.id); onClose(); onChange(); }
    };
  }

  // Re-render when another tab (e.g. the other page) changes the data.
  function onExternalChange(fn) {
    window.addEventListener("storage", (e) => {
      if (e.key === STORE_KEY || e.key === SESSION_KEY) { reload(); fn(); }
    });
  }

  function download(name, content, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  return {
    CONFIG, ROLES, ROLE_HELP, OPEN_STATES, PRIORITY_RANK,
    $, esc, cls, fmt, options, download,
    get state() { return state; }, replaceState(s) { state = s; save(); },
    userById, isStaff, isAdmin, staff, nameOf, currentUser, signOut,
    addUser, setRole, removeUser,
    ticketById, requesterName, createTicket, updateTicket,
    renderUserArea, promptSignIn, renderTicketPanel, onExternalChange,
  };
})();

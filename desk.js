/* IT Desk page: ticket queue, assignment, and (for Admins) people & roles. */
(() => {
  "use strict";
  const { $, esc, cls, fmt, options, CONFIG, ROLES, ROLE_HELP, OPEN_STATES, PRIORITY_RANK } = BW;
  let user = null;
  let openId = null;
  let tab = "tickets";
  let statFilter = "mine-open";

  [["#fStatus", CONFIG.statuses], ["#fPriority", CONFIG.priorities], ["#fCategory", CONFIG.categories], ["#fLocation", CONFIG.locations]]
    .forEach(([sel, list]) => $(sel).insertAdjacentHTML("beforeend", options(list)));
  $("#addUserForm").role.innerHTML = options(ROLES, "Requester");
  $("#roleHelp").innerHTML = ROLES.map((r) => `<li><span class="role role-${cls(r)}">${r}</span> ${esc(ROLE_HELP[r])}</li>`).join("");

  // ---------- Top-level ----------
  function render() {
    user = BW.currentUser();
    if (!user) return start();
    BW.renderUserArea($("#userArea"), user, start);

    const staff = BW.isStaff(user), admin = BW.isAdmin(user);
    $("#noAccess").hidden = staff;
    $("#tabs").hidden = !staff;
    $("#teamTab").hidden = !admin;
    if (!admin && tab === "team") tab = "tickets";
    document.querySelectorAll(".tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
    document.querySelectorAll(".admin-only").forEach((el) => { el.hidden = !admin; });
    $("#ticketsView").hidden = !staff || tab !== "tickets";
    $("#teamView").hidden = !admin || tab !== "team";
    if (!staff) return closeDrawer();

    if (tab === "tickets") { renderStats(); renderAssigneeFilter(); renderTable(); }
    else renderTeam();
    if (openId) renderDrawer();
  }

  async function start() {
    closeDrawer();
    $("#userArea").innerHTML = "";
    ["#noAccess", "#tabs", "#ticketsView", "#teamView"].forEach((s) => { $(s).hidden = true; });
    await BW.promptSignIn({ title: "IT Desk sign-in" });
    // Each person starts on their own queue, with no leftover filters from whoever was signed in before.
    tab = "tickets";
    statFilter = "mine-open";
    ["#search", "#fAssignee", "#fStatus", "#fPriority", "#fCategory", "#fLocation"].forEach((s) => { $(s).value = ""; });
    render();
  }

  // ---------- Tickets ----------
  const isOpen = (t) => OPEN_STATES.includes(t.status);
  const STAT_CARDS = [
    { key: "mine-open", label: "Assigned to me", test: (t) => isOpen(t) && t.assigneeId === user.id },
    { key: "unassigned", label: "Unassigned", test: (t) => isOpen(t) && !t.assigneeId, cls: "warn" },
    { key: "open", label: "All open", test: isOpen },
    { key: "urgent", label: "Urgent & open", test: (t) => isOpen(t) && t.priority === "Urgent", cls: "urgent" },
    { key: "Waiting on Requester", label: "Waiting on requester", test: (t) => t.status === "Waiting on Requester" },
    { key: "done", label: "Resolved / closed", test: (t) => !isOpen(t) },
    { key: "", label: "All tickets", test: () => true },
  ];

  function renderStats() {
    $("#stats").innerHTML = STAT_CARDS.map((c) =>
      `<button class="stat ${c.cls || ""} ${statFilter === c.key ? "active" : ""}" data-key="${esc(c.key)}">
         <div class="n">${BW.state.tickets.filter(c.test).length}</div><div class="l">${esc(c.label)}</div></button>`).join("");
  }

  function renderAssigneeFilter() {
    const sel = $("#fAssignee"), cur = sel.value;
    sel.innerHTML = options([["", "Anyone assigned"], ["none", "Unassigned"], ...BW.staff().map((u) => [u.id, u.id === user.id ? `${u.name} (me)` : u.name])], cur);
  }

  function filtered() {
    const q = $("#search").value.trim().toLowerCase();
    const fa = $("#fAssignee").value, fs = $("#fStatus").value, fp = $("#fPriority").value;
    const fc = $("#fCategory").value, fl = $("#fLocation").value;
    const card = STAT_CARDS.find((c) => c.key === statFilter);
    const list = BW.state.tickets.filter((t) => {
      if (card && !card.test(t)) return false;
      if (fa === "none" && t.assigneeId) return false;
      if (fa && fa !== "none" && t.assigneeId !== Number(fa)) return false;
      if (fs && t.status !== fs) return false;
      if (fp && t.priority !== fp) return false;
      if (fc && t.category !== fc) return false;
      if (fl && t.location !== fl) return false;
      if (q && ![t.id, t.title, t.description, BW.requesterName(t), BW.nameOf(t.assigneeId, "")].join(" ").toLowerCase().includes(q)) return false;
      return true;
    });
    const sort = $("#sort").value;
    return list.sort((a, b) =>
      sort === "created" ? b.createdAt.localeCompare(a.createdAt)
      : sort === "priority" ? (PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]) || b.updatedAt.localeCompare(a.updatedAt)
      : b.updatedAt.localeCompare(a.updatedAt));
  }

  function renderTable() {
    const list = filtered();
    const staffOpts = [["", "Unassigned"], ...BW.staff().map((u) => [u.id, u.name])];
    $("#rows").innerHTML = list.map((t) => `
      <tr data-id="${esc(t.id)}">
        <td class="id">${esc(t.id)}</td>
        <td class="title">${esc(t.title)}</td>
        <td>${esc(BW.requesterName(t))}</td>
        <td>${esc(t.category)}</td>
        <td>${esc(t.location)}</td>
        <td><span class="pill p-${cls(t.priority)}">${esc(t.priority)}</span></td>
        <td><span class="pill s-${cls(t.status)}">${esc(t.status)}</span></td>
        <td><select class="quick-assign ${t.assigneeId ? "" : "unassigned"}" data-assign="${esc(t.id)}" aria-label="Assign ${esc(t.id)}">${options(staffOpts, t.assigneeId)}</select></td>
        <td class="muted">${fmt(t.updatedAt)}</td>
      </tr>`).join("");
    $("#empty").hidden = list.length > 0;
  }

  function renderDrawer() {
    const t = BW.ticketById(openId);
    if (!t) return closeDrawer();
    BW.renderTicketPanel($("#drawerBody"), t, user, { manage: true, onClose: closeDrawer, onChange: render });
  }
  function openDrawer(id) { openId = id; renderDrawer(); $("#drawer").classList.add("open"); $("#scrim").classList.add("open"); }
  function closeDrawer() { openId = null; $("#drawer").classList.remove("open"); $("#scrim").classList.remove("open"); }

  // ---------- Team & roles ----------
  function renderTeam() {
    const people = [...BW.state.users].sort((a, b) => ROLES.indexOf(b.role) - ROLES.indexOf(a.role) || a.name.localeCompare(b.name));
    $("#userRows").innerHTML = people.map((u) => {
      const assigned = BW.state.tickets.filter((t) => t.assigneeId === u.id && isOpen(t)).length;
      const submitted = BW.state.tickets.filter((t) => t.requesterId === u.id).length;
      return `<tr>
        <td class="title">${esc(u.name)}${u.id === user.id ? ` <span class="hint">(you)</span>` : ""}</td>
        <td>${esc(u.email || "—")}</td>
        <td><select data-role="${u.id}" aria-label="Role for ${esc(u.name)}">${options(ROLES, u.role)}</select></td>
        <td>${BW.isStaff(u) ? assigned : "—"}</td>
        <td>${submitted}</td>
        <td>${u.id === user.id ? "" : `<button class="link-btn" data-remove="${u.id}">Remove</button>`}</td>
      </tr>`;
    }).join("");
  }

  // ---------- Events ----------
  $("#tabs").addEventListener("click", (e) => { const b = e.target.closest(".tab"); if (b) { tab = b.dataset.tab; render(); } });
  $("#stats").addEventListener("click", (e) => { const b = e.target.closest(".stat"); if (b) { statFilter = b.dataset.key; render(); } });
  ["#search", "#fAssignee", "#fStatus", "#fPriority", "#fCategory", "#fLocation", "#sort"].forEach((s) => $(s).addEventListener("input", renderTable));

  $("#rows").addEventListener("click", (e) => {
    if (e.target.closest("select")) return; // quick-assign dropdown, don't open the panel
    const r = e.target.closest("tr"); if (r) openDrawer(r.dataset.id);
  });
  $("#rows").addEventListener("change", (e) => {
    const id = e.target.dataset.assign;
    if (!id) return;
    try { BW.updateTicket(id, "assigneeId", e.target.value, user); } catch (ex) { alert(ex.message); }
    render();
  });

  $("#addUserForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const f = e.target, err = $("#addUserError");
    try {
      BW.addUser({ name: f.name.value, email: f.email.value, role: f.role.value });
      f.reset(); f.role.value = "Requester"; err.hidden = true;
    } catch (ex) { err.textContent = ex.message; err.hidden = false; }
    render();
  });
  $("#userRows").addEventListener("change", (e) => {
    const id = Number(e.target.dataset.role);
    if (!id) return;
    const u = BW.userById(id);
    if (u.id === user.id && e.target.value !== "Admin" && !confirm("Remove your own Admin access? You won't be able to manage roles anymore.")) return render();
    try { BW.setRole(id, e.target.value, user); } catch (ex) { alert(ex.message); }
    render();
  });
  $("#userRows").addEventListener("click", (e) => {
    const id = Number(e.target.dataset.remove);
    if (!id) return;
    const u = BW.userById(id);
    if (!confirm(`Remove ${u.name}? Their open tickets will become unassigned. Tickets they submitted are kept.`)) return;
    try { BW.removeUser(id, user); } catch (ex) { alert(ex.message); }
    render();
  });

  $("#exportCsv").addEventListener("click", () => {
    const cols = [["id", (t) => t.id], ["title", (t) => t.title], ["description", (t) => t.description], ["category", (t) => t.category],
      ["priority", (t) => t.priority], ["status", (t) => t.status], ["location", (t) => t.location],
      ["requester", (t) => BW.requesterName(t)], ["contact", (t) => t.contact], ["assigned_to", (t) => BW.nameOf(t.assigneeId, "")],
      ["created", (t) => t.createdAt], ["updated", (t) => t.updatedAt]];
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = [cols.map((c) => c[0]).join(","), ...filtered().map((t) => cols.map((c) => q(c[1](t))).join(","))];
    BW.download(`birchwood-tickets-${new Date().toISOString().slice(0, 10)}.csv`, lines.join("\r\n"), "text/csv");
  });
  $("#exportJson").addEventListener("click", () =>
    BW.download(`birchwood-helpdesk-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(BW.state, null, 2), "application/json"));
  $("#importJson").addEventListener("change", async (e) => {
    const file = e.target.files[0]; if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!Array.isArray(data.tickets) || !Array.isArray(data.users)) throw new Error();
      if (confirm(`Restore ${data.tickets.length} tickets and ${data.users.length} people? This replaces everything in this browser.`)) {
        BW.replaceState(data); closeDrawer(); render();
      }
    } catch { alert("That file is not a valid Help Desk backup."); }
    e.target.value = "";
  });

  $("#scrim").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && openId) closeDrawer(); });
  BW.onExternalChange(render);

  render();
})();

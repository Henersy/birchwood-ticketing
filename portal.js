/* Requester page: submit tickets and follow your own. */
(() => {
  "use strict";
  const { $, esc, cls, fmt, options, CONFIG, OPEN_STATES } = BW;
  let user = null;
  let openId = null;

  const form = $("#newForm");
  form.category.innerHTML = options(CONFIG.categories);
  form.priority.innerHTML = options(CONFIG.priorities, "Medium");
  form.location.innerHTML = options(CONFIG.locations);

  function render() {
    user = BW.currentUser();
    if (!user) return start();
    BW.renderUserArea($("#userArea"), user, start);
    $("#deskLink").hidden = !BW.isStaff(user);

    const showClosed = $("#showClosed").checked;
    const mine = BW.state.tickets
      .filter((t) => t.requesterId === user.id && (showClosed || OPEN_STATES.includes(t.status)))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

    $("#myTickets").innerHTML = mine.length ? mine.map((t) => `
      <button class="my-ticket" data-id="${esc(t.id)}">
        <div class="mt-top"><span class="mt-id">${esc(t.id)}</span><span class="pill s-${cls(t.status)}">${esc(t.status)}</span></div>
        <div class="mt-title">${esc(t.title)}</div>
        <div class="mt-meta">${t.assigneeId ? `Assigned to ${esc(BW.nameOf(t.assigneeId))}` : "Waiting for IT to pick it up"} · updated ${fmt(t.updatedAt)}</div>
      </button>`).join("")
      : `<p class="empty">${showClosed ? "You haven't submitted any tickets yet." : "No open tickets. Nice!"}</p>`;

    if (openId) renderDrawer();
  }

  function renderDrawer() {
    const t = BW.ticketById(openId);
    if (!t || t.requesterId !== user.id) return closeDrawer();
    BW.renderTicketPanel($("#drawerBody"), t, user, { manage: false, onClose: closeDrawer, onChange: render });
  }
  function openDrawer(id) { openId = id; renderDrawer(); $("#drawer").classList.add("open"); $("#scrim").classList.add("open"); }
  function closeDrawer() { openId = null; $("#drawer").classList.remove("open"); $("#scrim").classList.remove("open"); }

  async function start() {
    closeDrawer();
    $("#userArea").innerHTML = "";
    await BW.promptSignIn({ title: "Welcome to the IT Help Desk", note: "Tell us who you are so IT can follow up with you." });
    render();
  }

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const t = BW.createTicket(Object.fromEntries(new FormData(form)), user);
    form.reset();
    form.priority.value = "Medium";
    const ok = $("#success");
    ok.innerHTML = `Thanks! Your ticket <b>${esc(t.id)}</b> was submitted. You can follow it under “My tickets”.`;
    ok.hidden = false;
    render();
  });

  $("#myTickets").addEventListener("click", (e) => { const b = e.target.closest(".my-ticket"); if (b) openDrawer(b.dataset.id); });
  $("#showClosed").addEventListener("change", render);
  $("#scrim").addEventListener("click", closeDrawer);
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && openId) closeDrawer(); });
  BW.onExternalChange(render);

  render();
})();

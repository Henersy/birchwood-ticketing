import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router";
import { SearchBox } from "../components/ui";

/** Top-bar search: a ticket number opens the ticket, anything else searches the queue. */
export function GlobalTicketSearch() {
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = q.trim();
    if (!text) return;
    const m = /^(?:bw-)?(\d{4,9})$/i.exec(text);
    navigate(m ? `/desk/tickets/${m[1]}` : `/desk/tickets?view=all&q=${encodeURIComponent(text)}`);
    setQ("");
  };
  return (
    <form role="search" onSubmit={submit} className="topbar-search hide-sm">
      <SearchBox value={q} onChange={setQ} placeholder="Quick search, or go to BW-10001" label="Quick ticket search" />
    </form>
  );
}

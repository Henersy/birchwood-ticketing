import { Construction } from "lucide-react";
import type { ReactNode } from "react";
import { useDocumentTitle } from "../lib/hooks";
import { PageHeader } from "./ui";

/** A clearly labelled screen for a feature planned in a later phase. Shows no simulated data. */
export function Placeholder({ title, phase, description, planned }: { title: string; phase: number; description: string; planned: ReactNode[] }) {
  useDocumentTitle(title);
  return (
    <div className="page page-narrow">
      <PageHeader title={title} />
      <div className="placeholder stack" data-testid="placeholder">
        <div className="row"><Construction size={20} style={{ color: "var(--warning)" }} aria-hidden /><strong>Coming in Phase {phase}</strong>
          <span className="badge badge-neutral">Not available yet</span></div>
        <p className="text-2">{description}</p>
        <div>
          <h3 style={{ marginBottom: 6 }}>Planned</h3>
          <ul className="text-2" style={{ margin: 0, paddingLeft: 20 }}>{planned.map((p, i) => <li key={i}>{p}</li>)}</ul>
        </div>
      </div>
    </div>
  );
}

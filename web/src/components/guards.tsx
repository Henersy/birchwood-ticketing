import { ShieldX } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router";
import { useSession } from "../auth/session";
import { EmptyState } from "./ui";

/**
 * Hides screens a person isn't allowed to use. This is for a tidy interface only:
 * the server checks every request independently, so bypassing this changes nothing.
 */
export function RequireRole({ role, children }: { role: "staff" | "admin"; children: ReactNode }) {
  const { isStaff, isAdmin } = useSession();
  const ok = role === "admin" ? isAdmin : isStaff;
  if (ok) return <>{children}</>;
  return (
    <div className="page page-narrow">
      <div className="panel" style={{ marginTop: 40 }}>
        <EmptyState icon={<ShieldX />} title="You don't have access to this page"
          action={<Link to="/" className="btn btn-primary">Go to the Help Desk</Link>}>
          {role === "admin" ? "This area is for Help Desk administrators." : "This area is for the IT team."} If you think you need access, ask IT.
        </EmptyState>
      </div>
    </div>
  );
}

export function NotFound() {
  return (
    <div className="page page-narrow">
      <div className="panel" style={{ marginTop: 40 }}>
        <EmptyState title="Page not found" action={<Link to="/" className="btn">Go home</Link>}>That address doesn't match any page.</EmptyState>
      </div>
    </div>
  );
}

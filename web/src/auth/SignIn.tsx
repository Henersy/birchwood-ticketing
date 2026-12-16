import { AlertTriangle, LogIn, ShieldCheck } from "lucide-react";
import { Avatar, Banner, Button } from "../components/ui";
import { logoUrl } from "../components/shell";
import { IS_DEMO, useSession } from "./session";

export function SignIn() {
  const { mode, accounts, signIn, error } = useSession();
  const picker = mode === "Development" || mode === "Demo";
  return (
    <div className="signin">
      <div className="signin-card">
        <header>
          <img src={logoUrl} alt="Birchwood Foods" />
          <h1 style={{ marginTop: 12 }}>IT Help Desk</h1>
          <p className="muted" style={{ marginTop: 4 }}>
            {mode === "Demo" ? "Choose which view to preview." : picker ? "Choose a fictional account to continue." : "Sign in with your Birchwood Microsoft 365 account."}
          </p>
        </header>
        <div className="stack" style={{ padding: "16px 24px 24px" }}>
          {IS_DEMO && (
            <Banner kind="info" title="Preview.">
              This is an empty preview of the help desk. It isn't connected to the company system, and anything you enter stays in this browser tab only.
            </Banner>
          )}
          {mode === "Development" && (
            <Banner kind="warn" icon={<AlertTriangle aria-hidden />} title="Development sign-in.">
              Fictional accounts only. This option does not exist in production, where everyone signs in with Microsoft.
            </Banner>
          )}
          {error && <Banner kind="error">{error}</Banner>}
          {picker ? (
            <div className="stack-sm" role="list" aria-label="Accounts">
              {accounts.map((a) => (
                <button key={a.email} type="button" role="listitem" className="account" onClick={() => void signIn(a.email)}>
                  <Avatar name={a.displayName} staff={a.role !== "Requester"} />
                  <span className="grow">
                    <strong>{a.displayName}</strong>
                    <span className="muted small" style={{ display: "block" }}>{a.roleLabel}{a.department ? ` · ${a.department}` : ""}</span>
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <>
              <Button variant="primary" size="lg" block icon={<LogIn />} onClick={() => void signIn()}>Sign in with Microsoft</Button>
              <p className="muted small row" style={{ justifyContent: "center" }}><ShieldCheck size={14} aria-hidden />Single sign-on with your company account</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App";
import { SessionProvider, useSession } from "./auth/session";
import { SignIn } from "./auth/SignIn";
import { ConfirmProvider, ToastProvider } from "./components/feedback";
import { logoUrl } from "./components/shell";
import { Skeleton } from "./components/ui";
import { applyTheme, watchSystemTheme } from "./lib/prefs";
import { RealtimeProvider } from "./lib/realtime";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/components.css";

applyTheme();
watchSystemTheme();

function Root() {
  const { status, error } = useSession();
  if (status === "loading")
    return (
      <div className="signin" aria-busy="true" aria-label="Loading the help desk">
        <div className="signin-card" style={{ padding: 24 }}><img src={logoUrl} alt="Birchwood Foods" style={{ height: 40 }} /><div className="stack" style={{ marginTop: 16 }}><Skeleton height={14} /><Skeleton height={14} width="70%" /></div></div>
      </div>
    );
  if (status === "error")
    return (
      <div className="signin">
        <div className="signin-card" style={{ padding: 24 }} role="alert">
          <img src={logoUrl} alt="Birchwood Foods" style={{ height: 40 }} />
          <h1 style={{ marginTop: 12 }}>The help desk couldn't start</h1>
          <p className="text-2" style={{ marginTop: 8 }}>{error}</p>
          <p className="muted small" style={{ marginTop: 8 }}>If this keeps happening, call the IT Help Desk.</p>
          <button type="button" className="btn btn-primary" style={{ marginTop: 16 }} onClick={() => location.reload()}>Try again</button>
        </div>
      </div>
    );
  if (status === "signedOut") return <SignIn />;
  return <App />;
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ToastProvider>
      <ConfirmProvider>
        <SessionProvider>
          <RealtimeProvider>
          <BrowserRouter basename={import.meta.env.BASE_URL.replace(/\/$/, "")}>
            <Root />
          </BrowserRouter>
          </RealtimeProvider>
        </SessionProvider>
      </ConfirmProvider>
    </ToastProvider>
  </StrictMode>,
);

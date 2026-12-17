"use client";

import { useEffect, useState } from "react";
import { Logo } from "@/components/Icon";
import { SkeletonRows } from "@/components/ui";
import { supabase } from "@/lib/supabase/client";
import { isTrustedRedirect, redirectHost } from "@/lib/trustedClient";

// Supabase's OAuth server sends claude.ai's sign-in here (Authorization Path).
// Signed in already (the proxy guarantees it), so this only asks: let Claude in?
type Details = { id: string; client: string; host: string; trusted: boolean };
type State = { kind: "loading" } | { kind: "ask"; details: Details } | { kind: "busy" } | { kind: "error" };

export default function Consent() {
  const [state, setState] = useState<State>({ kind: "loading" });

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("authorization_id");
    if (!id) return window.location.replace("/"); // opened directly, not from Claude
    (async () => {
      const { data, error } = await supabase().auth.oauth.getAuthorizationDetails(id);
      {
        if (error || !data) return setState({ kind: "error" });
        // Already approved before: Supabase hands back where to continue (only ever to Claude).
        if (!("authorization_id" in data)) {
          return isTrustedRedirect(data.redirect_url) ? window.location.assign(data.redirect_url) : setState({ kind: "error" });
        }
        setState({
          kind: "ask",
          details: {
            id,
            client: data.client?.name || "An app",
            host: redirectHost(data.redirect_uri),
            trusted: isTrustedRedirect(data.redirect_uri),
          },
        });
      }
    })();
  }, []);

  async function decide(approve: boolean) {
    if (state.kind !== "ask") return;
    if (approve && !state.details.trusted) return; // never hand a code to anyone but Claude
    const id = state.details.id;
    setState({ kind: "busy" });
    const oauth = supabase().auth.oauth;
    const { data, error } = approve
      ? await oauth.approveAuthorization(id, { skipBrowserRedirect: true })
      : await oauth.denyAuthorization(id, { skipBrowserRedirect: true });
    if (error || !data?.redirect_url) return setState({ kind: "error" });
    window.location.assign(data.redirect_url);
  }

  return (
    <main className="auth-wrap">
      <section>
        <Logo size={34} />
        <div className="card stack" style={{ marginTop: 26, gap: 12 }}>
          {state.kind === "error" && <p className="muted" style={{ margin: 0 }}>Link expired. Try again from Claude.</p>}
          {(state.kind === "loading" || state.kind === "busy") && <SkeletonRows n={2} h={44} />}
          {state.kind === "ask" && (
            <>
              <p style={{ margin: 0 }}>
                <b>{state.details.client}</b> wants to read and edit your household&apos;s tasks, meals and things, and read the
                baby log.
              </p>
              <p className={state.details.trusted ? "small muted" : "error"} style={{ margin: "0 0 4px" }}>
                {state.details.trusted
                  ? `Returns to ${state.details.host}.`
                  : `Not Claude: it would send access to ${state.details.host}.`}
              </p>
              {state.details.trusted && (
                <button className="btn block" type="button" onClick={() => decide(true)}>
                  Allow
                </button>
              )}
              <button className="btn secondary block" type="button" onClick={() => decide(false)}>
                Deny
              </button>
            </>
          )}
        </div>
      </section>
    </main>
  );
}

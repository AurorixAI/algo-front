// REGIME-PREVIEW in a real DOM: the REAL window «Изменить способ оплаты?», the journal of the settings and the page of the settings; the server is answered by the test through `route`.
import React from "react";
import { createRoot } from "react-dom/client";
import { RegimeChangeDialog } from "@/components/settings/regime-change-dialog";
import { PaymentsHistory } from "@/components/settings/payments-history";
import OwnerSettingsPage from "@/app/owner/settings/page";
import { useAuthStore } from "@/lib/store";
import { usePaymentsSummary } from "@/lib/payments-summary";

const w = window as any;
w.__log = [] as string[];
const log = (text: string) => w.__log.push(text);

function Dialog({ changes, body, error, errorKind, errorCode, saving, newIsPackage }: { changes: Record<string, unknown>; body?: Record<string, unknown>; error?: string | null; errorKind?: "server" | "form"; errorCode?: string | null; saving?: boolean; newIsPackage?: boolean }) {
  return <RegimeChangeDialog open changes={changes} body={body ?? changes} newIsPackage={Boolean(newIsPackage)} saving={Boolean(saving)} error={error ?? null} errorKind={errorKind} errorCode={errorCode ?? null} onNoImpact={() => log("no-impact")} onConfirm={(computedOn, cancel) => log(`confirm ${computedOn} ${cancel}`)} onClose={() => log("close")} />;
}

w.mount = (name: string, user: Record<string, unknown> = { role: "owner", org_role: "owner" }, props: any = {}) => {
  useAuthStore.setState({ user: { id: "u1", email: "a@b.c", first_name: "A", last_name: "B", full_name: "A B", ...user } as never, isAuthenticated: true });
  const root = createRoot(document.getElementById("root")!);
  w.__root = root;
  switch (name) {
    case "dialog":
      root.render(<Dialog {...props} />);
      break;
    case "history":
      root.render(<div className="mx-auto max-w-2xl p-4"><PaymentsHistory refreshKey={props.refreshKey} /></div>);
      break;
    case "settings":
      w.__search = props?.section ? `section=${props.section}` : "section=payments";
      usePaymentsSummary.setState({ available: true, loaded: true });
      root.render(<OwnerSettingsPage />);
      break;
    default:
      break;
  }
};
/** Re-renders the page of the settings (the stub of the router does not: the test sets `__search` and asks for a new frame). */
w.rerenderSettings = () => w.__root.render(<OwnerSettingsPage />);
/** Re-renders the opened window with other props (a refusal of the saving arrives while the window is open). */
w.update = (props: any) => w.__root.render(<Dialog {...props} />);

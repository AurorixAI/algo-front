// UZ-С5: the window of the consent to a debt in a real DOM - the REAL flow «Сбросить решение» (the dry run, the question with the block «Появится долг», the confirm host); the server is answered by the script of the frames.
import React from "react";
import { createRoot } from "react-dom/client";
import { ConfirmHost } from "@/components/ui/confirm-host";
import { confirmExcuseReset } from "@/components/attendance/confirm-excuse-reset";
import { useAuthStore } from "@/lib/store";

const w = window as any;
w.mountDebt = () => {
  useAuthStore.setState({ user: { id: "u1", email: "a@b.c", first_name: "A", last_name: "B", full_name: "A B", role: "owner", org_role: "owner" } as never, isAuthenticated: true } as never);
  createRoot(document.getElementById("root")!).render(<ConfirmHost />);
  setTimeout(() => { void confirmExcuseReset({ id: "e1", status: "confirmed" }).then((done) => { w.__result = done === true; }).catch((error) => { w.__result = String(error); }); }, 30);
};

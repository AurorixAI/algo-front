// The choice of the language in a real DOM (UZ P1-Б, part В/Г): the REAL component in the menu place; the server is answered by the test through `route`.
import React from "react";
import { createRoot } from "react-dom/client";
import { LanguageSwitch } from "@/components/layout/language-switch";

const w = window as any;
w.mountMenuSwitch = () => {
  createRoot(document.getElementById("root")!).render(<div style={{ width: 280 }}><LanguageSwitch variant="menu" /></div>);
};

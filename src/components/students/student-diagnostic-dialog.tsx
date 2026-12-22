"use client";

import { Select } from "@/components/ui/select";
import { useState } from "react";
import { Check, Copy, Send } from "lucide-react";
import QRCode from "qrcode.react";
import { orgApi } from "@/lib/api";
import { inviteCodeNote } from "@/lib/diagnostic-invite";
import { DIAGNOSTIC_KIND_LABEL, diagnosticLink, diagnosticLinkDisplay, shareUrls, type DiagnosticKind } from "@/lib/student-diagnostic";
import { useCentreLanguage } from "@/lib/centre-language";
import { useCopy } from "@/lib/use-copy";
import { Modal } from "@/components/ui/modal";
import { ModalActions } from "@/components/ui/modal-actions";
import { MODAL_ACTIONS_FOOTER_CLASS } from "@/lib/modal-layout";
import { Button } from "@/components/ui/button";

const CLASS_LEVELS = [5, 6, 7, 8, 9, 10, 11];

/**
 * «Новая диагностика…» on the card of a student (administrator): the kind and the class, then the invite: the link, the QR code, WhatsApp
 * and Telegram, like step 2 of «Новый ученик» - but for a student who already exists.
 */
export function StudentDiagnosticDialog({ open, studentId, studentName, classLevel, initialKind, onClose, onCreated }: {
  open: boolean;
  studentId: string;
  studentName: string;
  classLevel: number;
  initialKind: DiagnosticKind;
  onClose: () => void;
  /** The invite exists: the card reads its diagnostics again. */
  onCreated: () => void;
}) {
  const [kind, setKind] = useState<DiagnosticKind>(initialKind);
  const [level, setLevel] = useState<number>(classLevel);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const { copied, copy } = useCopy();
  const centreLang = useCentreLanguage();      // UZ-C3 fix B: the link for a student carries the language of the centre

  const link = code && typeof window !== "undefined" ? diagnosticLink(window.location.origin, code, centreLang) : "";
  const share = shareUrls(link);
  const levels = CLASS_LEVELS.includes(classLevel) ? CLASS_LEVELS : [...CLASS_LEVELS, classLevel].sort((a, b) => a - b);

  const create = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const invite = await orgApi.createDiagnostic({ student_id: studentId, class_level: level, diagnostic_type: kind });
      setCode(invite.code);
      setExpiresAt(invite.expires_at ?? null);
      onCreated();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Не удалось создать диагностику");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      title="Новая диагностика"
      description={`${studentName} · ${classLevel} класс`}
      onClose={onClose}
      busy={busy}
      footerClassName={MODAL_ACTIONS_FOOTER_CLASS}
      footer={code
        ? <ModalActions primary="Готово" onPrimary={onClose} />
        : <ModalActions primary="Создать ссылку" onPrimary={() => void create()} busy={busy} onCancel={onClose} />}
    >
      {code ? (
        <div className="space-y-4 pb-2" data-testid="student-diagnostic-created">
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/70 p-4 sm:flex-row sm:items-center">
            <div className="shrink-0 rounded-xl border border-slate-200 bg-white p-3"><QRCode value={link} size={120} /></div>
            <div className="min-w-0 flex-1 space-y-2">
              <p className="text-xs font-semibold text-slate-500">Ссылка для прохождения</p>
              <p className="select-all truncate rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs text-slate-700">{code && link ? diagnosticLinkDisplay(window.location.host, code) : ""}</p>
              <p className="text-xs text-slate-500">{inviteCodeNote(expiresAt)}</p>
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <Button type="button" onClick={() => void copy(link, "link")} variant="secondary" size="md">
              {copied === "link" ? <Check className="h-4 w-4 text-emerald-600" /> : <Copy className="h-4 w-4" />}
              {copied === "link" ? "Скопировано" : "Копировать ссылку"}
            </Button>
            <a href={share.whatsapp} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-emerald-50"><Send className="h-4 w-4 text-emerald-600" />WhatsApp</a>
            <a href={share.telegram} target="_blank" rel="noopener noreferrer" className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-700 hover:bg-sky-50"><Send className="h-4 w-4 text-sky-500" />Telegram</a>
          </div>
        </div>
      ) : (
        <div className="space-y-4 pb-2">
          <div>
            <label htmlFor="student-diagnostic-kind" className="mb-1 block text-xs font-semibold text-slate-600">Вид диагностики</label>
            <Select
              id="student-diagnostic-kind"
              value={kind}
              onChange={(event) => setKind(event.target.value as DiagnosticKind)}
              options={(Object.keys(DIAGNOSTIC_KIND_LABEL) as DiagnosticKind[]).map((value) => ({ value, label: DIAGNOSTIC_KIND_LABEL[value] }))}
              buttonClassName="bg-white py-2.5"
            />
          </div>
          <div>
            <label htmlFor="student-diagnostic-class" className="mb-1 block text-xs font-semibold text-slate-600">Класс</label>
            <Select
              id="student-diagnostic-class"
              value={String(level)}
              onChange={(event) => setLevel(Number(event.target.value))}
              options={levels.map((value) => ({ value: String(value), label: `${value} класс` }))}
              className="sm:w-1/2"
              buttonClassName="bg-white py-2.5"
            />
          </div>
          {error && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-800">{error}</p>}
        </div>
      )}
    </Modal>
  );
}

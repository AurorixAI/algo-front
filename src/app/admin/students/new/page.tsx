"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { GlassCard } from "@/components/ui/glass-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import {
  ArrowLeft,
  ArrowRight,
  Send,
  Copy,
  Check,
  AlertCircle,
  Loader2,
} from "lucide-react";
import Link from "next/link";
import QRCode from "qrcode.react";
import { orgApi } from "@/lib/api";
import { inviteCodeNote } from "@/lib/diagnostic-invite";
import { FULL_NAME_NEEDS_TWO_WORDS, splitFullName } from "@/lib/full-name";
import { useToast } from "@/components/ui/toast";
import { copyText } from "@/lib/use-copy";
import { COPY_FAILED_TEXT } from "@/lib/exam-link";
import { useCentreLanguage } from "@/lib/centre-language";
import { diagnosticLink as diagnosticLinkOf, diagnosticLinkDisplay } from "@/lib/student-diagnostic";
import { formatUzPhone, isValidUzPhone } from "@/lib/phone";
import { RadioCard } from "@/components/ui/radio-card";
import { Notice } from "@/components/ui/notice";

type Step = 1 | 2;

/** The student is created but the link of the diagnostic is not: said as it is, with the one action that repeats ONLY the link (the student is not created twice). */
const LINK_FAILED_TEXT = "Ученик создан, но ссылку на диагностику создать не удалось";
/** The main button of that state: it creates ONLY the link; the fields above it are closed (the student exists). */
const LINK_RETRY_TEXT = "Создать ссылку ещё раз";

export default function NewStudentPage() {
  const { showToast, toastNode } = useToast();
  const centreLang = useCentreLanguage();      // UZ-C3 fix B: the link for a student carries the language of the centre
  const [step, setStep] = useState<Step>(1);
  const [copied, setCopied] = useState(false);
  const [nameTouched, setNameTouched] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  /** The id of the student this page already created: the retry of a failed link creates the link only. */
  const [createdStudentId, setCreatedStudentId] = useState<string | null>(null);
  const [diagnosticCode, setDiagnosticCode] = useState<string>("");
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    phone: "+998 ",
    grade: "",
    expectedLevel: "",
    comment: "",
  });

  const grades = [
    { value: "5", label: "5 класс" },
    { value: "6", label: "6 класс" },
    { value: "7", label: "7 класс" },
    { value: "8", label: "8 класс" },
    { value: "9", label: "9 класс" },
    { value: "10", label: "10 класс" },
    { value: "11", label: "11 класс" },
  ];

  const levels = [
    { value: "A", label: "A — Отличник (уверенно решает сложные задачи)" },
    { value: "B", label: "B — Хорошист (справляется с большинством)" },
    { value: "C", label: "C — Средний (есть пробелы)" },
    { value: "D", label: "D — Слабый (серьёзные трудности)" },
  ];

  const diagnosticLink = diagnosticCode
    ? diagnosticLinkOf(window.location.origin, diagnosticCode, centreLang)
    : "";

  const nameOk = splitFullName(formData.name) !== null;
  /** The student is created and the link is not (on this step that is the only way to hold his id): the fields are closed, the message and the main button are at the bottom, where the person presses. */
  const linkFailed = createdStudentId !== null;

  const handleCopy = () => {
    void copyText(diagnosticLink).then((ok) => {
      if (!ok) { showToast(COPY_FAILED_TEXT, "error"); return; }
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleCreateStudent = async () => {
    setIsSubmitting(true);
    setApiError(null);
    try {
      // Split name into first_name / last_name
      // one word is not a surname: it must not be copied into both fields (F-A23); the button is off and the field says why
      const name = splitFullName(formData.name);
      if (!name) {
        setNameTouched(true);
        setIsSubmitting(false);
        return;
      }

      // Build comment with level info
      const levelLabel = levels.find((l) => l.value === formData.expectedLevel)?.label;
      const commentParts: string[] = [];
      if (levelLabel) commentParts.push(`Уровень: ${levelLabel}`);
      if (formData.comment.trim()) commentParts.push(formData.comment.trim());
      const comment = commentParts.join(". ") || undefined;

      // 1. Create student (once: after a failed link the retry skips this step)
      let studentId: string = createdStudentId ?? "";
      if (!createdStudentId) {
        const student = await orgApi.createStudent({
          first_name: name.first_name,
          last_name: name.last_name,
          class_level: parseInt(formData.grade),
          student_phone: formData.phone.trim(),
          comment,
        });
        studentId = student.id;
        setCreatedStudentId(studentId);
      }

      // 2. Create diagnostic invite
      const diagnostic = await orgApi.createDiagnostic({
        student_id: studentId,
        class_level: parseInt(formData.grade),
        diagnostic_type: "initial",
      });

      setDiagnosticCode(diagnostic.code);
      setExpiresAt(diagnostic.expires_at ?? null);
      setStep(2);
    } catch (err: any) {
      setApiError(err.message || "Ошибка при создании ученика");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleReset = () => {
    setStep(1);
    setDiagnosticCode("");
    setExpiresAt(null);
    setApiError(null);
    setCreatedStudentId(null);
    setFormData({ name: "", phone: "+998 ", grade: "", expectedLevel: "", comment: "" });
  };

  const whatsappUrl = diagnosticLink
    ? `https://wa.me/?text=${encodeURIComponent(`Пройдите диагностику по математике: ${diagnosticLink}`)}`
    : "#";
  const telegramUrl = diagnosticLink
    ? `https://t.me/share/url?url=${encodeURIComponent(diagnosticLink)}&text=${encodeURIComponent("Пройдите диагностику по математике")}`
    : "#";

  return (
    <div className={`mx-auto transition-all duration-300 ${step === 2 ? "max-w-4xl" : "max-w-2xl"}`}>
      <h1 className="text-2xl font-bold text-slate-900 mb-2">Новый ученик</h1>
      <p className="text-slate-500 mb-6">Регистрация и запуск диагностики</p>
          {/* Back button */}
          <Link href="/admin/diagnostics">
            <Button variant="ghost" size="sm" className="mb-6" icon={<ArrowLeft className="w-4 h-4" />}>
              Назад
            </Button>
          </Link>

          {/* Step 1: Student Info */}
          {step === 1 && (
            <motion.div
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
            >
              <GlassCard variant="elevated" className="p-8">
                <div className="mb-6">
                  <h2 className="text-xl font-semibold text-slate-900">Информация об ученике</h2>
                  <p className="text-sm text-slate-500">Заполните данные для регистрации</p>
                </div>

                {!linkFailed && apiError && (
                  <div className="flex items-center gap-2 p-3 mb-5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
                    <AlertCircle className="w-4 h-4 flex-shrink-0" />
                    <span>{apiError}</span>
                  </div>
                )}

                <div className="space-y-5">
                  <Input
                    label="Имя и фамилия"
                    placeholder="Алия Каримова"
                    value={formData.name}
                    onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                    disabled={linkFailed}
                    onBlur={() => setNameTouched(true)}
                    error={nameTouched && formData.name.trim() && !nameOk ? FULL_NAME_NEEDS_TWO_WORDS : undefined}
                  />

                  <Input
                    label="Телефон ученика"
                    placeholder="+998 XX XXX XX XX"
                    required
                    value={formData.phone}
                    onChange={(e) => setFormData({ ...formData, phone: formatUzPhone(e.target.value) })}
                    disabled={linkFailed}
                  />

                  <Select
                    label="Класс обучения"
                    placeholder="Выберите класс"
                    options={grades}
                    value={formData.grade}
                    onChange={(e) => setFormData({ ...formData, grade: e.target.value })}
                    disabled={linkFailed}
                  />

                  <div>
                    <span id="admin-student-level-label" className="block text-sm font-medium text-slate-700 mb-3">
                      Предварительная оценка уровня (со слов)
                    </span>
                    <div role="radiogroup" aria-labelledby="admin-student-level-label" className="space-y-2">
                      {levels.map((level) => (
                        <RadioCard
                          key={level.value}
                          name="level"
                          value={level.value}
                          checked={formData.expectedLevel === level.value}
                          onChange={(e) => setFormData({ ...formData, expectedLevel: e.target.value })}
                          disabled={linkFailed}
                        >
                          {level.label}
                        </RadioCard>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label htmlFor="admin-student-kommentariy" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Комментарий (опционально)
                    </label>
                    <textarea
                      id="admin-student-kommentariy"
                      placeholder="Хочет подготовиться к олимпиаде..."
                      value={formData.comment}
                      onChange={(e) => setFormData({ ...formData, comment: e.target.value })}
                      disabled={linkFailed}
                      className="w-full px-4 py-2.5 rounded-xl bg-white/80 border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 disabled:opacity-60 transition-all resize-none h-24"
                    />
                  </div>

                  {linkFailed && <Notice variant="warning" testId="student-link-failed">{LINK_FAILED_TEXT}</Notice>}

                  <Button
                    onClick={handleCreateStudent}
                    className="w-full"
                    size="lg"
                    loading={isSubmitting}
                    icon={isSubmitting ? undefined : <ArrowRight className="w-4 h-4" />}
                    disabled={!nameOk || !formData.grade || !isValidUzPhone(formData.phone) || isSubmitting}
                  >
                    {isSubmitting ? "Создание..." : linkFailed ? LINK_RETRY_TEXT : "Создать и получить ссылку"}
                  </Button>
                </div>
              </GlassCard>
            </motion.div>
          )}

          {/* Step 2: QR Code & Link */}
          {step === 2 && (
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
            >
              <GlassCard variant="elevated" className="p-6 sm:p-8 md:p-10 shadow-xl border border-slate-200/80">
                <div className="text-center mb-8">
                  <div className="w-16 h-16 mx-auto mb-4 rounded-2xl bg-emerald-50 border border-emerald-100 flex items-center justify-center shadow-card">
                    <Check className="w-8 h-8 text-emerald-600" />
                  </div>
                  <h2 className="text-2xl font-bold text-slate-900 mb-1">Диагностика готова!</h2>
                  <p className="text-sm sm:text-base text-slate-500">
                    Ученик: <span className="font-semibold text-slate-800">{formData.name}</span> ({formData.grade} класс)
                  </p>
                </div>

                <div className="flex flex-col md:flex-row gap-6 lg:gap-8 items-center md:items-stretch justify-center mb-8 p-6 sm:p-7 bg-slate-50/70 rounded-2xl border border-slate-200/70">
                  {/* QR Code */}
                  <div className="p-5 bg-white rounded-2xl shadow-sm border border-slate-200/80 flex flex-col items-center justify-center shrink-0">
                    <QRCode value={diagnosticLink} size={168} />
                    <span className="text-xs font-semibold text-slate-500 mt-3">QR-код ссылки</span>
                  </div>

                  {/* Link & Actions */}
                  <div className="flex-1 w-full min-w-0 space-y-4 flex flex-col justify-center">
                    <div>
                      <p className="block text-xs font-semibold text-slate-500 mb-2">
                        Ссылка для прохождения
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2.5">
                        <div className="flex-1 px-4 py-3 bg-white rounded-xl border border-slate-200 text-sm font-mono text-slate-700 truncate select-all shadow-card">
                          {diagnosticCode ? diagnosticLinkDisplay(window.location.host, diagnosticCode) : ""}
                        </div>
                        <Button
                          variant="secondary"
                          onClick={handleCopy}
                          className="shrink-0 h-[46px] px-5 font-semibold"
                          icon={copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
                        >
                          {copied ? "Скопировано" : "Копировать"}
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="w-full">
                        <Button variant="secondary" className="w-full h-11 border-slate-200 hover:border-emerald-300 hover:bg-emerald-50/60 hover:text-emerald-700 transition-colors" icon={<Send className="w-4 h-4 text-emerald-600" />}>
                          WhatsApp
                        </Button>
                      </a>
                      <a href={telegramUrl} target="_blank" rel="noopener noreferrer" className="w-full">
                        <Button variant="secondary" className="w-full h-11 border-slate-200 hover:border-sky-300 hover:bg-sky-50/60 hover:text-sky-700 transition-colors" icon={<Send className="w-4 h-4 text-sky-500" />}>
                          Telegram
                        </Button>
                      </a>
                    </div>

                    <p className="text-xs text-slate-500 flex items-center gap-1.5 pt-1 font-medium">
                      <span>⏱️</span>
                      <span>{inviteCodeNote(expiresAt)}</span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row gap-3 pt-2">
                  <Button
                    variant="secondary"
                    onClick={handleReset}
                    size="lg"
                    className="flex-1 font-medium"
                  >
                    Добавить ещё
                  </Button>
                  <Link href="/admin/diagnostics" className="flex-1">
                    <Button size="lg" className="w-full font-medium">
                      К диагностикам
                    </Button>
                  </Link>
                </div>
              </GlassCard>
            </motion.div>
          )}
      {toastNode}
    </div>
  );
}

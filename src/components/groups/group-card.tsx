"use client";

import { motion } from "framer-motion";
import { GraduationCap, Users, ChevronRight, Archive, BookOpen, Wallet } from "lucide-react";
import Link from "next/link";
import { GroupInfo } from "@/lib/api";
import { LEVEL_CATEGORY_META, LEVEL_TONES } from "@/lib/diagnostic-level";
import { lessonTypeLabel, normalizeLessonType } from "@/lib/payroll";
import { formatPrice, groupPriceHref, priceLabelOf, priceNotInForceText } from "@/lib/group-price";

const CARD_PRICE_NOT_SET = "Цена не задана";
import { usePaymentsSummary } from "@/lib/payments-summary";
import { SUBSTITUTE_BADGE } from "@/lib/lesson-teacher";
import { classLabel } from "@/lib/class-label";
import { StatusChip, Tag } from "@/components/ui/chip";

interface GroupCardProps {
  group: GroupInfo & { avg_level?: "below_grade" | "at_grade" | "above_grade" | null };
  href: string;
  index?: number;
  /** A group the teacher only substitutes in: the badge text (with the date of his next lesson there). */
  substituteLabel?: string;
}

export function GroupCard({ group, href, index = 0, substituteLabel }: GroupCardProps) {
  // The price is shown only when the server sent it: the key `price_current` exists for money roles alone.
  // An archived group with no price has nothing to set: no «Цена не задана · задать» there.
  const showPrice = "price_current" in group && !(group.status === "archived" && group.price_current === null);
  const priceLabel = priceLabelOf(usePaymentsSummary((state) => state.periodMode));
  const fillPct = group.max_students > 0
    ? Math.min(100, Math.round(((group.student_count || 0) / group.max_students) * 100))
    : 0;
  const level = group.avg_level;
  const levelCfg = level
    ? { label: LEVEL_CATEGORY_META[level].label, color: LEVEL_TONES[LEVEL_CATEGORY_META[level].tone].badge }
    : null;

  return (
    <motion.div
      initial={{ opacity: 0, y: 15 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.05, duration: 0.3 }}
      className="relative bg-white rounded-2xl p-6 border border-slate-100 hover:border-primary-200 hover:shadow-xl hover:shadow-primary-100/40 transition-all duration-300 group flex flex-col h-full overflow-hidden"
    >
      
      <div className="relative z-10 flex items-start justify-between mb-6">
        <div className="w-14 h-14 rounded-2xl bg-primary-50 flex items-center justify-center text-primary-600 group-hover:scale-110 group-hover:rotate-3 transition-transform duration-300 shadow-sm shadow-primary-100/50">
          <BookOpen className="w-7 h-7" />
        </div>
        
        <div className="flex flex-col items-end gap-2">
          {/* Status Badge */}
          {group.status === "active" && !group.teacher_id ? (
            <StatusChip tone="warn" dot>Ожидание</StatusChip>
          ) : (
            <StatusChip tone={group.status === "active" ? "ok" : "neutral"} dot>{group.status === "active" ? "Активна" : "Архив"}</StatusChip>
          )}

          {group.substitution && (
            <Tag tone="violet" title="Вы ведёте в этой группе отдельные уроки вместо её преподавателя">{substituteLabel ?? SUBSTITUTE_BADGE}</Tag>
          )}
          <div className="flex items-center gap-1">
            {/* Visual arrow (actual link covers whole card, but arrow animates on hover) */}
            <div className="w-8 h-8 rounded-full bg-slate-50 flex items-center justify-center text-slate-400 group-hover:bg-primary-50 group-hover:text-primary-600 transition-colors pointer-events-none">
              <ChevronRight className="w-5 h-5 group-hover:translate-x-0.5 transition-transform" />
            </div>
          </div>
        </div>
      </div>
      
      <h3 className="relative z-10 text-xl font-bold text-slate-900 mb-2 group-hover:text-primary-600 transition-colors line-clamp-2 leading-tight">
        {group.name}
      </h3>
      
      <div className="relative z-10 flex flex-wrap items-center gap-2 mb-6 text-sm text-slate-500">
        <Tag><GraduationCap className="mr-1 inline h-3.5 w-3.5 align-text-bottom" aria-hidden="true" />{classLabel(group.class_level, "Без класса")}</Tag>
        {/* «Группа» is the rule, not news: only an individual or a pair lesson is told apart */}
        {normalizeLessonType(group.lesson_type) !== "group" && <Tag testId="group-lesson-type">{lessonTypeLabel(group.lesson_type)}</Tag>}
        {group.teacher_name && (
          <span className="text-slate-500 px-1 truncate max-w-[120px]">
            {group.teacher_name}
          </span>
        )}
        {levelCfg && (
          <span className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border backdrop-blur-sm ${levelCfg.color}`}>
            <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
            {levelCfg.label}
          </span>
        )}
      </div>

      {showPrice && (
        <p className="relative z-20 mb-4 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm" data-testid="group-card-price">
          <Wallet className="h-4 w-4 text-slate-400" aria-hidden="true" />
          {group.price_current ? (
            <span className="whitespace-nowrap font-semibold tabular-nums text-slate-800">{formatPrice(group.price_current.amount, priceLabel)}</span>
          ) : (
            <>
              {group.price_scheduled
                ? <span className="font-medium tabular-nums text-slate-800" data-testid="group-card-price-scheduled">{priceNotInForceText(group.price_scheduled, CARD_PRICE_NOT_SET)}</span>
                : <span className="font-medium text-amber-800">{CARD_PRICE_NOT_SET}</span>}
              {href && !group.price_scheduled && (
                <Link href={groupPriceHref(href.replace(/\/[^/]+\/?$/, ""), group.id)} className="text-xs font-semibold text-primary-700 hover:underline">
                  задать
                </Link>
              )}
            </>
          )}
        </p>
      )}

      <div className="relative z-10 mt-auto">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-xs font-medium text-slate-500">
          <span className="flex items-center gap-1.5">
            <Users className="h-4 w-4 shrink-0 text-slate-400" />
            {group.student_count || 0} / {group.max_students || "∞"} учеников
          </span>
          <span className="text-slate-500">{fillPct}% заполненность</span>
        </div>
        
        {group.max_students > 0 && (
          <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
            <div 
              className={`h-full rounded-full transition-all duration-500 ease-out ${fillPct >= 100 ? "bg-rose-500" : fillPct > 80 ? "bg-amber-500" : "bg-emerald-500"}`}
              style={{ width: `${Math.min(fillPct, 100)}%` }}
            />
          </div>
        )}
      </div>

      {/* Full card link overlay */}
      {href ? (
        <Link href={href} className="absolute inset-0 z-10">
          <span className="sr-only">{substituteLabel ? `Открыть урок замены: ${group.name}` : `Открыть группу ${group.name}`}</span>
        </Link>
      ) : null}
    </motion.div>
  );
}

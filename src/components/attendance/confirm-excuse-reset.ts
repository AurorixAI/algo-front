import { orgApi, type AttendanceExcuseItem } from "@/lib/api";
import { askConfirm } from "@/lib/confirm-dialog";
import { resetDecisionQuestion } from "@/lib/excuse-decision";
import { confirmDebtsBody, conflictBlockOf, ISSUED_UNREADABLE_TEXT, issuedOfAnswer, issuedUnreadableOfAnswer } from "@/lib/issued-debt";
import { effectLines, effectLineTexts, moneyEffectsOf } from "@/lib/money-effects";

/** How many times a 409 «список долгов изменился» is asked again with the fresh block before the failure is shown as it came. */
const MAX_ROUNDS = 3;

/**
 * Money-1 A3 (I-5): «Сбросить решение» asks first.  The money of THIS reset is the dry run of the server (`?dry_run=true`); the question names it, the person answers.
 * true: reset; false: the person went back.  A failure of the dry run (a closed month, a changed excuse, a dead network) is thrown - the caller words it.
 */
export async function confirmExcuseReset(excuse: { id: string; status: AttendanceExcuseItem["status"] }): Promise<boolean> {
  const dry = await orgApi.resetAttendanceExcuse(excuse.id, { expected_status: excuse.status }, { dryRun: true });
  return (await askReset(dry, null)) !== null;
}

async function askReset(dry: unknown, changedMessage: string | null) {
  // S-Y1: a block that cannot be read is not asked about - the person is not made to confirm what he does not see
  if (issuedUnreadableOfAnswer(dry)) throw new Error(ISSUED_UNREADABLE_TEXT);
  const block = moneyEffectsOf(dry);
  const question = resetDecisionQuestion(block ? effectLineTexts(effectLines(block)) : null);
  const issued = issuedOfAnswer(dry);
  const asked = await askConfirm({
    ...question,
    ...(changedMessage ? { message: `${changedMessage}\n\n${question.message ?? ""}`.trim() } : {}),
    ...(issued ? { issued, confirmLabel: "Сбросить решение и подтвердить долг" } : {}),
  });
  return asked ? { issued } : null;
}

/**
 * LEDGER-FREEZE Б1: the whole «Сбросить решение»: the dry run, the question (with the common block «Появится долг» when the reset leaves a debt where money was handed out), the save with the list the person saw.
 * A 409 «список долгов изменился» asks again with the FRESH block (nothing is closed).  null: the person went back; the updated excuse otherwise; any other failure is thrown.
 */
export async function resetExcuseConfirmed(excuse: { id: string; status: AttendanceExcuseItem["status"] }): Promise<AttendanceExcuseItem | null> {
  let dry: unknown = await orgApi.resetAttendanceExcuse(excuse.id, { expected_status: excuse.status }, { dryRun: true });
  let note: string | null = null;
  for (let round = 0; round < MAX_ROUNDS; round += 1) {
    const answer = await askReset(dry, note);
    if (answer === null) return null;
    try {
      return await orgApi.resetAttendanceExcuse(excuse.id, { expected_status: excuse.status, ...confirmDebtsBody(answer.issued) });
    } catch (cause) {
      const changed = conflictBlockOf(cause);
      if (!changed || round === MAX_ROUNDS - 1) throw cause;
      dry = { ...(dry as object), issued: changed.block };
      note = changed.message;
    }
  }
  return null;
}

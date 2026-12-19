// The real answer of `PUT /opening-balance` for a student who HAS payments, write-offs or refunds (auth-service `logica_service.py`, `OpeningService.put`): without a reason of 3..500 characters -
// 422 `REASON_REQUIRED`, for the dry run (`?dry_run=true`) too.  A fake that accepted a body without a reason hid that the window's probe never worked for such a student (spec 83 п.7).
const REASON_WORDS = "У ученика уже есть оплаты: укажите причину изменения остатка (от 3 до 500 символов)";
const reasonRefusal = (request, hasMoney = true) => {
  if (!hasMoney) return null;
  const reason = String((request.body && request.body.reason) || "").trim();
  if (reason.length >= 3 && reason.length <= 500) return null;
  return { status: 422, json: { detail: { code: "REASON_REQUIRED", message: REASON_WORDS } } };
};
module.exports = { REASON_WORDS, reasonRefusal };

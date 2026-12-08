/**
 * Latest-request-wins guard for async loads (student profile, exam history).
 *
 * Every request calls `next()` when it starts and keeps the returned token; when
 * its response arrives it applies data / error / loading state only if
 * `isCurrent(token)` — i.e. no newer request has started since.  Unlike
 * comparing a "current id" ref, this also handles A -> B -> A switches and a
 * reload of the same entity while an older request is still in flight.
 */
export interface RequestSequence {
  /** Start a request: invalidates every earlier token and returns the new one. */
  next(): number;
  /** True while `token` belongs to the most recently started request. */
  isCurrent(token: number): boolean;
}

export function createRequestSequence(): RequestSequence {
  let latest = 0;
  return {
    next: () => ++latest,
    isCurrent: (token: number) => token === latest,
  };
}

/**
 * A request for `requestedFor` may start only while that entity is still the one
 * on screen.  Callbacks captured by an older render (a save that resolves after
 * the user navigated to another student, then reloads "its" profile) fail this
 * check, so they can never become the latest request for the wrong student.
 */
export function canStartRequest(requestedFor: string | null | undefined, onScreen: string | null | undefined): boolean {
  return !!requestedFor && requestedFor === onScreen;
}

/**
 * ALGO-58: the id of a page taken from the address.  A missing, empty or literal «undefined» / «null» code is NO id: the page asks the server nothing and says «не найдено» (a request for `/students/undefined/profile` is a
 * wasted round trip and a noisy 404 / 422 in the log).  Returns "" for no id.
 */
export function usableId(value: unknown): string {
  const text = (Array.isArray(value) ? value[0] : value);
  const id = typeof text === "string" ? text.trim() : "";
  return id === "" || id === "undefined" || id === "null" ? "" : id;
}

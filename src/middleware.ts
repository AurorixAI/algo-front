import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { loginReturnTarget } from "./lib/safe-redirect";
import { DEMO_CONTACT_PATH, isLegacyDemoPath, legacyDemoAnswer } from "./lib/site-url";
import { authCookieValue, isSecureDeployment } from "./lib/auth-cookie";
import { OPEN_EXACT_PATHS, OPEN_PATH_PREFIXES } from "./lib/public-pages";
import { LANG_COOKIE } from "./lib/lang";
import { LANG_COOKIE_MAX_AGE, langParamAnswer } from "./lib/lang-switch";

/**
 * Server-side gate of the pages: a request without the session cookie goes to /login (with the return address).
 * The cookie is httpOnly and set by the server on login / refresh (see lib/auth-cookie.ts); the role check is the
 * client AuthGuard's job (middleware sees no role, only that a session cookie exists).
 */

// The ONE list of public pages is lib/public-pages.ts (K2-2: sign-in, «Забыли пароль», the pages of a one-time token / code).
const PUBLIC_PATHS = [
  ...OPEN_EXACT_PATHS,
  DEMO_CONTACT_PATH, // «Заявка на демо: напишите нам» (the answer of the old demo addresses when there is no landing to go to)
  "/icon",     // the site icon (src/app/icon.tsx) is requested before any sign-in
];

// Paths accessible without full auth (invite / link / code based)
const OPEN_PATHS = OPEN_PATH_PREFIXES;

// Files the middleware lets through without a cookie: a path whose LAST segment ends in one of these. Any
// other dot (`/owner/payments/receipt/a.b`, `/teacher/groups/x.y`) is an ordinary page and is checked.
const STATIC_FILE = /\.(?:ico|png|jpe?g|gif|svg|webp|avif|css|js|map|txt|xml|json|webmanifest|woff2?|ttf)$/i;
// ...and never under the three staff areas, whatever the ending (a file-like id there is still a page).
const STAFF_AREA = /^\/(?:owner|admin|teacher)(?:\/|$)/;

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Static & API routes — skip
  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/api") ||
    (STATIC_FILE.test(pathname) && !STAFF_AREA.test(pathname))
  ) {
    return NextResponse.next();
  }

  // The language choice (UZ_SPEC §10 п. 4): `?lang=uz|ru` puts the cookie in the answer HEADER (a year) and sends the browser back to the same
  // address without the parameter; `?lang_default=` (a link of a centre) counts only when there is no cookie yet.
  const langAnswer = langParamAnswer(request.nextUrl, request.cookies.get(LANG_COOKIE)?.value);
  if (langAnswer) {
    const back = NextResponse.redirect(new URL(langAnswer.redirectTo, request.url), 302);
    if (langAnswer.setCookie) {
      back.cookies.set(LANG_COOKIE, langAnswer.setCookie, {
        path: "/",
        maxAge: LANG_COOKIE_MAX_AGE,
        sameSite: "lax",
        secure: isSecureDeployment(process.env, request.nextUrl.protocol, request.headers.get("x-forwarded-proto")),
      });
    }
    back.headers.set("Cache-Control", "private, no-store");
    return back;
  }

  // The old demo form and the closed registration lived here; the form is on the landing now (K3 P2).  A temporary
  // redirect for the time of the move (old links of letters, ads and the old landing keep working, no 404); the campaign
  // tags (utm_*, ref) travel with it, nothing else.  The address is the RUNTIME variable SITE_URL (one image on any domain).
  // No landing to go to (empty, or the same host: a redirect to itself is a loop) -> the plain page «напишите нам».
  if (isLegacyDemoPath(pathname)) {
    const answer = legacyDemoAnswer(process.env.SITE_URL, request.headers.get("host") ?? request.nextUrl.host, request.nextUrl.search);
    if (answer.kind === "redirect") return NextResponse.redirect(answer.url, 302);
    return NextResponse.rewrite(new URL(DEMO_CONTACT_PATH, request.url));
  }

  // Public paths — allow always
  if (PUBLIC_PATHS.some((p) => pathname === p)) {
    return NextResponse.next();
  }

  // Open paths (code-based access) — allow always
  if (OPEN_PATHS.some((p) => pathname.startsWith(p))) {
    return NextResponse.next();
  }

  // Protected routes — check for auth cookie
  // Zustand persist stores data in localStorage which middleware can't access.
  // The AuthGuard on client-side handles the actual role check.
  // Here we just check if ANY auth state exists via cookie.
  // The server sets the httpOnly cookie "__Host-algo_auth_token" (plain "algo_auth_token" on http development) on login/refresh. It lives as long
  // as the session cookie says (14 days with «Запомнить меня», until the browser closes without) while the JWT inside expires after an
  // hour: a stale JWT is NOT detected here (middleware cannot refresh) - the first API call answers 401 and api() refreshes.
  const authCookie = authCookieValue(
    (name) => request.cookies.get(name),
    isSecureDeployment(process.env, request.nextUrl.protocol, request.headers.get("x-forwarded-proto")),
  );

  if (!authCookie) {
    // No token — redirect to login with the full return URL (path AND query), so that
    // /owner/settings?section=payments comes back as exactly that. Sanitised: the login
    // page follows it, and it must stay a path on this site.
    const loginUrl = new URL("/login", request.url);
    const returnTo = loginReturnTarget(pathname, request.nextUrl.search);
    if (returnTo) loginUrl.searchParams.set("redirect", returnTo);
    return NextResponse.redirect(loginUrl);
  }

  const response = NextResponse.next();

  // The three work areas show live, organization-specific data (money, attendance, personal data). A browser must never keep an obsolete
  // dashboard shell after a deployment, and the next person at a shared computer must not see a panel from the cache with «Назад»
  // (K2-2, F: `no-store` also keeps the page out of the back/forward cache).
  if (STAFF_AREA.test(pathname) || pathname.startsWith("/change-password")) {
    response.headers.set(
      "Cache-Control",
      "private, no-store, max-age=0, must-revalidate",
    );
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico).*)",
  ],
};

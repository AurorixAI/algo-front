import { NextResponse } from "next/server";

// Release data is injected at container start. It must never be cached by a
// route handler or CDN: an operator uses this endpoint to verify a deployment.
export const dynamic = "force-dynamic";

export function GET() {
  return NextResponse.json(
    {
      service: "frontend",
      // UZ P1: the language this image was built for (`ru` unless built with ALGO_LANG=uz). CI asks it with and without the cookie algo_lang.
      lang: process.env.NEXT_PUBLIC_ALGO_LANG === "uz" ? "uz" : "ru",
      app_version: "1.0.0",
      release_sha: process.env.RELEASE_SHA || "unknown",
      release_ref: process.env.RELEASE_REF || "unknown",
      released_at: process.env.RELEASED_AT || "unknown",
    },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}

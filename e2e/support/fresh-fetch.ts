/**
 * A WRITE (everything but GET / HEAD) of the support clients goes on its OWN fresh connection (`agent: false`): the server closes an idle keep-alive socket (uvicorn `--keep-alive 5`), a write that
 * `fetch` sent into such a socket fails with «other side closed» and is deliberately never repeated.  The product is not touched by this (nginx opens a new connection to the server every time).
 * The answer is a standard `Response` (status, every header including several `set-cookie`, the body); a read is the plain `fetch`.  No repeat of a write here.
 */
import http from "node:http";
import https from "node:https";

export async function sendFetch(url: string | URL, init: RequestInit = {}): Promise<Response> {
  const method = (init.method ?? "GET").toUpperCase();
  if (method === "GET" || method === "HEAD") return fetch(url, init);
  // the Request turns a string, a FormData or a Blob body into bytes with its own headers (the multipart boundary)
  const request = new Request(url, init);
  const body = Buffer.from(await request.arrayBuffer());
  const target = new URL(url);
  const lib = target.protocol === "https:" ? https : http;
  const headers: Record<string, string> = {};
  request.headers.forEach((value, key) => { headers[key] = value; });
  headers["content-length"] = String(body.length);
  return new Promise<Response>((resolve, reject) => {
    const outgoing = lib.request(target, { method, headers, agent: false }, (incoming) => {
      const chunks: Buffer[] = [];
      incoming.on("data", (chunk: Buffer) => chunks.push(chunk));
      incoming.on("error", reject);
      incoming.on("end", () => {
        const answer = new Headers();
        for (const [key, value] of Object.entries(incoming.headers)) {
          if (Array.isArray(value)) value.forEach((one) => answer.append(key, one));
          else if (value !== undefined) answer.append(key, value);
        }
        const status = incoming.statusCode ?? 0;
        const empty = status === 204 || status === 205 || status === 304;
        resolve(new Response(empty ? null : Buffer.concat(chunks), { status, statusText: incoming.statusMessage ?? "", headers: answer }));
      });
    });
    outgoing.on("error", reject);
    outgoing.end(body);
  });
}

import "server-only";

/** Origin the caller used (`https://snagboard-six.vercel.app`), so links in exports work for them. */
export function appOrigin(req: Request): string {
  const url = new URL(req.url);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? url.host;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ?? url.protocol.replace(":", "");
  return `${proto}://${host}`;
}

/** A text export. Always fresh (`no-store`); CSV is offered as a download, the others open in the browser. */
export function textResponse(body: string, contentType: string, filename: string, disposition: "inline" | "attachment" = "inline"): Response {
  return new Response(body, {
    headers: {
      "content-type": `${contentType}; charset=utf-8`,
      "content-disposition": `${disposition}; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
}

/** An image response, cacheable for 5 minutes (SPEC §9). */
export function imageResponse(png: Buffer, extra?: Record<string, string>): Response {
  return new Response(new Uint8Array(png), {
    headers: { "content-type": "image/png", "cache-control": "public, max-age=300", ...extra },
  });
}

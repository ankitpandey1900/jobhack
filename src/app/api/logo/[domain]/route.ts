// Company icons are fetched here once and cached by the CDN, so people's browsers never talk to the icon service.
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  const { domain } = await params;
  if (!/^(?=.{3,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/i.test(domain))
    return new Response(null, { status: 404 });
  const upstream = await fetch(
    `https://www.google.com/s2/favicons?domain=${domain}&sz=64`,
    { signal: AbortSignal.timeout(8000) },
  ).catch(() => null);
  if (!upstream?.ok)
    return new Response(null, {
      status: 404,
      headers: { "cache-control": "public, max-age=3600, s-maxage=86400" },
    });
  return new Response(upstream.body, {
    headers: {
      "content-type": upstream.headers.get("content-type") ?? "image/png",
      "cache-control": "public, max-age=604800, s-maxage=2592000",
    },
  });
}

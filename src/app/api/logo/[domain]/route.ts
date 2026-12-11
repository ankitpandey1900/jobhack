// Company icons are fetched here once and cached by the CDN, so people's browsers never talk to the icon services.
// Google first, then DuckDuckGo, then the company's own favicon: each one is missing some companies (TCS, for example).
const maxBytes = 200_000;

async function firstIcon(domain: string) {
  const sources = [
    `https://www.google.com/s2/favicons?domain=${domain}&sz=64`,
    `https://icons.duckduckgo.com/ip3/${domain}.ico`,
    `https://${domain}/favicon.ico`,
  ];
  for (const url of sources) {
    const r = await fetch(url, {
      signal: AbortSignal.timeout(6000),
      headers: { "user-agent": "Mozilla/5.0 JobHack" },
    }).catch(() => null);
    const type = r?.headers.get("content-type") ?? "";
    if (!r?.ok || !type.startsWith("image/")) continue;
    const body = await r.arrayBuffer();
    if (body.byteLength > 0 && body.byteLength <= maxBytes)
      return { body, type };
  }
  return null;
}

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ domain: string }> },
) {
  const { domain } = await params;
  if (!/^(?=.{3,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/i.test(domain))
    return new Response(null, { status: 404 });
  const icon = await firstIcon(domain);
  if (!icon)
    return new Response(null, {
      status: 404,
      headers: { "cache-control": "public, max-age=3600, s-maxage=86400" },
    });
  return new Response(icon.body, {
    headers: {
      "content-type": icon.type,
      "cache-control": "public, max-age=604800, s-maxage=2592000",
    },
  });
}

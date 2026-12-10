import { timingSafeEqual } from "node:crypto";

export function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

// The client-sent mimetype is not trusted: check the file's own first bytes.
export function matchesFileType(buffer: Buffer, mimetype: string) {
  const isPdf = mimetype.includes("pdf");
  return isPdf
    ? buffer.subarray(0, 5).toString("latin1") === "%PDF-"
    : buffer[0] === 0x50 && buffer[1] === 0x4b; // DOCX is a zip: "PK"
}

// Admin-supplied URLs are fetched server-side, so keep them to public https hosts.
export function isPublicHttpsUrl(value: string) {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  if (
    host === "localhost" ||
    host.endsWith(".local") ||
    host.endsWith(".internal")
  )
    return false;
  if (/^\[/.test(host) || /^(127|10|0)\./.test(host)) return false;
  if (/^192\.168\./.test(host) || /^169\.254\./.test(host)) return false;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return false;
  return true;
}

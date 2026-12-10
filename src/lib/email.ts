export async function sendAuthEmail(to: string, subject: string, url: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.AUTH_EMAIL_FROM;
  if (!apiKey || !from) throw new Error("Email delivery is not configured");
  const escapeHtml = (value: string) =>
    value.replace(
      /[&<>"']/g,
      (character) =>
        ({
          "&": "&amp;",
          "<": "&lt;",
          ">": "&gt;",
          '"': "&quot;",
          "'": "&#39;",
        })[character]!,
    );
  let response: Response;
  try {
    response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      signal: AbortSignal.timeout(12_000),
      body: JSON.stringify({
        from,
        to: [to],
        subject,
        html: `<p>Use the secure link below. It is single-use and expires soon.</p><p><a href="${escapeHtml(url)}">${escapeHtml(subject)}</a></p>`,
      }),
    });
  } catch {
    throw new Error("Email provider could not be reached");
  }
  if (response.status === 401 || response.status === 403)
    throw new Error("Email provider rejected the configured sender or API key");
  if (response.status === 429)
    throw new Error("Email provider rate limit reached");
  if (!response.ok) throw new Error("Email delivery failed");
}

import { db } from "../context";

const day = 24 * 3600 * 1000;

// One Telegram message listing applications still at "Applied" a week after applying.
// Only the 7 to 30 day window is used, so turning this on never digs up old applications.
export async function sendFollowUpReminders(userId: string, now = new Date()) {
  if (!process.env.TELEGRAM_BOT_TOKEN) return 0;
  const pref = await db.notificationPreference.findUnique({
    where: { userId },
  });
  if (!pref?.enabled || !pref.telegramChatId) return 0;
  const apps = await db.application.findMany({
    where: {
      userId,
      status: "Applied",
      appliedAt: {
        lte: new Date(now.getTime() - 7 * day),
        gte: new Date(now.getTime() - 30 * day),
      },
    },
    include: { job: { include: { company: true } } },
    orderBy: { appliedAt: "asc" },
    take: 50,
  });
  const done = new Set(
    (
      await db.notificationLog.findMany({
        where: { dedupeKey: { in: apps.map((a) => `followup:${a.id}`) } },
        select: { dedupeKey: true },
      })
    ).map((row) => row.dedupeKey),
  );
  const due = apps.filter((a) => !done.has(`followup:${a.id}`));
  if (!due.length) return 0;
  const text = `No reply yet? You applied a week ago to:\n\n${due
    .slice(0, 10)
    .map((a) => `${a.job.title} — ${a.job.company.name}\n${a.job.url}`)
    .join(
      "\n\n",
    )}${due.length > 10 ? `\n\n+${due.length - 10} more` : ""}\n\nA short follow-up message to the recruiter often helps.`;
  const response = await fetch(
    `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        chat_id: pref.telegramChatId,
        text,
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(10000),
    },
  ).catch(() => null);
  // Logged only after a successful send, so a failed message is retried next hour.
  if (!response?.ok) return 0;
  await db.notificationLog.createMany({
    data: due.map((a) => ({
      userId,
      jobId: a.jobId,
      channel: "telegram",
      dedupeKey: `followup:${a.id}`,
    })),
    skipDuplicates: true,
  });
  return 1;
}

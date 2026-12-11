import {
  notificationDedupeKey,
  selectNewlyMatchedJobs,
} from "../../domain/notifications";
import { db } from "../context";

export const telegramCall = (method: string, body?: unknown) =>
  fetch(
    `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/${method}`,
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body ?? {}),
      signal: AbortSignal.timeout(10000),
    },
  );
export async function notifyUserOfNewJobs(
  userId: string,
  newlyInsertedJobIds: string[],
) {
  if (!process.env.TELEGRAM_BOT_TOKEN) return 0;
  const pref = await db.notificationPreference.findUnique({
    where: { userId },
  });
  if (!pref?.enabled || !pref.telegramChatId) return 0;
  const now = new Date();
  const digest =
    ["daily", "weekly"].includes(pref.frequency) && pref.dailyDigest;
  // Sync runs hourly, so digests go out once, in one UTC hour (default 03:00 = 08:30 IST),
  // and cover everything discovered in the period, not just this run's inserts.
  const digestHour = Number(process.env.DIGEST_UTC_HOUR ?? 3);
  if (digest && now.getUTCHours() !== digestHour) return 0;
  if (!digest && newlyInsertedJobIds.length === 0) return 0;
  const since = new Date(
    now.getTime() - (pref.frequency === "weekly" ? 7 : 1) * 24 * 3600 * 1000,
  );
  const matches = await db.jobMatch.findMany({
    where: {
      userId,
      score: { gte: pref.minimumScore },
      job: digest
        ? { isOpen: true, discoveredAt: { gte: since } }
        : { isOpen: true },
      ...(digest ? {} : { jobId: { in: [...new Set(newlyInsertedJobIds)] } }),
    },
    include: { job: { include: { company: true } } },
    orderBy: { score: "desc" },
    take: 200,
  });
  const qualifyingMatches = digest
    ? matches
    : selectNewlyMatchedJobs(matches, newlyInsertedJobIds, pref.minimumScore);
  const period = (pref.frequency === "weekly" ? "weekly" : "daily") as
    "daily" | "weekly";
  const candidates = digest
    ? qualifyingMatches.length
      ? [
          {
            key: notificationDedupeKey(
              userId,
              qualifyingMatches[0].jobId,
              period,
              now,
            ),
            job: qualifyingMatches[0].job,
            text: `JobHack ${period} digest (${qualifyingMatches.length} new matching jobs)\n${qualifyingMatches
              .slice(0, 30)
              .map(
                (match) =>
                  `${match.score}% · ${match.job.title} — ${match.job.company.name}\n${match.job.locations.join(", ") || "Location not specified"}\n${match.job.url}`,
              )
              .join("\n\n")}`,
          },
        ]
      : []
    : qualifyingMatches.map((match) => ({
        key: notificationDedupeKey(userId, match.jobId, "instant", now),
        job: match.job,
        text: `${match.score}% match · ${match.job.title} — ${match.job.company.name}\n${match.job.locations.join(", ") || "Location not specified"}\n${match.job.url}`,
      }));
  let sent = 0;
  for (const item of candidates) {
    try {
      await db.notificationLog.create({
        data: {
          userId,
          jobId: item.job.id,
          channel: "telegram",
          dedupeKey: item.key,
        },
      });
    } catch (error) {
      if ((error as { code?: string }).code === "P2002") continue;
      throw error;
    }
    // A network error must also release the dedupe row, or the job is never retried.
    const response = await fetch(
      `https://api.telegram.org/bot${process.env.TELEGRAM_BOT_TOKEN}/sendMessage`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: pref.telegramChatId,
          text: item.text,
          disable_web_page_preview: true,
        }),
        signal: AbortSignal.timeout(10000),
      },
    ).catch(() => null);
    if (!response?.ok) {
      await db.notificationLog.delete({ where: { dedupeKey: item.key } });
      continue;
    }
    sent++;
  }
  return sent;
}

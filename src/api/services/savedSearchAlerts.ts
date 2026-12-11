import { db } from "../context";
import { buildJobWhere, savedFilters } from "./jobSearch";

// Sends one Telegram message per saved search that has jobs found in this sync.
// Only jobs inserted by this run are considered, so saving a search never floods the chat with old jobs.
export async function alertSavedSearches(userId: string, newJobIds: string[]) {
  if (!process.env.TELEGRAM_BOT_TOKEN || !newJobIds.length) return 0;
  const pref = await db.notificationPreference.findUnique({
    where: { userId },
  });
  if (!pref?.enabled || !pref.telegramChatId) return 0;
  const searches = await db.savedSearch.findMany({ where: { userId } });
  let sent = 0;
  for (const search of searches) {
    const filters = savedFilters.safeParse(search.filters);
    if (!filters.success) continue;
    const jobs = await db.job.findMany({
      where: {
        AND: [await buildJobWhere(filters.data), { id: { in: newJobIds } }],
      },
      include: { company: true },
      orderBy: { postedAt: { sort: "desc", nulls: "last" } },
      take: 200,
    });
    const keys = jobs.map((job) => `search:${search.id}:${job.id}`);
    const done = new Set(
      (
        await db.notificationLog.findMany({
          where: { dedupeKey: { in: keys } },
          select: { dedupeKey: true },
        })
      ).map((row) => row.dedupeKey),
    );
    const fresh = jobs.filter(
      (job) => !done.has(`search:${search.id}:${job.id}`),
    );
    if (!fresh.length) continue;
    const text = `New jobs for "${search.name}" (${fresh.length})\n\n${fresh
      .slice(0, 10)
      .map(
        (job) =>
          `${job.title} — ${job.company.name}\n${job.locations.join(", ") || "Location not specified"}\n${job.url}`,
      )
      .join(
        "\n\n",
      )}${fresh.length > 10 ? `\n\n+${fresh.length - 10} more on JobHack` : ""}`;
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
    // Logged only after a successful send, so a failed message is retried by the next sync.
    if (!response?.ok) continue;
    await db.notificationLog.createMany({
      data: fresh.map((job) => ({
        userId,
        jobId: job.id,
        channel: "telegram",
        dedupeKey: `search:${search.id}:${job.id}`,
      })),
      skipDuplicates: true,
    });
    sent++;
  }
  return sent;
}

const minute = 60_000;

// True when the hourly sync is due: nothing ran for an hour, or a run died mid-way (still "running" after 15 minutes).
export function syncDue(
  latest: { status: string; startedAt: Date } | null,
  now = Date.now(),
) {
  if (!latest) return true;
  const age = now - latest.startedAt.getTime();
  return latest.status === "running" ? age > 15 * minute : age > 60 * minute;
}

// GitHub's cron skipped many hours in a row, so the API starts its own sync too.
// The scheduler endpoint already refuses a second run at the same time, so both can stay on.
export function startSelfSchedule(
  latestRun: () => Promise<{ status: string; startedAt: Date } | null>,
  port: number,
) {
  const token = process.env.JOB_HUNTER_API_TOKEN;
  if (!token) return;
  const tick = async () => {
    try {
      const latest = await latestRun();
      if (!syncDue(latest)) return;
      await fetch(`http://127.0.0.1:${port}/api/scheduler/run`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${token}`,
          "content-type": "application/json",
        },
        body: "{}",
      });
    } catch {
      // The next tick tries again.
    }
  };
  setInterval(() => void tick(), 5 * minute).unref();
}

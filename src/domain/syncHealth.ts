type Co = {
  name: string;
  active: boolean;
  lastSyncedAt?: string | null;
  lastSyncError?: string | null;
};

const hour = 3600_000;

// The sync should touch every live company about once an hour. Over 2 hours since the newest sync means it stopped.
export function syncHealth(companies: Co[], now = Date.now()) {
  const live = companies.filter((c) => c.active);
  const times = live
    .map((c) => (c.lastSyncedAt ? Date.parse(c.lastSyncedAt) : 0))
    .filter(Boolean);
  const newest = times.length ? Math.max(...times) : null;
  return {
    newest,
    minutesAgo: newest
      ? Math.max(0, Math.round((now - newest) / 60_000))
      : null,
    stalled: !newest || now - newest > 2 * hour,
    behind: live
      .filter(
        (c) => !c.lastSyncedAt || now - Date.parse(c.lastSyncedAt) > 3 * hour,
      )
      .map((c) => c.name),
    failing: live
      .filter((c) => c.lastSyncError)
      .map((c) => ({ name: c.name, error: c.lastSyncError as string })),
  };
}

export const ago = (minutes: number) =>
  minutes < 60
    ? `${minutes} min ago`
    : minutes < 2880
      ? `${Math.round(minutes / 60)} hours ago`
      : `${Math.round(minutes / 1440)} days ago`;

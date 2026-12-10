export function notificationDedupeKey(
  userId: string,
  jobId: string,
  frequency: "instant" | "daily" | "weekly",
  at = new Date(),
) {
  if (frequency === "daily")
    return `digest:${userId}:${at.toISOString().slice(0, 10)}`;
  if (frequency === "weekly") {
    const date = new Date(
      Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()),
    );
    date.setUTCDate(date.getUTCDate() - date.getUTCDay());
    return `digest:${userId}:${date.toISOString().slice(0, 10)}`;
  }
  return `job:${userId}:${jobId}`;
}

export function selectNewlyMatchedJobs<
  T extends { jobId: string; score: number },
>(matches: T[], insertedJobIds: string[], minimumScore: number) {
  const inserted = new Set(insertedJobIds);
  const included = new Set<string>();
  return matches.filter((match) => {
    if (
      match.score < minimumScore ||
      !inserted.has(match.jobId) ||
      included.has(match.jobId)
    )
      return false;
    included.add(match.jobId);
    return true;
  });
}

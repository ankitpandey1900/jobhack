// "New" means found since the person's previous visit; a visit ends after 30 quiet minutes.
// Returns the time to compare against, or null on the very first visit.
export function visitCutoff(
  userId: string,
  now = Date.now(),
  store: Pick<Storage, "getItem" | "setItem"> = localStorage,
): number | null {
  const activeKey = `jobhack.lastActive.${userId}`;
  const seenKey = `jobhack.seenUpTo.${userId}`;
  const last = Number(store.getItem(activeKey)) || 0;
  if (last && now - last > 30 * 60 * 1000) store.setItem(seenKey, String(last));
  store.setItem(activeKey, String(now));
  return Number(store.getItem(seenKey)) || null;
}

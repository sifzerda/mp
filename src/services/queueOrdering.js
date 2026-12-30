// Keep history and current item fixed while restoring canonical order.
export function orderUpcoming(queue, activeIndex, original) {
  const upcoming = queue.slice(activeIndex + 1);
  const rank = new Map(original.map((track, index) => [String(track.id), index]));
  return [...upcoming].sort((a, b) => (rank.get(String(a.id)) ?? Infinity) - (rank.get(String(b.id)) ?? Infinity));
}

export function reconcileOriginalQueue(original, actual) {
  const current = new Map(actual.map(track => [String(track.id), track]));
  const result = [];
  for (const item of original) {
    const id = String(item.id);
    if (current.has(id)) { result.push(current.get(id)); current.delete(id); }
  }
  return [...result, ...current.values()];
}

export async function reorderUpcoming(player, activeIndex, desired) {
  const queue = await player.getQueue();
  const activeId = queue[activeIndex]?.id;
  if (activeId == null || queue.length - activeIndex - 1 !== desired.length) throw new Error("Queue changed during shuffle");
  for (let offset = 0; offset < desired.length; offset++) {
    const target = activeIndex + offset + 1;
    const source = queue.findIndex((track, index) => index >= target && String(track.id) === String(desired[offset].id));
    if (source < 0) throw new Error("Queue changed during shuffle");
    if (source === target) continue;
    // Abort if an independently advancing native queue changed the active track.
    if ((await player.getActiveTrackIndex()) !== activeIndex || (await player.getActiveTrack())?.id !== activeId) throw new Error("Track changed during shuffle; try again");
    await player.move(source, target);
    queue.splice(target, 0, queue.splice(source, 1)[0]);
  }
}

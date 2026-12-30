// Reuse one in-flight read per active track among mounted progress views.
export function createProgressReader(read) {
  const pending = new Map();
  return function getProgress(trackId) {
    if (pending.has(trackId)) return pending.get(trackId);
    const request = Promise.resolve().then(read).finally(() => {
      if (pending.get(trackId) === request) pending.delete(trackId);
    });
    pending.set(trackId, request);
    return request;
  };
}

// The manifest is committed last: an interrupted write never exposes half a snapshot.
export function createSnapshotStorage(AsyncStorage, KEY = "music-library-snapshot-v1") {
const LIMIT = 200;
const chunkKey = (generation, index) => `${KEY}:${generation}:${index}`;

async function loadLibrarySnapshot() {
  try {
    const manifest = JSON.parse(await AsyncStorage.getItem(KEY));
    if (!manifest || typeof manifest.generation !== "string" || !Number.isInteger(manifest.count) || manifest.count < 0 || manifest.count > 1000) return null;
    const keys = Array.from({ length: manifest.count }, (_, i) => chunkKey(manifest.generation, i));
    const songs = [];
    for (let i = 0; i < keys.length; i += 20) {
      const rows = await AsyncStorage.multiGet(keys.slice(i, i + 20));
      for (const [, value] of rows) {
        const page = JSON.parse(value);
        if (!Array.isArray(page) || page.some(song => !song || song.id == null || typeof song.uri !== "string" || typeof song.title !== "string")) return null;
        songs.push(...page);
      }
    }
    return songs;
  } catch {
    return null;
  }
}

async function persistSnapshot(songs) {
  const generation = `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const count = Math.ceil(songs.length / LIMIT);
  if (count > 1000) return false;
  const written = [];
  try {
    for (let i = 0; i < count; i++) {
      const key = chunkKey(generation, i);
      written.push(key);
      await AsyncStorage.setItem(key, JSON.stringify(songs.slice(i * LIMIT, (i + 1) * LIMIT)));
    }
    await AsyncStorage.setItem(KEY, JSON.stringify({ generation, count }));
  } catch (error) {
    if (written.length) await AsyncStorage.multiRemove(written).catch(() => {});
    console.warn("Library snapshot could not be saved");
    return false;
  }
  // Remove both old snapshots and orphan chunks from interrupted writes.
  try {
    const stale = (await AsyncStorage.getAllKeys()).filter(key => key.startsWith(KEY + ":") && !key.startsWith(KEY + ":" + generation + ":"));
    if (stale.length) await AsyncStorage.multiRemove(stale);
  } catch { /* cache cleanup is best effort */ }
  return true;
}

  let saveTail = Promise.resolve();
  function saveLibrarySnapshot(songs) {
    const request = saveTail.then(() => persistSnapshot(songs));
    saveTail = request.catch(() => {});
    return request;
  }
  return { loadLibrarySnapshot, saveLibrarySnapshot };
}

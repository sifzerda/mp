import test from "node:test";
import assert from "node:assert/strict";
import { orderUpcoming, reconcileOriginalQueue, reorderUpcoming } from "../src/services/queueOrdering.js";
import { createProgressReader } from "../src/services/playbackProgressReader.js";
import { createLibraryIndex, getLibraryIndex, filterSongs, isValidReorder, normalizeSongIds } from "../src/utils/musicUtils.js";

const tracks = (...ids) => ids.map(id => ({ id }));
const ids = items => items.map(item => item.id);
test("unshuffle retains history/current and canonical upcoming order", () => {
  assert.deepEqual(ids(orderUpcoming(tracks("B", "D", "C", "A"), 1, tracks("A", "B", "C", "D"))), ["A", "C"]);
});
test("manual additions and removals preserve unshuffled relative order", () => {
  assert.deepEqual(ids(reconcileOriginalQueue(tracks("A", "B", "C"), tracks("C", "D", "A"))), ["A", "C", "D"]);
});
test("native shuffle calls move only, never changes active track", async () => {
  const queue = tracks("A", "B", "C", "D");
  const player = {
    getQueue: async () => [...queue],
    getActiveTrackIndex: async () => 1,
    getActiveTrack: async () => queue[1],
    async move(from, to) { assert.ok(from > 1 && to > 1); queue.splice(to, 0, queue.splice(from, 1)[0]); },
  };
  await reorderUpcoming(player, 1, tracks("D", "C"));
  assert.deepEqual(ids(queue), ["A", "B", "D", "C"]);
});
test("shuffle aborts safely if native player auto-advances", async () => {
  const queue = tracks("A", "B", "C");
  const player = { getQueue: async () => queue, getActiveTrackIndex: async () => 1, getActiveTrack: async () => queue[1], move: async () => assert.fail("unsafe move") };
  await assert.rejects(reorderUpcoming(player, 0, tracks("C", "B")), /Track changed/);
});
test("shared progress requests are deduplicated per active track and recover after rejection", async () => {
  let count = 0;
  const read = createProgressReader(async () => { count++; if (count === 1) throw Error("retry"); return count; });
  const first = read("X");
  assert.equal(first, read("X"));
  await assert.rejects(first);
  assert.equal(await read("X"), 2);
  assert.equal(await read("Z"), 3);
});
test("library indexes are consistent, sorted and cached by song-array identity", () => {
  const songs = [
    { id: 1, uri: "file://a", title: "Track 12", artist: "A", album: "Z", trackNumber: 12 },
    { id: 2, uri: "file://b", title: "Track 2", artist: "A", album: "Z", trackNumber: 2 },
  ];
  const index = createLibraryIndex(songs);
  assert.equal(index.songsById.get("1"), songs[0]);
  assert.equal(index.songsByUri.get("file://b"), songs[1]);
  assert.deepEqual(index.albums[0].songs, [songs[1], songs[0]]);
  assert.equal(getLibraryIndex(songs), getLibraryIndex(songs));
  assert.deepEqual(filterSongs(songs, "track 2"), [songs[1]]);
});
test("playlist reordering validates exact unique membership", () => {
  assert.deepEqual(normalizeSongIds([1, "1", null, 2]), ["1", "2"]);
  assert.equal(isValidReorder(["1", "2"], ["2", "1"]), true);
  assert.equal(isValidReorder(["1", "2"], ["1", "1"]), false);
  assert.equal(isValidReorder(["1", "2"], ["1", "3"]), false);
});

import { createSnapshotStorage } from "../src/services/snapshotStorage.js";
function memoryStorage() {
  const values = new Map();
  return {
    values,
    async getItem(key) { return values.get(key) ?? null; },
    async setItem(key, value) { values.set(key, value); },
    async multiGet(keys) { return keys.map(key => [key, values.get(key) ?? null]); },
    async multiRemove(keys) { keys.forEach(key => values.delete(key)); },
    async getAllKeys() { return [...values.keys()]; },
  };
}
const song = id => ({ id, uri: "file://" + id, title: "Song " + id });
test("snapshot commits complete pages and cleans obsolete chunks", async () => {
  const storage = memoryStorage();
  const snapshot = createSnapshotStorage(storage, "test");
  const songs = Array.from({ length: 401 }, (_, index) => song(index));
  assert.equal(await snapshot.saveLibrarySnapshot(songs), true);
  assert.deepEqual(await snapshot.loadLibrarySnapshot(), songs);
  await snapshot.saveLibrarySnapshot([song(999)]);
  assert.deepEqual(await snapshot.loadLibrarySnapshot(), [song(999)]);
  assert.equal(storage.values.size, 2);
});
test("snapshot failed manifest write preserves old cache", async () => {
  const storage = memoryStorage();
  const snapshot = createSnapshotStorage(storage, "test");
  await snapshot.saveLibrarySnapshot([song(1)]);
  const setItem = storage.setItem;
  storage.setItem = async (key, value) => { if (key === "test") throw Error("disk full"); return setItem(key, value); };
  assert.equal(await snapshot.saveLibrarySnapshot([song(2)]), false);
  assert.deepEqual(await snapshot.loadLibrarySnapshot(), [song(1)]);
});
test("concurrent snapshot writes preserve newest complete snapshot", async () => {
  const storage = memoryStorage();
  const snapshot = createSnapshotStorage(storage, "test");
  await Promise.all([snapshot.saveLibrarySnapshot([song(1)]), snapshot.saveLibrarySnapshot([song(2)])]);
  assert.deepEqual(await snapshot.loadLibrarySnapshot(), [song(2)]);
});

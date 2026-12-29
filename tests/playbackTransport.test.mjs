import test from "node:test";
import assert from "node:assert/strict";
import { serializePlayback, waitForPlaybackOperations, skipNext, skipPrevious } from "../src/services/playbackTransport.js";

function mockPlayer({ index = 1, position = 10, playing = true, queue = ["X", "Z", "Y"] } = {}) {
  const calls = [];
  const player = {
    index, position, playing, queue, calls,
    async getActiveTrackIndex() { return this.index; },
    async getProgress() { return { position: this.position }; },
    async getPlayWhenReady() { return this.playing; },
    async getTrack(i) { return this.queue[i]; },
    async pause() { calls.push(["pause"]); this.playing = false; },
    async play() { calls.push(["play"]); this.playing = true; },
    async seekTo(p) { calls.push(["seek", p]); this.position = p; },
    async skip(i, p) { calls.push(["skip", i, p]); this.index = i; this.position = p; },
  };
  return player;
}

test("after X naturally finishes, first Previous restarts Z, second selects X at zero and resumes", async () => {
  const player = mockPlayer();
  await serializePlayback(() => skipPrevious(player));
  assert.equal(player.queue[player.index], "Z");
  assert.equal(player.position, 0);
  assert.equal(player.playing, true);
  await serializePlayback(() => skipPrevious(player));
  assert.equal(player.queue[player.index], "X");
  assert.equal(player.position, 0);
  assert.equal(player.playing, true);
  assert.deepEqual(player.calls, [["pause"], ["seek", 0], ["play"], ["pause"], ["skip", 0, 0], ["play"]]);
  assert.deepEqual(player.queue, ["X", "Z", "Y"]);
});

test("Previous within three seconds jumps straight to the preceding track", async () => {
  const player = mockPlayer({ position: 2 });
  await skipPrevious(player);
  assert.deepEqual(player.calls, [["pause"], ["skip", 0, 0], ["play"]]);
});

test("paused playback stays paused across previous and restart", async () => {
  const player = mockPlayer({ position: 0, playing: false });
  await skipPrevious(player);
  await skipPrevious(player);
  assert.equal(player.playing, false);
  assert.deepEqual(player.calls, [["skip", 0, 0], ["seek", 0]]);
});

test("first item restarts without wrapping; empty queue does nothing", async () => {
  const first = mockPlayer({ index: 0, position: 1 });
  await skipPrevious(first);
  assert.deepEqual(first.calls, [["pause"], ["seek", 0], ["play"]]);
  const empty = mockPlayer({ index: undefined, queue: [] });
  empty.index = undefined;
  await skipPrevious(empty);
  assert.deepEqual(empty.calls, []);
});

test("auto-advance before pause resolves uses newly active track", async () => {
  const player = mockPlayer({ index: 0, position: 299 });
  player.pause = async function () {
    this.calls.push(["pause"]);
    this.playing = false;
    this.index = 1;
    this.position = 0;
  };
  await skipPrevious(player);
  assert.deepEqual(player.calls, [["pause"], ["skip", 0, 0], ["play"]]);
});

test("two rapid commands serialize including pause and resume", async () => {
  const player = mockPlayer();
  await Promise.all([
    serializePlayback(() => skipPrevious(player)),
    serializePlayback(() => skipPrevious(player)),
  ]);
  assert.equal(player.index, 0);
  assert.deepEqual(player.calls, [["pause"], ["seek", 0], ["play"], ["pause"], ["skip", 0, 0], ["play"]]);
});

test("a failed skip restores intent and does not poison following commands", async () => {
  const player = mockPlayer({ position: 0 });
  player.skip = async () => { throw new Error("native seek failed"); };
  await assert.rejects(serializePlayback(() => skipPrevious(player)), /native seek failed/);
  assert.equal(player.playing, true);
  await serializePlayback(() => player.pause());
  await waitForPlaybackOperations();
  assert.equal(player.playing, false);
});

test("Next selects the exact next index and never wraps at the end", async () => {
  const player = mockPlayer({ index: 1 });
  await skipNext(player);
  await skipNext(player);
  assert.deepEqual(player.calls, [["skip", 2, 0]]);
  assert.equal(player.playing, true);
});

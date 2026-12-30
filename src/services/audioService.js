// src/services/audioService.js

import TrackPlayer, { RepeatMode, Capability, AppKilledPlaybackBehavior } from "react-native-track-player";
import useSettingsStore from "../store/useSettingsStore";
import { NativeModules, Platform } from "react-native";
import usePlaybackStore from "../store/usePlaybackStore";
import { savePlaybackSession, restorePlaybackSession } from "./playbackSession";
import { orderUpcoming, reconcileOriginalQueue, reorderUpcoming } from "./queueOrdering";
import { serializePlayback, waitForPlaybackOperations, skipNext, skipPrevious } from "./playbackTransport";

const REPEAT_MODES = Object.freeze(["off", "all", "one"]);
const NATIVE_REPEAT_MODES = Object.freeze({ off: RepeatMode.Off, all: RepeatMode.Queue, one: RepeatMode.Track });

let queueId = 0;
let setupPromise = null;
let nativeReady = false;

/* -------------------- HELPERS -------------------- */

function getStore() {
  return usePlaybackStore.getState();
}

function getSongId(song) {
  return String(song.id ?? song.uri ?? song.url ?? song.localUri);
}

export function normalizeSong(song) {
  const url = song.uri ?? song.url ?? song.localUri;

  if (!url) {
    throw new Error("Song has no playable file URI");
  }

  const id = getSongId(song);

  return {
    id,
    songId: song.songId ?? id,
    url,

    title: song.title || song.filename || "Unknown Title",
    artist: song.artist || "Unknown Artist",
    album: song.album || "Unknown Album",
    albumArtist: song.albumArtist || song.artist || "",

    year: song.year ?? null,
    trackNumber: song.trackNumber ?? null,
    discNumber: song.discNumber ?? null,

    genre: song.genre || "",
    composer: song.composer || "",

    bitrate: song.bitrate ?? null,
    mimeType: song.mimeType || "",

    duration: Number(song.duration) || 0,

    filename: song.filename || "",
    modificationTime: song.modificationTime ?? null,

    folderId: song.folderId ?? "unknown",
    folderName: song.folderName || "",
    folderPath: song.folderPath || "",
    folderVolume: song.folderVolume || "",

    ...(song.artwork ? { artwork: song.artwork } : {}),
  };
}

function createQueuedTrack(song) {
  const track = normalizeSong(song);

  return {
    ...track,
    id: `${track.id}:queued:${Date.now()}:${++queueId}`,
  };
}

function shuffleTracks(tracks) {
  const result = [...tracks];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));

    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

function getNextRepeatMode(current) {
  const index = REPEAT_MODES.indexOf(current);

  return REPEAT_MODES[(index + 1) % REPEAT_MODES.length];
}

function isValidQueueIndex(index) {
  return Number.isInteger(index) && index >= 0;
}

function isUpcomingTrack(index, activeIndex) {
  return (
    isValidQueueIndex(index) && activeIndex != null && index > activeIndex
  );
}

/* -------------------- SERIALIZATION -------------------- */

function runOperation(operation) {
  return serializePlayback(async () => {
    await initializePlayer();
    const result = await operation();
    await savePlaybackSession(true);
    return result;
  });
}

function notifyQueueChanged() {
  getStore().notifyQueueChanged();
}

/* -------------------- INITIALIZATION -------------------- */

export function initializePlayer() {
  if (!setupPromise) {
    setupPromise = initialize().catch((error) => {
      setupPromise = null;
      throw error;
    });
  }

  return setupPromise;
}

async function initialize() {
  if (!useSettingsStore.persist.hasHydrated()) {
    await useSettingsStore.persist.rehydrate();
  }

  if (!nativeReady) {
    try {
      await TrackPlayer.setupPlayer({ autoHandleInterruptions: true, pauseOnDisconnect: useSettingsStore.getState().pauseOnDisconnect });
    } catch (error) {
      if (error?.code !== "player_already_initialized") throw error;
    }
    nativeReady = true;
  }

  if (Platform.OS === "android" && typeof NativeModules.TrackPlayerModule?.setPauseOnDisconnect === "function") {
    await NativeModules.TrackPlayerModule.setPauseOnDisconnect(
      useSettingsStore.getState().pauseOnDisconnect
    );
  }

  await TrackPlayer.updateOptions({
    capabilities: [
      Capability.Play,
      Capability.Pause,
      Capability.SkipToNext,
      Capability.SkipToPrevious,
      Capability.SeekTo,
    ],

    compactCapabilities: [
      Capability.SkipToPrevious,
      Capability.Play,
      Capability.Pause,
      Capability.SkipToNext,
    ],

    progressUpdateEventInterval: 1,

    android: {
      appKilledPlaybackBehavior:
        AppKilledPlaybackBehavior.ContinuePlayback,
    },
  });

  const { speed, repeat } = getStore();

  await TrackPlayer.setRate(speed);
  await TrackPlayer.setRepeatMode(NATIVE_REPEAT_MODES[repeat]);
}

/* -------------------- QUEUE SYNCHRONIZATION -------------------- */

async function syncEditedQueue() {
  try {
    const queue = await TrackPlayer.getQueue();

    const store = getStore();
    store.setOriginalQueue(store.shuffle ? reconcileOriginalQueue(store.originalQueue, queue) : queue);
  } finally {
    notifyQueueChanged();
  }
}

/* -------------------- PLAY SONG -------------------- */

export function playSong(song, songs = [song]) {
  return runOperation(async () => {
    const tracks = songs.map(normalizeSong);
    const selectedId = getSongId(song);
    const selectedIndex = tracks.findIndex((track) => track.id === selectedId);

    if (selectedIndex < 0) {
      throw new Error("Selected song not found in queue");
    }

    const { shuffle } = getStore();

    if (shuffle) {
      const selected = tracks[selectedIndex];
      const remaining = tracks.filter((_, index) => index !== selectedIndex);

      await TrackPlayer.setQueue([
        selected,
        ...shuffleTracks(remaining),
      ]);
    } else {
      await TrackPlayer.setQueue(tracks);

      if (selectedIndex !== 0) {
        await TrackPlayer.skip(selectedIndex, 0);
      }
    }

    getStore().setOriginalQueue(tracks);
    notifyQueueChanged();

    await TrackPlayer.play();
  });
}

/* -------------------- PLAYBACK CONTROLS -------------------- */

export function togglePlayback() {
  return runOperation(async () => {
    const playing = await TrackPlayer.getPlayWhenReady();

    if (playing) {
      await TrackPlayer.pause();
    } else {
      await TrackPlayer.play();
    }
  });
}

export function nextTrack() {
  return runOperation(() => skipNext(TrackPlayer));
}

export function previousTrack() {
  return runOperation(() => skipPrevious(TrackPlayer));
}

export function seekTo(position, expectedTrackId) {
  return runOperation(async () => {
    const value = Number(position);

    if (!Number.isFinite(value) || value < 0) {
      throw new Error("Invalid playback position");
    }

    if (expectedTrackId != null) {
      const track = await TrackPlayer.getActiveTrack();

      if (String(track?.id) !== String(expectedTrackId)) {
        return;
      }
    }

    await TrackPlayer.seekTo(value);
  });
}

/* -------------------- SHUFFLE -------------------- */

export function toggleShuffle() {
  return runOperation(async () => {
    const store = getStore();
    const enabled = !store.shuffle;

    const [queue, index] = await Promise.all([TrackPlayer.getQueue(), TrackPlayer.getActiveTrackIndex()]);

    if (queue.length > 1 && index != null) {
      if (enabled) store.setOriginalQueue(queue);
      const upcoming = enabled ? shuffleTracks(queue.slice(index + 1)) : orderUpcoming(queue, index, store.originalQueue);
      try {
        await reorderUpcoming(TrackPlayer, index, upcoming);
      } finally {
        notifyQueueChanged();
      }
    }

    store.setShuffle(enabled);
  });
}

/* -------------------- REPEAT -------------------- */

export function cycleRepeat() {
  return runOperation(async () => {
    const next = getNextRepeatMode(getStore().repeat);
    await TrackPlayer.setRepeatMode(NATIVE_REPEAT_MODES[next]);

    getStore().setRepeat(next);
  });
}

/* -------------------- READ QUEUE -------------------- */

export async function getPlaybackQueue() {
  await initializePlayer();
  await waitForPlaybackOperations();

  const [tracks, activeIndex] = await Promise.all([
    TrackPlayer.getQueue(),
    TrackPlayer.getActiveTrackIndex(),
  ]);

  return {
    tracks,
    activeIndex: activeIndex ?? -1,
  };
}

/* -------------------- ADD TO QUEUE -------------------- */

export function addSongToQueue(song) {
  return runOperation(async () => {
    const track = createQueuedTrack(song);

    await TrackPlayer.add(track);
    await syncEditedQueue();
  });
}

/* -------------------- PLAY NEXT -------------------- */

export function playSongNext(song) {
  return runOperation(async () => {
    const track = createQueuedTrack(song);
    const activeIndex = await TrackPlayer.getActiveTrackIndex();

    if (activeIndex == null) {
      await TrackPlayer.add(track);
    } else {
      await TrackPlayer.add(track, activeIndex + 1);
    }

    if (getStore().shuffle) {
      const current = await TrackPlayer.getTrack(activeIndex ?? 0);
      const original = [...getStore().originalQueue];
      const at = original.findIndex(item => item.id === current?.id);
      original.splice(at < 0 ? original.length : at + 1, 0, track);
      getStore().setOriginalQueue(original);
    }
    await syncEditedQueue();
  });
}

/* -------------------- REMOVE FROM QUEUE -------------------- */

export function removeQueuedTrack(index, expectedTrackId) {
  return runOperation(async () => {
    const activeIndex = await TrackPlayer.getActiveTrackIndex();

    if (!isUpcomingTrack(index, activeIndex)) {
      throw new Error("Only upcoming songs can be removed");
    }

    const track = await TrackPlayer.getTrack(index);

    if (!track) {
      throw new Error("Invalid queue position");
    }

    if (expectedTrackId != null && String(track.id) !== String(expectedTrackId)) {
      throw new Error("The playback queue has changed");
    }

    await TrackPlayer.remove(index);
    await syncEditedQueue();
  });
}

/* -------------------- REMOVE ALL SONG REFERENCES -------------------- */

export function removeSongFromPlaybackQueue(song) {
  return runOperation(async () => {
    if (!song) return;

    const songId = String(song.songId ?? song.id);
    const songUri = song.uri ?? song.url ?? song.localUri;

    function matchesSong(track) {
      return (
        String(track.songId ?? track.id) === songId ||
        Boolean(songUri && track.url === songUri)
      );
    }

    const [queue, activeIndex] = await Promise.all([
      TrackPlayer.getQueue(),
      TrackPlayer.getActiveTrackIndex(),
    ]);

    const remaining = queue.filter(
      (track) => !matchesSong(track)
    );

    const originalQueue = getStore().originalQueue.filter(
      (track) => !matchesSong(track)
    );

    if (remaining.length === queue.length) {
      getStore().setOriginalQueue(originalQueue);
      return;
    }

    try {
      if (remaining.length === 0) {
        await TrackPlayer.reset();
        return;
      }

      const current = queue[activeIndex];

      if (current && !matchesSong(current)) {
        const indexes = queue.reduce((result, track, index) => {
          if (matchesSong(track)) {
            result.push(index);
          }

          return result;
        }, []);

        await TrackPlayer.remove(indexes);
      } else {
        const wasPlaying = await TrackPlayer.getPlayWhenReady();

        const nextTrack =
          queue
            .slice((activeIndex ?? -1) + 1)
            .find((track) => !matchesSong(track)) ||
          remaining[0];

        const nextIndex = remaining.findIndex(
          (track) => track.id === nextTrack.id
        );

        await TrackPlayer.setQueue(remaining);
        await TrackPlayer.skip(nextIndex, 0);

        if (wasPlaying) {
          await TrackPlayer.play();
        } else {
          await TrackPlayer.pause();
        }
      }
    } finally {
      const actualQueue = await TrackPlayer.getQueue();
      const remainingIds = new Set(
        actualQueue.map((track) => track.id)
      );

      getStore().setOriginalQueue(
        getStore().originalQueue.filter(
          (track) => remainingIds.has(track.id)
        )
      );

      notifyQueueChanged();
    }
  });
}

/* -------------------- REORDER QUEUE -------------------- */

export function moveQueuedTrack(fromIndex, toIndex, expectedTrackId, expectedDestinationId) {
  return runOperation(async () => {
    if (fromIndex === toIndex) return;

    const activeIndex = await TrackPlayer.getActiveTrackIndex();

    if (!isUpcomingTrack(fromIndex, activeIndex) || !isUpcomingTrack(toIndex, activeIndex)) {
      throw new Error("Only upcoming songs can be reordered");
    }

    const [source, destination] = await Promise.all([TrackPlayer.getTrack(fromIndex), TrackPlayer.getTrack(toIndex)]);

    if (!source || !destination) {
      throw new Error("Invalid queue position");
    }

    if (expectedTrackId != null && String(source.id) !== String(expectedTrackId)) {
      throw new Error("The playback queue has changed");
    }

    if (expectedDestinationId != null && String(destination.id) !== String(expectedDestinationId)) {
      throw new Error("The playback queue has changed");
    }

    await TrackPlayer.move(fromIndex, toIndex);
    await syncEditedQueue();
  });
}

/* -------------------- PLAY QUEUED TRACK -------------------- */

export function playQueuedTrack(index, expectedTrackId) {
  return runOperation(async () => {
    if (!isValidQueueIndex(index)) {
      throw new Error("Invalid queue position");
    }

    const track = await TrackPlayer.getTrack(index);

    if (!track) {
      throw new Error("Invalid queue position");
    }

    if (expectedTrackId != null && String(track.id) !== String(expectedTrackId)) {
      throw new Error("The playback queue has changed");
    }

    await TrackPlayer.skip(index, 0);
    await TrackPlayer.play();
  });
}

/* -------------------- PLAYBACK SPEED -------------------- */

export function setPlaybackSpeed(speed) {
  return runOperation(async () => {
    const rate = Number(speed);
    if (!Number.isFinite(rate) || rate < 0.5 || rate > 2) {
      throw new Error("Invalid playback speed");
    }

    if (rate === getStore().speed) return;
    await TrackPlayer.setRate(rate);
    getStore().setSpeed(rate);
  });
}
// Called after a successful permitted library scan; serialized against user commands.
export function restoreSavedPlayback(songsById) {
  return serializePlayback(async () => {
    await initializePlayer();
    await restorePlaybackSession(songsById, normalizeSong, NATIVE_REPEAT_MODES);
  });
}

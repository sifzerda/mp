import TrackPlayer from "react-native-track-player";
import AsyncStorage from "@react-native-async-storage/async-storage";
import useSettingsStore from "../store/useSettingsStore";
import usePlaybackStore from "../store/usePlaybackStore";
import { readJSON, writeJSON } from "./storageService";

const KEY = "music-player-session-v1";
let ready = false;
let lastSaved = 0;

export async function savePlaybackSession(force = false) {
  if (!ready || !useSettingsStore.getState().restorePlayback) return;
  const now = Date.now();
  if (!force && now - lastSaved < 15000) return;
  lastSaved = now;
  try {
    const queue = await TrackPlayer.getQueue();
    const active = await TrackPlayer.getActiveTrack();
    const { position } = await TrackPlayer.getProgress();
    const confirmed = await TrackPlayer.getActiveTrack();
    if (confirmed?.id !== active?.id) return;
    // Store references, not file paths or fully duplicated metadata.
    const tracks = queue.filter(track => !String(track.songId ?? track.id).startsWith("external:"))
      .map(track => ({ id: String(track.id), songId: String(track.songId ?? track.id) }));
    const store = usePlaybackStore.getState();
    if (!active || !tracks.some(track => track.id === String(active.id))) {
      await AsyncStorage.removeItem(KEY);
      return;
    }
    const snapshot = { tracks, activeId: String(active.id), position, speed: store.speed, repeat: store.repeat, shuffle: store.shuffle,
      originalIds: store.originalQueue.map(track => String(track.id)) };
    if (JSON.stringify(snapshot).length > 500000) {
      await AsyncStorage.removeItem(KEY);
      return;
    }
    if (useSettingsStore.getState().restorePlayback) await writeJSON(KEY, snapshot);
  } catch {
    console.warn("Unable to save playback session");
  }
}

export async function restorePlaybackSession(songsById, normalizeSong, nativeRepeatModes) {
  try {
    if (!useSettingsStore.getState().restorePlayback) return;
    // Never replace a queue that is already playing or was selected during scanning.
    if ((await TrackPlayer.getQueue()).length) return;
    const saved = await readJSON(KEY, null);
    if (!saved || !Array.isArray(saved.tracks)) return;
    const tracks = saved.tracks.flatMap(ref => {
      const song = songsById.get(String(ref.songId));
      return song && typeof ref.id === "string" ? [{ ...normalizeSong(song), id: ref.id }] : [];
    });
    const index = tracks.findIndex(track => track.id === saved.activeId);
    if (index < 0) return;
    await TrackPlayer.pause();
    await TrackPlayer.setQueue(tracks);
    const position = Math.max(0, Number(saved.position) || 0);
    const duration = tracks[index].duration;
    await TrackPlayer.skip(index, duration > 0 ? Math.min(position, duration) : position);
    await TrackPlayer.pause();
    const store = usePlaybackStore.getState();
    const byId = new Map(tracks.map(track => [track.id, track]));
    const original = Array.isArray(saved.originalIds) ? saved.originalIds.flatMap(id => byId.has(id) ? [byId.get(id)] : []) : tracks;
    const seen = new Set(original.map(track => track.id));
    store.setOriginalQueue([...original, ...tracks.filter(track => !seen.has(track.id))]);
    store.setShuffle(saved.shuffle === true);
    const repeat = Object.hasOwn(nativeRepeatModes, saved.repeat) ? saved.repeat : "off";
    const speed = Number.isFinite(saved.speed) && saved.speed >= 0.5 && saved.speed <= 2 ? saved.speed : 1;
    await TrackPlayer.setRepeatMode(nativeRepeatModes[repeat]);
    await TrackPlayer.setRate(speed);
    store.setRepeat(repeat);
    store.setSpeed(speed);
    store.notifyQueueChanged();
  } catch {
    console.warn("Unable to restore playback session");
  } finally { ready = true; }
}

// src/services/playbackService.js

import TrackPlayer, { Event } from "react-native-track-player";
import { savePlaybackSession } from "./playbackSession";
import { serializePlayback, skipNext, skipPrevious } from "./playbackTransport";

const safely = (action) => async (event) => {
  try {
    await serializePlayback(async () => { await action(event); await savePlaybackSession(true); });
  } catch (error) {
    console.warn("Remote playback:", error?.code || "command-failed");
  }
};

export default async function playbackService() {
  // The background service already has a native player. Do not initialize
  // it again here; share the same serialization queue as the foreground.
  TrackPlayer.addEventListener(Event.RemotePlay, safely(() => TrackPlayer.play()));
  TrackPlayer.addEventListener(Event.RemotePause, safely(() => TrackPlayer.pause()));
  TrackPlayer.addEventListener(Event.RemoteNext, safely(() => skipNext(TrackPlayer)));
  TrackPlayer.addEventListener(Event.RemotePrevious, safely(() => skipPrevious(TrackPlayer)));
  TrackPlayer.addEventListener(Event.RemoteSeek, safely(({ position }) => TrackPlayer.seekTo(position)));

  TrackPlayer.addEventListener(Event.PlaybackProgressUpdated, () => {
    void serializePlayback(() => savePlaybackSession()).catch(() => {});
  });
  // Keep native error codes visible for troubleshooting without logging
  // song names, file paths or other library metadata.
  TrackPlayer.addEventListener(Event.PlaybackError, ({ code }) => {
    console.warn("Native playback error:", code);
  });
}

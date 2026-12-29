// Share the command queue between in-app controls and the registered playback service.
let playbackOperation = Promise.resolve();

export function serializePlayback(operation) {
  const result = playbackOperation.then(operation);
  playbackOperation = result.catch(() => {});
  return result;
}

export function waitForPlaybackOperations() {
  return playbackOperation;
}

export async function skipNext(player) {
  const index = await player.getActiveTrackIndex();
  if (index == null) return;

  const next = await player.getTrack(index + 1);
  if (next == null) return;

  await player.skip(index + 1, 0);
}

export async function skipPrevious(player) {
  if (await player.getActiveTrackIndex() == null) return;

  // Playing is not the same as intending to play (e.g. during native buffering).
  const resume = await player.getPlayWhenReady();

  // Pause before seeking so the native engine isn't processing a backward
  // seek while also playing or finishing its automatic track transition.
  if (resume) await player.pause();

  try {
    // The native queue can auto-advance independently of our JS command queue.
    // Read the active index and position again after pausing.
    const index = await player.getActiveTrackIndex();
    if (index == null) return;

    const { position } = await player.getProgress();

    if (position > 3 || index === 0) {
      await player.seekTo(0);
    } else {
      // Select the exact queue entry at zero rather than relying on the
      // platform-specific previous-track operation and its default position.
      await player.skip(index - 1, 0);
    }
  } finally {
    // Restore the user's playback intent, including when a seek fails.
    // Never start a track that was paused before the command.
    if (resume && await player.getActiveTrackIndex() != null) {
      await player.play();
    }
  }
}

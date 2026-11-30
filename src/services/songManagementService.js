// src/services/songManagementService.js

import useMusicStore from "../store/useMusicStore";
import usePlaylistStore from "../store/usePlaylistStore";
import { deleteLocalSong } from "./musicLibrary";
import {
  removeSongFromPlaybackQueue,
} from "./audioService";

/* -------------------- SONG VALIDATION -------------------- */

function validateSong(song) {
  if (!song || (song.id == null && !song.uri)) {
    throw new Error("Invalid song.");
  }
}

/* -------------------- REMOVE FROM LIBRARY -------------------- */

export async function removeSongFromLibrary(song) {
  validateSong(song);

  await useMusicStore
    .getState()
    .removeFromLibrary(song);

  await removeSongFromPlaybackQueue(song);
}

/* -------------------- RESTORE TO LIBRARY -------------------- */

export async function restoreSongToLibrary(songOrKey) {
  await useMusicStore
    .getState()
    .restoreToLibrary(songOrKey);
}

/* -------------------- RESTORE ALL SONGS -------------------- */

export async function restoreAllLibrarySongs() {
  await useMusicStore
    .getState()
    .restoreAllSongs();
}

/* -------------------- REMOVE FROM PLAYLIST -------------------- */

export async function removeSongFromPlaylist(
  playlistId,
  songId
) {
  await usePlaylistStore
    .getState()
    .removeSong(playlistId, songId);
}

/* -------------------- DELETED SONG CLEANUP -------------------- */

export async function cleanupDeletedSong(song) {
  validateSong(song);

  const results = await Promise.allSettled([
    useMusicStore
      .getState()
      .forgetDeletedSong(song),

    usePlaylistStore
      .getState()
      .removeSongFromAllPlaylists(song.id),

    removeSongFromPlaybackQueue(song),
  ]);

  const failures = results.filter(
    (result) => result.status === "rejected"
  );

  if (failures.length > 0) {
    failures.forEach((failure) => {
      console.error(
        "Deleted song cleanup failed:",
        failure.reason
      );
    });

    throw new Error(
      "The file was deleted, but some app references could not be removed."
    );
  }
}

/* -------------------- PERMANENT DELETION -------------------- */

const pendingDeletions = new Set();

export async function deleteSongFromDevice(song) {
  validateSong(song);

  const key = String(song.uri ?? song.id);

  if (pendingDeletions.has(key)) return;

  pendingDeletions.add(key);

  try {
    const deleted = await deleteLocalSong(song);

    if (!deleted) return;

    await cleanupDeletedSong(song);
  } finally {
    pendingDeletions.delete(key);
  }
}
// src/store/usePlaylistStore.js

import { create } from "zustand";
import { readJSON, writeJSON } from "../services/storageService";
import { createPlaylistIndex, normalizeSongIds, playlistContainsSong, isValidReorder, sameOrder } from "../utils/musicUtils";

const STORAGE_KEY = "music-player-playlists-v1";
const BACKUP_KEY = STORAGE_KEY + "-backup";
const valid = value => Array.isArray(value) && value.every(item => item && typeof item.id === "string" && typeof item.name === "string" && Array.isArray(item.songIds));

let loadPromise = null;

const usePlaylistStore = create((set, get) => {
  let durable = [];
  let persisted = Promise.resolve();
  async function commitPlaylists(playlists) {
    if (playlists === get().playlists) return;

    set({
      playlists,
      playlistsById: createPlaylistIndex(playlists),
      error: null,
    });

    const task = persisted.then(async () => {
      try {
        await writeJSON(BACKUP_KEY, durable);
        await writeJSON(STORAGE_KEY, playlists);
        durable = playlists;
      } catch (error) {
        if (get().playlists === playlists) set({ playlists: durable, playlistsById: createPlaylistIndex(durable) });
        set({ error: error.message });
        throw error;
      }
    });
    persisted = task.catch(() => {});
    return task;
  }

  function updatePlaylist(id, updater) {
    const current = get().playlistsById.get(id);
    if (!current) return;

    const updated = updater(current);
    if (updated === current) return;

    const playlists = get().playlists.map((playlist) => playlist.id === id ? updated : playlist);
    return commitPlaylists(playlists);
  }

  return {
    playlists: [],
    playlistsById: new Map(),

    loaded: false,
    error: null,

    loadPlaylists: async () => {
      if (get().loaded) return;
      if (loadPromise) return loadPromise;

      loadPromise = (async () => {
        try {
          let saved;
          try {
            saved = await readJSON(STORAGE_KEY, []);
            if (!valid(saved)) throw new Error("Invalid playlist data.");
          } catch (error) {
            const backup = await readJSON(BACKUP_KEY, null);
            if (!valid(backup)) throw error;
            saved = backup;
            await writeJSON(STORAGE_KEY, backup);
          }

          const playlists = saved.map((playlist) => ({
            ...playlist,
            songIds: normalizeSongIds(playlist.songIds),
          }));

          durable = playlists;
          set({
            playlists,
            playlistsById: createPlaylistIndex(playlists),
            loaded: true,
            error: null,
          });
        } catch (error) {
          set({ error: error.message });

          throw error;
        }
      })();

      try {
        await loadPromise;
      } finally {
        loadPromise = null;
      }
    },

    getPlaylist: (id) => get().playlistsById.get(id) ?? null,

    createPlaylist: async (name) => {
      const trimmed = name.trim();
      if (!trimmed) return null;
      await get().loadPlaylists();

      const playlist = {
        id: `${Date.now()}-${Math.random()
          .toString(36)
          .slice(2)}`,

        name: trimmed,
        songIds: [],
      };

      await commitPlaylists([
        ...get().playlists,
        playlist,
      ]);

      return playlist.id;
    },

    renamePlaylist: async (id, name) => {
      const trimmed = name.trim();
      if (!trimmed) return;

      await get().loadPlaylists();

      await updatePlaylist(id, (playlist) => {
        if (playlist.name === trimmed) {
          return playlist;
        }

        return {
          ...playlist,
          name: trimmed,
        };
      });
    },

    deletePlaylist: async (id) => {
      await get().loadPlaylists();

      if (!get().playlistsById.has(id)) return;

      await commitPlaylists(get().playlists.filter((playlist) => playlist.id !== id));
    },

    addSong: async (playlistId, songId) => {
      if (songId == null) return;
      await get().loadPlaylists();

      const id = String(songId);

      await updatePlaylist(playlistId, (playlist) => {
        if (playlistContainsSong(playlist, id)) {
          return playlist;
        }

        return {
          ...playlist,
          songIds: [...playlist.songIds, id],
        };
      }
      );
    },

    removeSong: async (playlistId, songId) => {
      if (songId == null) return;

      await get().loadPlaylists();

      const id = String(songId);

      await updatePlaylist(playlistId, (playlist) => {
        if (!playlistContainsSong(playlist, id)) {
          return playlist;
        }

        return {
          ...playlist,
          songIds: playlist.songIds.filter(
            (item) => item !== id
          ),
        };
      }
      );
    },

    removeSongFromAllPlaylists: async (songId) => {
      if (songId == null) return;

      await get().loadPlaylists();

      const id = String(songId);
      const current = get().playlists;

      let changed = false;

      const playlists = current.map((playlist) => {
        if (!playlistContainsSong(playlist, id)) {
          return playlist;
        }

        changed = true;

        return {
          ...playlist,
          songIds: playlist.songIds.filter(
            (item) => item !== id
          ),
        };
      });

      if (changed) {
        await commitPlaylists(playlists);
      }
    },

    /* -------------------- CLEAN MISSING SONGS -------------------- */

    cleanupMissingSongs: async (availableSongIds) => {
      if (!(availableSongIds instanceof Set)) {
        throw new Error("Invalid music library asset IDs.");
      }

      await get().loadPlaylists();

      const current = get().playlists;

      let removedCount = 0;

      const playlists = current.map((playlist) => {
        const songIds = playlist.songIds.filter(
          (id) => availableSongIds.has(String(id))
        );

        const removed = playlist.songIds.length - songIds.length;

        if (removed === 0) {
          return playlist;
        }

        removedCount += removed;

        return {
          ...playlist,
          songIds,
        };
      });

      if (removedCount > 0) {
        await commitPlaylists(playlists);
      }

      return removedCount;
    },

    reorderSongs: async (playlistId, orderedSongIds, expectedSongIds) => {
      await get().loadPlaylists();
      if (!Array.isArray(orderedSongIds)) return;

      const orderedIds = orderedSongIds.map(String);

      await updatePlaylist(playlistId, (playlist) => {
        if (
          expectedSongIds && !sameOrder(playlist.songIds, expectedSongIds)
        ) {
          throw new Error("The playlist changed during reordering.");
        }

        if (
          !isValidReorder(playlist.songIds, orderedIds)
        ) {
          throw new Error("Invalid playlist ordering.");
        }

        if (sameOrder(playlist.songIds, orderedIds)) {
          return playlist;
        }

        return {
          ...playlist,
          songIds: orderedIds,
        };
      }
      );
    },

    containsSong: (playlistId, songId) => playlistContainsSong(get().playlistsById.get(playlistId), songId),
  };
});

export default usePlaylistStore;
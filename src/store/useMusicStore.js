
// src/store/useMusicStore.js

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  getLocalSongs,
  requestMusicPermission,
} from "../services/musicLibrary";

import { getLibraryIndex } from "../utils/musicUtils";

/* -------------------- HELPERS -------------------- */

function shallowEqual(a, b) {
  if (a === b) return true;

  const keys = Object.keys(a);

  if (keys.length !== Object.keys(b).length) {
    return false;
  }

  return keys.every(
    (key) =>
      Object.prototype.hasOwnProperty.call(b, key) &&
      Object.is(a[key], b[key])
  );
}

function reconcileSongs(previous, incoming, previousById) {
  let changed = previous.length !== incoming.length;

  const songs = incoming.map((song, index) => {
    const existing = previousById.get(String(song.id));

    const result =
      existing && shallowEqual(existing, song)
        ? existing
        : song;

    if (result !== previous[index]) {
      changed = true;
    }

    return result;
  });

  return changed ? songs : previous;
}

function getSongKey(song) {
  return String(song.uri || song.id);
}

function filterHiddenSongs(songs, hiddenSongKeys) {
  if (!hiddenSongKeys.length) return songs;

  const hidden = new Set(hiddenSongKeys);

  return songs.filter(
    (song) => !hidden.has(getSongKey(song))
  );
}

/* -------------------- INITIAL STATE -------------------- */

const initialSongs = [];

let loadPromise;
let hydrationPromise;

/* -------------------- HYDRATION -------------------- */

function waitForHydration() {
  if (useMusicStore.persist.hasHydrated()) {
    return Promise.resolve();
  }

  if (!hydrationPromise) {
    hydrationPromise = Promise.resolve()
      .then(() => useMusicStore.persist.rehydrate())
      .finally(() => {
        hydrationPromise = null;
      });
  }

  return hydrationPromise;
}

/* -------------------- STORE -------------------- */

const useMusicStore = create(
  persist(
    (set, get) => ({
      songs: initialSongs,
      libraryIndex: getLibraryIndex(initialSongs),

      hiddenSongKeys: [],

      loading: false,
      permissionGranted: null,
      error: null,

      /* -------------------- LOAD SONGS -------------------- */

      loadSongs: () => {
        if (loadPromise) return loadPromise;

        loadPromise = (async () => {
          try {
            await waitForHydration();

            set({
              loading: true,
              error: null,
            });

            const granted = await requestMusicPermission();

            if (!granted) {
              set({
                songs: initialSongs,
                libraryIndex: getLibraryIndex(initialSongs),
                permissionGranted: false,
              });

              return;
            }

            const incoming = await getLocalSongs();

            const state = get();

            const visibleSongs = filterHiddenSongs(
              incoming,
              state.hiddenSongKeys
            );

            const songs = reconcileSongs(
              state.songs,
              visibleSongs,
              state.libraryIndex.songsById
            );

            if (songs !== state.songs) {
              set({
                songs,
                libraryIndex: getLibraryIndex(songs),
              });
            }

            set({ permissionGranted: true });
          } catch (error) {
            set({
              error: error?.message || "Unable to load music",
            });
          } finally {
            loadPromise = null;

            set({ loading: false });
          }
        })();

        return loadPromise;
      },

      /* -------------------- REMOVE FROM LIBRARY -------------------- */

      removeFromLibrary: async (song) => {
        if (!song) return;

        await waitForHydration();

        const key = getSongKey(song);

        set((state) => {
          if (state.hiddenSongKeys.includes(key)) {
            return state;
          }

          const songs = state.songs.filter(
            (item) => getSongKey(item) !== key
          );

          return {
            hiddenSongKeys: [
              ...state.hiddenSongKeys,
              key,
            ],

            songs,
            libraryIndex: getLibraryIndex(songs),
          };
        });
      },

      /* -------------------- RESTORE SONG -------------------- */

      restoreToLibrary: async (songOrKey) => {
        if (songOrKey == null) return;

        await waitForHydration();

        const key =
          typeof songOrKey === "object"
            ? getSongKey(songOrKey)
            : String(songOrKey);

        set((state) => ({
          hiddenSongKeys: state.hiddenSongKeys.filter(
            (item) => item !== key
          ),
        }));

        if (loadPromise) await loadPromise;

        await get().loadSongs();
      },

      /* -------------------- RESTORE ALL -------------------- */

      restoreAllSongs: async () => {
        await waitForHydration();

        set({ hiddenSongKeys: [] });

        if (loadPromise) await loadPromise;

        await get().loadSongs();
      },

      /* -------------------- FORGET DELETED SONG -------------------- */

      forgetDeletedSong: async (song) => {
        if (!song) return;

        await waitForHydration();

        const key = getSongKey(song);

        set((state) => {
          const songs = state.songs.filter(
            (item) => getSongKey(item) !== key
          );

          return {
            songs,
            libraryIndex: getLibraryIndex(songs),

            hiddenSongKeys: state.hiddenSongKeys.filter(
              (item) => item !== key
            ),
          };
        });
      },

      /* -------------------- CHECK HIDDEN -------------------- */

      isSongHidden: (song) => {
        if (!song) return false;

        return get().hiddenSongKeys.includes(
          getSongKey(song)
        );
      },
    }),

    {
      name: "music-player-library",
      storage: createJSONStorage(() => AsyncStorage),

      skipHydration: true,

      partialize: (state) => ({
        hiddenSongKeys: state.hiddenSongKeys,
      }),
    }
  )
);

export default useMusicStore;

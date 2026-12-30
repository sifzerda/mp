// src/store/useMusicStore.js

import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getLocalSongs, requestMusicPermission } from "../services/musicLibrary";
import { loadLibrarySnapshot, saveLibrarySnapshot } from "../services/librarySnapshot";
import { getLibraryIndex, compareSongTitles } from "../utils/musicUtils";

/* -------------------- HELPERS -------------------- */

function shallowEqual(a, b) {
  if (a === b) return true;

  const keys = Object.keys(a);

  if (keys.length !== Object.keys(b).length) {
    return false;
  }

  return keys.every(
    (key) => Object.prototype.hasOwnProperty.call(b, key) && Object.is(a[key], b[key])
  );
}

function reconcileSongs(previous, incoming, previousById) {
  let changed = previous.length !== incoming.length;

  const songs = incoming.map((song, index) => {
    const existing = previousById.get(String(song.id));
    const result = existing && shallowEqual(existing, song) ? existing : song;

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
let lastPreferences;
const preferenceStorage = {
  getItem: key => AsyncStorage.getItem(key),
  async setItem(key, value) {
    if (value === lastPreferences) return;
    const previous = lastPreferences;
    lastPreferences = value;
    try { await AsyncStorage.setItem(key, value); }
    catch (error) { if (lastPreferences === value) lastPreferences = previous; throw error; }
  },
  removeItem: key => { lastPreferences = undefined; return AsyncStorage.removeItem(key); },
};

let loadPromise;
let scanController;
let lastSnapshot = null;
let hydrationPromise;

/* -------------------- HYDRATION -------------------- */

function waitForHydration() {
  if (useMusicStore.persist.hasHydrated()) {
    return Promise.resolve();
  }

  if (!hydrationPromise) {
    hydrationPromise = Promise.resolve()
      .then(async () => {
        await useMusicStore.persist.rehydrate();

        if (!useMusicStore.persist.hasHydrated()) {
          throw new Error("Unable to load saved library preferences.");
        }
      })
      .finally(() => {
        hydrationPromise = null;
      });
  }

  return hydrationPromise;
}

// Missing assets may live on an unmounted SD card. Keep playlist references
// until the user explicitly removes/deletes the file.
/* -------------------- STORE -------------------- */

const useMusicStore = create(
  persist(
    (set, get) => ({
      songs: initialSongs,
      libraryIndex: getLibraryIndex(initialSongs),

      hiddenSongKeys: [],

      loading: false,
      scannedCount: 0,
      scanComplete: false,
      cancelScan: () => scanController?.abort(),
      permissionGranted: null,
      error: null,

      /* -------------------- LOAD SONGS -------------------- */

      loadSongs: () => {
        if (loadPromise) return loadPromise;

        scanController = new AbortController();
        const signal = scanController.signal;
        loadPromise = (async () => {
          try {
            await waitForHydration();

            set({
              loading: true,
              scannedCount: 0,
              scanComplete: false,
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

            set({ permissionGranted: true });
            // Never expose cached music before the OS permission check.
            if (get().songs.length === 0) {
              const cached = await loadLibrarySnapshot();
              if (cached) lastSnapshot = cached;
              if (cached?.length) {
                const visible = filterHiddenSongs(cached, get().hiddenSongKeys);
                set({ songs: visible, libraryIndex: getLibraryIndex(visible), permissionGranted: true });
              }
            }

            const progressive = get().songs.length === 0;
            const {
              songs: incoming,
            } = await getLocalSongs({
              includeAssetIds: true,
              signal,
              onPage: (partial, scannedCount) => {
                if (signal.aborted) return;
                if (progressive) {
                  const visible = filterHiddenSongs([...partial].sort(compareSongTitles), get().hiddenSongKeys);
                  set({ songs: visible, libraryIndex: getLibraryIndex(visible), scannedCount, permissionGranted: true });
                } else set({ scannedCount });
              },
            });

            if (signal.aborted) return;
            const state = get();

            const visibleSongs = filterHiddenSongs(incoming, state.hiddenSongKeys);
            const songs = reconcileSongs(state.songs, visibleSongs, state.libraryIndex.songsById);

            if (songs !== state.songs) {
              set({
                songs,
                libraryIndex: getLibraryIndex(songs),
                permissionGranted: true,
              });
            } else {
              set({
                permissionGranted: true,
              });
            }

            set({ scanComplete: true });
            if (!lastSnapshot || lastSnapshot.length !== incoming.length || incoming.some((song, index) => !shallowEqual(lastSnapshot[index], song))) {
              if (await saveLibrarySnapshot(incoming)) lastSnapshot = incoming;
            }


          } catch (error) {
            if (error?.code === "SCAN_CANCELLED") return;

            if (useMusicStore.persist.hasHydrated()) {
              set({ error: error?.message || "Unable to load music" });
            } else {
              console.error("Library hydration failed:", error);
            }
          } finally {
            loadPromise = null;
            scanController = null;

            if (useMusicStore.persist.hasHydrated()) {
              set({ loading: false });
            }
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

          const songs = state.songs.filter((item) => getSongKey(item) !== key);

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

        const key = typeof songOrKey === "object" ? getSongKey(songOrKey) : String(songOrKey);

        set((state) => ({
          hiddenSongKeys: state.hiddenSongKeys.filter((item) => item !== key),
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
        if (loadPromise) await loadPromise;

        const key = getSongKey(song);

        set((state) => {
          const songs = state.songs.filter((item) => getSongKey(item) !== key);

          return {
            songs,
            libraryIndex: getLibraryIndex(songs),

            hiddenSongKeys: state.hiddenSongKeys.filter((item) => item !== key),
          };
        });
        if (lastSnapshot) {
          lastSnapshot = lastSnapshot.filter(item => getSongKey(item) !== key);
          await saveLibrarySnapshot(lastSnapshot);
        }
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
      storage: createJSONStorage(() => preferenceStorage),
      skipHydration: true,

      partialize: (state) => ({
        hiddenSongKeys: state.hiddenSongKeys,
      }),
    }
  )
);

export default useMusicStore;

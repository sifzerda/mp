// src/services/musicLibrary.js

import { AssetField, MediaType, Query, getPermissionsAsync, requestPermissionsAsync } from "expo-media-library";
import AsyncStorage from "@react-native-async-storage/async-storage";
import MusicArtwork from "../../modules/music-artwork";

const PAGE_SIZE = 200;
const CONCURRENCY = 8;
const CACHE_KEY = "music-metadata-cache-v1";

const collator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: "base",
});

const UNKNOWN_FOLDER = Object.freeze({
  folderId: "unknown",
  folderName: "Unknown Folder",
  folderPath: "",
  folderVolume: "",
});

/* -------------------- PERMISSIONS -------------------- */

export async function requestMusicPermission() {
  let permission = await getPermissionsAsync(false, ["audio"]);

  if (
    !permission.granted && permission.canAskAgain !== false
  ) {
    permission = await requestPermissionsAsync(false, ["audio"]);
  }

  return permission.granted;
}

/* -------------------- METADATA CACHE -------------------- */

async function loadMetadataCache() {
  try {
    const stored = await AsyncStorage.getItem(CACHE_KEY);

    return new Map(stored ? Object.entries(JSON.parse(stored)) : []);
  } catch {
    return new Map();
  }
}

async function saveMetadataCache(cache) {
  try {
    await AsyncStorage.setItem(CACHE_KEY, JSON.stringify(Object.fromEntries(cache)));
  } catch (error) {
    console.warn("Unable to save metadata cache:", error?.message);
  }
}

export async function clearMetadataCache() {
  await AsyncStorage.removeItem(CACHE_KEY);
}

function getFileVersion(info) {
  const modified = info.modificationTime ?? info.modificationDate ?? info.modifiedTime;

  if (!modified) return null;

  return [
    info.filename,
    modified,
    info.fileSize ?? info.size ?? "",
  ].join("|");
}

/* -------------------- AUDIO METADATA -------------------- */

async function resolveMetadataBatch(infos, cache, nextCache) {
  const results = new Map();
  const missing = [];
  for (const info of infos) {
    if (!info?.uri) continue;
    const version = getFileVersion(info);
    const cached = cache.get(info.uri);
    if (version !== null && cached?.version === version) {
      nextCache.set(info.uri, cached);
      results.set(info.uri, cached.metadata);
    } else missing.push({ uri: info.uri, version });
  }
  if (missing.length) {
    const uris = missing.map(item => item.uri);
    let values;
    try {
      values = await MusicArtwork.getMetadataBatch(uris);
    } catch {
      const fallback = await Promise.allSettled(uris.map(uri => MusicArtwork.getMetadata(uri)));
      values = fallback.map(result => result.status === "fulfilled" ? result.value : null);
    }
    missing.forEach(({ uri, version }, index) => {
      const metadata = values?.[index] || {};
      results.set(uri, metadata);
      if (version !== null && Object.keys(metadata).length > 0) nextCache.set(uri, { version, metadata });
    });
  }
  return results;
}

/* -------------------- FOLDER METADATA -------------------- */

async function getFolderMetadata() {
  try {
    return await MusicArtwork.getMusicFolders();
  } catch (error) {
    console.warn("Unable to retrieve music folders:", error?.message);

    return {};
  }
}

function resolveFolder(uri, folders) {
  if (!uri) return UNKNOWN_FOLDER;

  const metadata = folders[uri];
  if (metadata) return metadata;

  if (
    uri.startsWith("file://") || uri.startsWith("/")
  ) {
    let path = uri.replace(/^file:\/\//, "");

    try {
      path = decodeURIComponent(path);
    } catch {
      // Retain original path.
    }

    const folderPath = path.substring(0, path.lastIndexOf("/"));
    if (!folderPath) return UNKNOWN_FOLDER;

    return {
      folderId: `file:${folderPath}`,
      folderName:
        folderPath.split("/").pop() || "Root",
      folderPath,
      folderVolume: "",
    };
  }

  return UNKNOWN_FOLDER;
}

/* -------------------- SONG NORMALIZATION -------------------- */

function normalizeSong(asset, info, metadata, folders) {
  const filename = info.filename || "Unknown";
  const fallbackTitle = filename.replace(/\.[^.]+$/, "");

  return {
    id: asset.id,
    title: metadata.title || fallbackTitle,
    artist: metadata.artist || metadata.albumArtist || "Unknown Artist",
    album: metadata.album || "Unknown Album",
    albumArtist: metadata.albumArtist || metadata.artist || "Unknown Artist",

    year: metadata.year ?? null,
    trackNumber: metadata.trackNumber ?? null,
    discNumber: metadata.discNumber ?? null,

    genre: metadata.genre || "",
    composer: metadata.composer || "",

    bitrate: metadata.bitrate ?? null,
    mimeType: metadata.mimeType || "",

    filename,
    uri: info.uri,

    duration: metadata.duration || info.duration || 0,

    artwork: null,
    modificationTime: info.modificationTime ?? info.modificationDate ?? info.modifiedTime ?? null,
    ...resolveFolder(info.uri, folders),
  };
}

/* -------------------- MUSIC SCANNER -------------------- */

export async function getLocalSongs({
  includeAssetIds = false,
  signal,
  onPage,
} = {}) {
  const songs = [];
  const seen = new Set();
  const assetIds = new Set();

  const [folders, cache] = await Promise.all([
    getFolderMetadata(),
    loadMetadataCache(),
  ]);

  const nextCache = new Map();

  let offset = 0;
  const checkCancelled = () => { if (signal?.aborted) throw Object.assign(new Error("Scan cancelled"), { code: "SCAN_CANCELLED" }); };

  while (true) {
    checkCancelled();
    const assets = await new Query()
      .eq(AssetField.MEDIA_TYPE, MediaType.AUDIO)
      .orderBy(AssetField.CREATION_TIME)
      .limit(PAGE_SIZE)
      .offset(offset)
      .exe();

    if (assets.length === 0) break;

    for (const asset of assets) {
      if (asset.id != null) {
        assetIds.add(String(asset.id));
      }
    }

    for (
      let i = 0; i < assets.length; i += CONCURRENCY
    ) {
      checkCancelled();
      const batch = assets.slice(i, i + CONCURRENCY);
      const infos = await Promise.all(batch.map(async asset => {
        try { return await asset.getInfo(); }
        catch { return null; }
      }));
      const metadata = await resolveMetadataBatch(infos, cache, nextCache);
      const page = infos.map((info, index) => info?.uri
        ? normalizeSong(batch[index], info, metadata.get(info.uri) || {}, folders)
        : null);

      for (const song of page) {
        if (!song) continue;

        const id = String(song.id);

        if (seen.has(id)) continue;

        seen.add(id);
        songs.push(song);
      }
    }

    offset += assets.length;
    checkCancelled();
    onPage?.(songs, offset);

    if (assets.length < PAGE_SIZE) break;
  }

  checkCancelled();
  await saveMetadataCache(nextCache);

songs.sort((a, b) => collator.compare(a.title, b.title));

if (includeAssetIds) {
  return {
    songs,
    assetIds,
  };
}

return songs;
}

/* -------------------- ALBUM TRACK SORTING -------------------- */

export function sortAlbumSongs(songs) {
  return [...songs].sort((a, b) =>
    (a.discNumber ?? 1) - (b.discNumber ?? 1) ||
    (a.trackNumber ?? Infinity) - (b.trackNumber ?? Infinity) ||

    collator.compare(a.title, b.title)
  );
}

/* -------------------- DELETE AUDIO FILE -------------------- */

async function findAudioAsset(song) {
  let offset = 0;

  while (true) {
    const assets = await new Query()
      .eq(AssetField.MEDIA_TYPE, MediaType.AUDIO)
      .orderBy(AssetField.CREATION_TIME)
      .limit(PAGE_SIZE)
      .offset(offset)
      .exe();

    const asset = assets.find(
      (item) => String(item.id) === String(song.id)
    );

    if (asset) return asset;

    if (assets.length < PAGE_SIZE) return null;

    offset += assets.length;
  }
}

export async function deleteLocalSong(song) {
  if (!song || song.id == null || !song.uri) {
    throw new Error("Invalid audio file.");
  }

  const granted = await requestMusicPermission();

  if (!granted) {
    throw new Error("Music access permission is required.");
  }

  const asset = await findAudioAsset(song);

  if (!asset) {
    throw new Error("The audio file could not be found.");
  }

  const info = await asset.getInfo();

  if (info.uri !== song.uri) {
    throw new Error("The audio file has changed. Refresh your library.");
  }

  await asset.delete();

  const remaining = await findAudioAsset(song);

  if (remaining) {
    throw new Error("The audio file was not deleted or deletion was cancelled.");
  }

  return true;
}
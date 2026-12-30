import { requireNativeModule } from "expo-modules-core";

const native = requireNativeModule("MusicArtwork");

export default {
  getArtwork: (uri, size = 256, version = "") => native.getArtwork(uri, size, version),
  getMetadata: (uri) => native.getMetadata(uri),
  async getMetadataBatch(uris) {
    if (typeof native.getMetadataBatch === "function") return native.getMetadataBatch(uris);
    const values = await Promise.allSettled(uris.map(uri => native.getMetadata(uri)));
    return values.map(result => result.status === "fulfilled" ? result.value : null);
  },
  getMusicFolders: () => native.getMusicFolders(),
  invalidateArtwork: (uri, size, version) => native.invalidateArtwork?.(uri, size, version),
  clearCache: () => native.clearCache(),
  addPendingAudioListener: listener => native.addListener("onPendingAudio", listener),
  consumePendingAudioUris: () => native.consumePendingAudioUris(),
  getAudioFileInfo: uri => native.getAudioFileInfo(uri),
  importAudioFile: uri => native.importAudioFile(uri),
};

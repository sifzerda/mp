// src/components/appInfo.js

import appConfig from "../../app.json";

const config = appConfig.expo;

export const APP_INFO = Object.freeze({
  name: config.name || "Music Player",

  version: config.version || "1.0.4",

  buildNumber: config.android?.versionCode,
  developer: "Sifzerda",
  description: "A lightweight music player for Android.",
  developerDescription: "Independent software developer and musician.",
  repository: "https://github.com/sifzerda/mp",
  developerProfile: "https://github.com/sifzerda",
  releases: "https://github.com/sifzerda/mp/releases/latest",
  issues: "https://github.com/sifzerda/mp/issues",
  privacy: "Local music playback. No account required. Your music and saved preferences remain on your device.",
  copyrightYear: 2026,
  tagline: "Built for cover artists.",
});
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createSnapshotStorage } from "./snapshotStorage";

export const { loadLibrarySnapshot, saveLibrarySnapshot } = createSnapshotStorage(AsyncStorage);

// App.js

import { useEffect, useState } from "react";

import {
  View,
  Text,
  Image,
  ActivityIndicator,
  StyleSheet,
  StatusBar,
  AppState,
} from "react-native";
import { APP_INFO } from "./src/components/appInfo";
import {
  SafeAreaProvider,
  SafeAreaView,
} from "react-native-safe-area-context";

import {
  GestureHandlerRootView,
} from "react-native-gesture-handler";

import RootNavigator from "./src/navigation/RootNavigator";
import useThemedStyles from "./src/theme/useThemedStyles";

import { initializePlayer } from "./src/services/audioService";

import useExternalAudio from "./src/hooks/useExternalAudio";
import ExternalAudioModal from "./src/components/ExternalAudioModal";

export default function App() {
  const { colors, styles } = useThemedStyles(createStyles);

  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);

  const externalAudio = useExternalAudio(ready);

  useEffect(() => {
    let mounted = true;
    let initializing = false;
    let initialized = false;

    async function setup() {
      if (
        !mounted ||
        initializing ||
        initialized ||
        AppState.currentState !== "active"
      ) {
        return;
      }

      initializing = true;

      try {
        await initializePlayer();

        initialized = true;

        if (mounted) {
          setError(null);
          setReady(true);
        }
      } catch (error) {
        if (mounted) {
          setError(
            error?.message || "Unable to initialize audio player"
          );
        }
      } finally {
        initializing = false;
      }
    }

    const subscription = AppState.addEventListener(
      "change",
      (state) => {
        if (state === "active") {
          void setup();
        }
      }
    );

    void setup();

    return () => {
      mounted = false;
      subscription.remove();
    };
  }, []);

  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <SafeAreaView style={styles.container}>
          <StatusBar
            barStyle={
              colors.isDark
                ? "light-content"
                : "dark-content"
            }
          />

          {error ? (
            <View style={styles.center}>
              <Text style={styles.error}>
                {error}
              </Text>
            </View>
          ) : !ready ? (
            <View style={styles.startup}>
              <View style={styles.startupContent}>
                <Image
                  source={require("./assets/logo.png")}
                  style={styles.startupLogo}
                  resizeMode="contain"
                  accessibilityLabel="Music Player logo"
                />

                <Text style={styles.startupTitle}>
                  {APP_INFO.name}
                </Text>

                <ActivityIndicator
                  size="large"
                  color="#00d9ff"
                  style={styles.startupSpinner}
                />

                <Text style={styles.startupLoading}>
                  Initializing audio player...
                </Text>
              </View>

              <Text style={styles.startupVersion}>
                Version {APP_INFO.version}
              </Text>
            </View>
          ) : (
            <>
              <RootNavigator />

              <ExternalAudioModal
                {...externalAudio}
              />
            </>
          )}
        </SafeAreaView>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: colors.background,
    },

    container: {
      flex: 1,
      backgroundColor: colors.background,
    },

    center: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
    },

    loading: {
      color: colors.text,
      marginTop: 12,
    },

    error: {
      color: colors.danger,
      padding: 24,
      textAlign: "center",
    },

    startup: {
      flex: 1,
      backgroundColor: "#08121F",
      alignItems: "center",
      justifyContent: "center",
    },

    startupContent: {
      alignItems: "center",
      justifyContent: "center",
      gap: 12,
    },

    startupLogo: {
      width: 160,
      height: 160,
      marginBottom: 12,
    },

    startupTitle: {
      color: "#ffffff",
      fontSize: 28,
      fontWeight: "800",
      letterSpacing: 0.5,
    },

    startupSpinner: {
      marginTop: 16,
    },

    startupLoading: {
      color: "#9baec1",
      fontSize: 14,
    },

    startupVersion: {
      position: "absolute",
      bottom: 24,
      color: "#9baec1",
      fontSize: 12,
    },
  });
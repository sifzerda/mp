
// src/components/SongItem.jsx

import { memo, useCallback, useState } from "react";

import {
  View,
  Text,
  Pressable,
  StyleSheet,
  Modal,
  Alert,
  ScrollView,
} from "react-native";

import {
  Plus,
  EllipsisVertical,
  SkipForward,
  ListPlus,
  ListMinus,
  EyeOff,
  Trash2,
} from "lucide-react-native";

import useThemedStyles from "../theme/useThemedStyles";
import AlbumArtwork from "./AlbumArtwork";

import {
  getArtist,
  getAlbum,
  getYear,
  getTrackNumber,
  formatTime,
  formatMetadata,
} from "../utils/musicUtils";

/* -------------------- SONG INFORMATION -------------------- */

const SongInformation = memo(function SongInformation({
  song,
  styles,
  onPress,
}) {
  const trackNumber = getTrackNumber(song);

  const subtitle = formatMetadata(
    getArtist(song),
    getAlbum(song)
  );

  const details = formatMetadata(
    trackNumber != null ? `Track ${trackNumber}` : null,
    getYear(song),
    formatTime(song.duration)
  );

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.songButton,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
      accessibilityLabel={`Play ${song.title || "song"}`}
    >
      <AlbumArtwork
        song={song}
        size={48}
        borderRadius={12}
      />

      <View style={styles.info}>
        <Text style={styles.title} numberOfLines={1}>
          {song.title || "Unknown Title"}
        </Text>

        <Text style={styles.artist} numberOfLines={1}>
          {subtitle}
        </Text>

        <Text style={styles.duration} numberOfLines={1}>
          {details}
        </Text>
      </View>
    </Pressable>
  );
});

/* -------------------- MENU ACTION -------------------- */

function MenuAction({
  icon: Icon,
  label,
  onPress,
  colors,
  styles,
  destructive = false,
}) {
  if (!onPress) return null;

  return (
    <Pressable
      style={({ pressed }) => [
        styles.menuItem,
        pressed && styles.pressed,
      ]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Icon
        size={22}
        color={destructive ? colors.danger : colors.primary}
      />

      <Text
        style={[
          styles.menuText,
          destructive && styles.destructiveText,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

/* -------------------- OPTIONS MENU -------------------- */

export function SongOptionsMenu({
  song,
  colors,
  styles,
  onClose,
  onPlayNext,
  onAddToQueue,
  onRemoveFromPlaylist,
  onRemoveFromQueue,
  onRemoveFromLibrary,
  onDeleteFromDevice,
}) {
  async function executeAction(callback) {
    try {
      await callback();
    } catch (error) {
      console.error("Song action failed:", error);

      Alert.alert(
        "Unable to complete action",
        error?.message || "An unexpected error occurred."
      );
    }
  }

  function handleAction(callback) {
    if (!callback) return;

    onClose();
    void executeAction(callback);
  }

  function confirmRemoveFromLibrary() {
    onClose();

    Alert.alert(
      "Remove from library?",
      `"${song.title || "This song"}" will be hidden from your music library. The audio file will remain on your device.`,
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Remove",
          onPress: () => {
            void executeAction(onRemoveFromLibrary);
          },
        },
      ]
    );
  }

  function confirmDeleteFromDevice() {
    onClose();

    Alert.alert(
      "Delete from device?",
      `"${song.title || "This song"}" will be permanently deleted from your device if you approve the deletion. This action cannot be undone.`,
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => {
            void executeAction(onDeleteFromDevice);
          },
        },
      ]
    );
  }

  const actions = [
    {
      label: "Play Next",
      icon: SkipForward,
      callback: onPlayNext,
    },
    {
      label: "Add to Queue",
      icon: ListPlus,
      callback: onAddToQueue,
    },
    {
      label: "Remove from Playlist",
      icon: ListMinus,
      callback: onRemoveFromPlaylist,
    },
    {
      label: "Remove from Queue",
      icon: ListMinus,
      callback: onRemoveFromQueue,
    },
    {
      label: "Remove from Library",
      icon: EyeOff,
      callback: onRemoveFromLibrary,
      confirm: confirmRemoveFromLibrary,
    },
    {
      label: "Delete from Device",
      icon: Trash2,
      callback: onDeleteFromDevice,
      confirm: confirmDeleteFromDevice,
      destructive: true,
    },
  ];

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable
        style={styles.overlay}
        onPress={onClose}
      >
        <Pressable
          style={styles.menu}
          onPress={(event) => event.stopPropagation()}
        >
          <Text style={styles.menuTitle} numberOfLines={2}>
            {song.title || "Unknown Title"}
          </Text>

          <Text style={styles.menuSubtitle} numberOfLines={2}>
            {formatMetadata(
              getArtist(song),
              getAlbum(song),
              getYear(song)
            )}
          </Text>

          <ScrollView
            style={styles.menuScroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {actions.map((action) =>
              action.callback ? (
                <MenuAction
                  key={action.label}
                  icon={action.icon}
                  label={action.label}
                  colors={colors}
                  styles={styles}
                  destructive={action.destructive}
                  onPress={
                    action.confirm ||
                    (() => handleAction(action.callback))
                  }
                />
              ) : null
            )}
          </ScrollView>

          <Pressable
            style={styles.cancelButton}
            onPress={onClose}
          >
            <Text style={styles.cancelText}>
              Cancel
            </Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/* -------------------- SONG ITEM -------------------- */

function SongItem({
  song,
  onPress,
  onAddToPlaylist,
  onRemoveFromPlaylist,
  onPlayNext,
  onAddToQueue,
  onRemoveFromQueue,
  onRemoveFromLibrary,
  onDeleteFromDevice,
}) {
  const { colors, styles } =
    useThemedStyles(createStyles);

  const [menuVisible, setMenuVisible] = useState(false);

  const closeMenu = useCallback(() => {
    setMenuVisible(false);
  }, []);

  const openMenu = useCallback(() => {
    setMenuVisible(true);
  }, []);

  const hasMenuActions = Boolean(
    onPlayNext ||
    onAddToQueue ||
    onRemoveFromPlaylist ||
    onRemoveFromQueue ||
    onRemoveFromLibrary ||
    onDeleteFromDevice
  );

  return (
    <View style={styles.container}>
      <SongInformation
        song={song}
        styles={styles}
        onPress={onPress}
      />

      {onAddToPlaylist && (
        <Pressable
          onPress={onAddToPlaylist}
          style={styles.actionButton}
          accessibilityRole="button"
          accessibilityLabel="Add to playlist"
        >
          <Plus
            size={26}
            color={colors.primary}
          />
        </Pressable>
      )}

      {hasMenuActions && (
        <Pressable
          onPress={openMenu}
          style={styles.actionButton}
          accessibilityRole="button"
          accessibilityLabel="Song options"
        >
          <EllipsisVertical
            size={24}
            color={colors.muted}
          />
        </Pressable>
      )}

      {menuVisible && hasMenuActions && (
        <SongOptionsMenu
          song={song}
          colors={colors}
          styles={styles}
          onClose={closeMenu}
          onPlayNext={onPlayNext}
          onAddToQueue={onAddToQueue}
          onRemoveFromPlaylist={onRemoveFromPlaylist}
          onRemoveFromQueue={onRemoveFromQueue}
          onRemoveFromLibrary={onRemoveFromLibrary}
          onDeleteFromDevice={onDeleteFromDevice}
        />
      )}
    </View>
  );
}

export function SongMenu({
  song,
  disabled = false,
  ...actions
}) {
  const { colors, styles } =
    useThemedStyles(createStyles);

  const [visible, setVisible] = useState(false);

  const close = useCallback(() => {
    setVisible(false);
  }, []);

  return (
    <>
      <Pressable
        style={styles.actionButton}
        disabled={disabled}
        onPress={() => setVisible(true)}
        accessibilityRole="button"
        accessibilityLabel="Song options"
      >
        <EllipsisVertical
          size={24}
          color={colors.muted}
        />
      </Pressable>

      {visible && (
        <SongOptionsMenu
          {...actions}
          song={song}
          colors={colors}
          styles={styles}
          onClose={close}
        />
      )}
    </>
  );
}

export default memo(SongItem);

/* -------------------- STYLES -------------------- */

const createStyles = (colors) =>
  StyleSheet.create({
    container: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 8,
      gap: 4,
    },

    songButton: {
      flex: 1,
      minWidth: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      borderRadius: 12,
    },

    pressed: {
      backgroundColor: colors.surfaceAlt,
      opacity: 0.8,
    },

    info: {
      flex: 1,
      minWidth: 0,
      gap: 3,
    },

    title: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "600",
    },

    artist: {
      color: colors.muted,
      fontSize: 12,
    },

    duration: {
      color: colors.muted,
      fontSize: 11,
    },

    actionButton: {
      width: 38,
      height: 46,
      alignItems: "center",
      justifyContent: "center",
    },

    overlay: {
      flex: 1,
      backgroundColor: colors.overlay,
      justifyContent: "center",
      padding: 24,
    },

    menu: {
      backgroundColor: colors.surface,
      borderRadius: 18,
      padding: 18,
      maxHeight: "85%",
    },

    menuTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: "700",
      marginBottom: 5,
    },

    menuSubtitle: {
      color: colors.muted,
      fontSize: 12,
      marginBottom: 14,
    },

    menuScroll: {
      flexGrow: 0,
    },

    menuItem: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 16,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },

    menuText: {
      flex: 1,
      color: colors.text,
      fontSize: 16,
    },

    destructiveText: {
      color: colors.danger,
    },

    cancelButton: {
      alignItems: "center",
      paddingTop: 20,
      paddingBottom: 5,
    },

    cancelText: {
      color: colors.primary,
      fontSize: 15,
      fontWeight: "700",
    },
  });

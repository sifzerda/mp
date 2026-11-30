
// src/components/AboutApp.jsx

import { memo } from "react";
import { View, Text, Image, Pressable, StyleSheet, Linking, Alert } from "react-native";
import { UserRound, Github, Download, Bug, ShieldCheck, ExternalLink } from "lucide-react-native";
import useThemedStyles from "../theme/useThemedStyles";
import { APP_INFO } from "./appInfo";

/* -------------------- OPEN EXTERNAL LINK -------------------- */

async function openLink(url) {
    try {
        await Linking.openURL(url);
    } catch {
        Alert.alert("Unable to open link", "The requested page could not be opened.");
    }
}

/* -------------------- ABOUT ROW -------------------- */

const AboutRow = memo(function AboutRow({
    icon: Icon,
    title,
    description,
    url,
}) {
    const { colors, styles } =
        useThemedStyles(createStyles);

    const content = (
        <>
            <View style={styles.settingIcon}>
                <Icon
                    size={24}
                    color={colors.primary}
                />
            </View>

            <View style={styles.settingInfo}>
                <Text style={styles.settingTitle}>
                    {title}
                </Text>

                <Text style={styles.settingDescription}>
                    {description}
                </Text>
            </View>

            {url && (
                <ExternalLink
                    size={17}
                    color={colors.muted}
                />
            )}
        </>
    );

    if (!url) {
        return (
            <View style={styles.settingRow}>
                {content}
            </View>
        );
    }

    return (
        <Pressable
            style={({ pressed }) => [
                styles.settingRow,
                pressed && styles.pressed,
            ]}
            onPress={() => openLink(url)}
            accessibilityRole="link"
            accessibilityLabel={title}
        >
            {content}
        </Pressable>
    );
});

/* -------------------- ABOUT LINKS -------------------- */

const ABOUT_ROWS = [
    {
        icon: UserRound,
        title: "Developed by",
        description: APP_INFO.developer,
        url: APP_INFO.developerProfile,
    },
    {
        icon: Github,
        title: "GitHub",
        description: "View project source code",
        url: APP_INFO.repository,
    },
    {
        icon: Download,
        title: "Check for updates",
        description: "View the latest release",
        url: APP_INFO.releases,
    },
    {
        icon: Bug,
        title: "Feedback & bug reports",
        description: "Report an issue or suggest a feature",
        url: APP_INFO.issues,
    },
    {
        icon: ShieldCheck,
        title: "Privacy",
        description: APP_INFO.privacy,
    },
];

/* -------------------- ABOUT APP -------------------- */

function AboutApp() {
    const { colors, styles } =
        useThemedStyles(createStyles);

    return (
        <View style={styles.container}>
            <Text style={styles.sectionTitle}>
                ABOUT
            </Text>

            <View style={styles.panel}>
                {/* APP INFORMATION */}

                <View style={styles.appHeader}>
                    <Image
                        source={require("../../assets/logo.png")}
                        style={styles.appLogo}
                        resizeMode="contain"
                        accessibilityLabel="Music Player logo"
                    />

                    <Text style={styles.appName}>
                        {APP_INFO.name}
                    </Text>

                    <Text style={styles.version}>
                        Version {APP_INFO.version}
                        {APP_INFO.buildNumber != null
                            ? ` (${APP_INFO.buildNumber})`
                            : ""}
                    </Text>

                    <Text style={styles.description}>
                        {APP_INFO.description}
                    </Text>

                    <Text style={styles.developerDescription}>
                        {APP_INFO.developerDescription}
                    </Text>
                </View>

                {/* INFORMATION AND LINKS */}

                {ABOUT_ROWS.map((item) => (
                    <View
                        key={item.title}
                        style={styles.rowContainer}
                    >
                        <View style={styles.divider} />

                        <AboutRow {...item} />
                    </View>
                ))}
            </View>

            {/* COPYRIGHT */}

            <View style={styles.footer}>
                <Text style={styles.copyright}>
                    © {APP_INFO.copyrightYear} {APP_INFO.developer}
                </Text>

                <Text style={styles.tagline}>
                    {APP_INFO.tagline}
                </Text>
            </View>
        </View>
    );
}

export default memo(AboutApp);

/* -------------------- STYLES -------------------- */

const createStyles = (colors) =>
    StyleSheet.create({
        container: {
            gap: 16,
        },

        sectionTitle: {
            color: colors.muted,
            fontSize: 12,
            fontWeight: "700",
            letterSpacing: 1.5,
            marginTop: 10,
        },

        panel: {
            backgroundColor: colors.surface,
            borderRadius: 18,
            padding: 16,
            gap: 16,
        },

        appHeader: {
            alignItems: "center",
            paddingVertical: 20,
            gap: 10,
        },

        appLogo: {
            width: 120,
            height: 120,
            marginBottom: 8,
        },

        appName: {
            color: colors.text,
            fontSize: 24,
            fontWeight: "800",
            textAlign: "center",
        },

        version: {
            color: colors.muted,
            fontSize: 13,
            fontWeight: "500",
        },

        description: {
            color: colors.muted,
            fontSize: 13,
            lineHeight: 20,
            textAlign: "center",
            maxWidth: 280,
        },

        developerDescription: {
            color: colors.muted,
            fontSize: 12,
            lineHeight: 18,
            textAlign: "center",
        },

        rowContainer: {
            gap: 16,
        },

        divider: {
            height: StyleSheet.hairlineWidth,
            backgroundColor: colors.border,
        },

        settingRow: {
            flexDirection: "row",
            alignItems: "center",
            gap: 12,
        },

        settingIcon: {
            width: 44,
            height: 44,
            borderRadius: 12,
            backgroundColor: colors.accentSoft,
            alignItems: "center",
            justifyContent: "center",
        },

        settingInfo: {
            flex: 1,
            minWidth: 0,
            gap: 5,
        },

        settingTitle: {
            color: colors.text,
            fontSize: 14,
            fontWeight: "700",
        },

        settingDescription: {
            color: colors.muted,
            fontSize: 12,
            lineHeight: 17,
        },

        pressed: {
            opacity: 0.65,
        },

        footer: {
            alignItems: "center",
            paddingVertical: 8,
            gap: 5,
        },

        copyright: {
            color: colors.muted,
            fontSize: 12,
            textAlign: "center",
        },

        tagline: {
            color: colors.muted,
            fontSize: 11,
            textAlign: "center",
        },
    });

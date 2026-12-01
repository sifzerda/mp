// src/screens/AboutScreen.jsx

import { memo } from "react";
import {
    View,
    Text,
    ScrollView,
    Pressable,
    StyleSheet,
} from "react-native";

import { ChevronLeft } from "lucide-react-native";

import AboutApp from "../components/AboutApp";
import useThemedStyles from "../theme/useThemedStyles";

function AboutScreen({ navigation }) {
    const { colors, styles } = useThemedStyles(createStyles);

    return (
        <ScrollView
            style={styles.container}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
        >
            <Pressable
                style={styles.backButton}
                onPress={() => navigation.goBack()}
                accessibilityRole="button"
                accessibilityLabel="Go back"
            >
                <ChevronLeft
                    size={22}
                    color={colors.primary}
                />

                <Text style={styles.backText}>
                    Back
                </Text>
            </Pressable>

            <Text style={styles.heading}>
                About
            </Text>

            <AboutApp />
        </ScrollView>
    );
}

const createStyles = (colors) =>
    StyleSheet.create({
        container: {
            flex: 1,
            backgroundColor: colors.background,
        },

        content: {
            padding: 20,
            paddingBottom: 40,
            gap: 16,
        },

        backButton: {
            flexDirection: "row",
            alignItems: "center",
            alignSelf: "flex-start",
            gap: 4,
            paddingVertical: 4,
        },

        backText: {
            color: colors.primary,
            fontSize: 15,
            fontWeight: "600",
        },

        heading: {
            color: colors.text,
            fontSize: 32,
            fontWeight: "800",
        },
    });

export default memo(AboutScreen);
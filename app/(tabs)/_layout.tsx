import { Tabs, Slot } from "expo-router";
import { useTranslation } from "react-i18next";
import { Platform, View, StyleSheet } from "react-native";

import { HapticTab } from "@/components/haptic-tab";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { Sidebar } from "@/components/navigation/sidebar";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";

export default function TabLayout() {
  const { t } = useTranslation();
  const { isTablet, sidebarWidth, tabletTopPadding } = useResponsive();
  const tintColor = useThemeColor({}, "tint");
  const tabIconDefault = useThemeColor({}, "tabIconDefault");
  const backgroundColor = useThemeColor({}, "background");

  // Tablet: Use sidebar navigation
  if (isTablet) {
    return (
      <View style={styles.tabletContainer}>
        <Sidebar width={sidebarWidth} />
        <View
          style={[
            styles.tabletContent,
            { backgroundColor, paddingTop: tabletTopPadding },
          ]}
        >
          <Slot />
        </View>
      </View>
    );
  }

  // Phone: Use bottom tabs
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: tintColor,
        tabBarInactiveTintColor: tabIconDefault,
        headerShown: true,
        tabBarButton: HapticTab,
        tabBarStyle: Platform.select({
          ios: {
            position: "absolute",
            backgroundColor: backgroundColor,
          },
          default: {
            backgroundColor: backgroundColor,
          },
        }),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tabs.home"),
          tabBarIcon: ({ color }) => (
            <IconSymbol size={28} name="house.fill" color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="practice"
        options={{
          title: t("tabs.practice"),
          tabBarIcon: ({ color }) => (
            <IconSymbol size={28} name="pencil.and.outline" color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="random"
        options={{
          title: t("tabs.random"),
          tabBarIcon: ({ color }) => (
            <IconSymbol size={28} name="sparkles" color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: t("tabs.search"),
          tabBarIcon: ({ color }) => (
            <IconSymbol size={28} name="magnifyingglass" color={color} />
          ),
        }}
      />
      <Tabs.Screen
        name="radical"
        options={{
          title: t("kanji.radicals"),
          tabBarIcon: ({ color }) => (
            <IconSymbol size={28} name="character.ja" color={color} />
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabletContainer: {
    flex: 1,
    flexDirection: "row",
  },
  tabletContent: {
    flex: 1,
  },
});

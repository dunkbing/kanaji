import { Tabs, Slot, type Href, useRouter } from "expo-router";
import { useEffect } from "react";
import { NativeTabs } from "expo-router/unstable-native-tabs";
import { useTranslation } from "react-i18next";
import { Platform, View, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HapticTab } from "@/components/haptic-tab";
import { IconSymbol } from "@/components/ui/icon-symbol";
import { Sidebar } from "@/components/navigation/sidebar";
import { KANJI_FONT, useAppFont } from "@/hooks/use-app-font";
import { useThemeColor } from "@/hooks/use-theme-color";
import { useResponsive } from "@/hooks/use-responsive";
import { getDemoLaunchPath } from "@/lib/demo";

const TOP_TAB_BAR_HEIGHT = 50;

export default function TabLayout() {
  const router = useRouter();

  // Demo mode (dev only): jump to the screen named in the launch argument
  useEffect(() => {
    const path = getDemoLaunchPath();
    if (path) router.replace(path as Href);
  }, [router]);

  const { t } = useTranslation();
  const { isTablet, sidebarWidth, tabletTopPadding } = useResponsive();
  const tintColor = useThemeColor({}, "tint");
  const tabIconDefault = useThemeColor({}, "tabIconDefault");
  const backgroundColor = useThemeColor({}, "background");
  const textColor = useThemeColor({}, "text");
  const surface = useThemeColor({}, "surface");
  const divider = useThemeColor({}, "divider");
  const accentSoft = useThemeColor({}, "accentSoft");
  const insets = useSafeAreaInsets();
  const { body: appFont } = useAppFont();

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

  if (Platform.OS === "ios") {
    const nativeTabContentStyle = {
      backgroundColor,
      // iPad (narrow window) and Mac put the tab bar on top, floating over
      // content; UIKit doesn't count it in the safe area, so leave room for it.
      paddingTop: insets.top + (Platform.isPad ? TOP_TAB_BAR_HEIGHT : 0),
      // Keep content clear of the notch / Dynamic Island in landscape
      paddingLeft: insets.left,
      paddingRight: insets.right,
    };

    return (
      <NativeTabs
        tintColor={tintColor}
        labelStyle={{ fontFamily: appFont }}
        iconColor={{
          default: tabIconDefault,
          selected: tintColor,
        }}
        minimizeBehavior="automatic"
        blurEffect="systemDefault"
        disableTransparentOnScrollEdge
      >
        <NativeTabs.Trigger name="index" contentStyle={nativeTabContentStyle}>
          <NativeTabs.Trigger.Label>{t("tabs.home")}</NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon
            sf={{ default: "house", selected: "house.fill" }}
          />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger
          name="practice"
          contentStyle={nativeTabContentStyle}
        >
          <NativeTabs.Trigger.Label>
            {t("tabs.practice")}
          </NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="pencil.and.outline" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="random" contentStyle={nativeTabContentStyle}>
          <NativeTabs.Trigger.Label>
            {t("tabs.random")}
          </NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="sparkles" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="search" contentStyle={nativeTabContentStyle}>
          <NativeTabs.Trigger.Label>
            {t("tabs.search")}
          </NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="magnifyingglass" />
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="radical" contentStyle={nativeTabContentStyle}>
          <NativeTabs.Trigger.Label>
            {t("kanji.radicals")}
          </NativeTabs.Trigger.Label>
          <NativeTabs.Trigger.Icon sf="character.ja" />
        </NativeTabs.Trigger>
      </NativeTabs>
    );
  }

  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: tintColor,
        tabBarInactiveTintColor: tabIconDefault,
        headerShown: true,
        headerStyle: { backgroundColor },
        headerTintColor: textColor,
        headerShadowVisible: false,
        tabBarButton: HapticTab,
        tabBarLabelStyle: {
          fontFamily: appFont,
          fontWeight: appFont === KANJI_FONT ? "600" : "700",
        },
        tabBarStyle: {
          backgroundColor: surface,
          borderTopColor: divider,
        },
        sceneStyle: { paddingLeft: insets.left, paddingRight: insets.right },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t("tabs.home"),
          // Home has its own large title; the header only duplicated it
          headerShown: false,
          sceneStyle: {
            backgroundColor,
            paddingTop: insets.top,
            paddingLeft: insets.left,
            paddingRight: insets.right,
          },
          tabBarIcon: ({ color, focused }) => (
            <View
              style={[
                styles.iconPill,
                focused && { backgroundColor: accentSoft },
              ]}
            >
              <IconSymbol size={24} name="house.fill" color={color} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="practice"
        options={{
          title: t("tabs.practice"),
          tabBarIcon: ({ color, focused }) => (
            <View
              style={[
                styles.iconPill,
                focused && { backgroundColor: accentSoft },
              ]}
            >
              <IconSymbol size={24} name="pencil.and.outline" color={color} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="random"
        options={{
          title: t("tabs.random"),
          tabBarIcon: ({ color, focused }) => (
            <View
              style={[
                styles.iconPill,
                focused && { backgroundColor: accentSoft },
              ]}
            >
              <IconSymbol size={24} name="sparkles" color={color} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="search"
        options={{
          title: t("tabs.search"),
          tabBarIcon: ({ color, focused }) => (
            <View
              style={[
                styles.iconPill,
                focused && { backgroundColor: accentSoft },
              ]}
            >
              <IconSymbol size={24} name="magnifyingglass" color={color} />
            </View>
          ),
        }}
      />
      <Tabs.Screen
        name="radical"
        options={{
          title: t("kanji.radicals"),
          tabBarIcon: ({ color, focused }) => (
            <View
              style={[
                styles.iconPill,
                focused && { backgroundColor: accentSoft },
              ]}
            >
              <IconSymbol size={24} name="character.ja" color={color} />
            </View>
          ),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  // Material 3 active indicator: a pill behind the selected tab's icon
  iconPill: {
    width: 56,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  tabletContainer: {
    flex: 1,
    flexDirection: "row",
  },
  tabletContent: {
    flex: 1,
  },
});

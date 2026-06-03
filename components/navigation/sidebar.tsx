import { StyleSheet, View, Pressable, Animated } from "react-native";
import { Route, usePathname, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useState, useEffect } from "react";

import { ThemedText } from "@/components/themed-text";
import { IconSymbol, type IconSymbolName } from "@/components/ui/icon-symbol";
import { useThemeColor } from "@/hooks/use-theme-color";

interface NavItem {
  name: string;
  path: string;
  icon: IconSymbolName;
  labelKey: string;
}

const NAV_ITEMS: NavItem[] = [
  { name: "index", path: "/", icon: "house.fill", labelKey: "tabs.home" },
  {
    name: "practice",
    path: "/practice",
    icon: "pencil.and.outline",
    labelKey: "tabs.practice",
  },
  {
    name: "random",
    path: "/random",
    icon: "sparkles",
    labelKey: "tabs.random",
  },
  {
    name: "search",
    path: "/search",
    icon: "magnifyingglass",
    labelKey: "tabs.search",
  },
  {
    name: "radical",
    path: "/radical",
    icon: "character.ja",
    labelKey: "kanji.radicals",
  },
];

const COLLAPSED_WIDTH = 68;

interface SidebarProps {
  width: number;
}

export function Sidebar({ width }: SidebarProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const pathname = usePathname();
  const insets = useSafeAreaInsets();

  const [isCollapsed, setIsCollapsed] = useState(false);
  const [animatedWidth] = useState(() => new Animated.Value(width));
  const [animatedTextOpacity] = useState(() => new Animated.Value(1));

  const backgroundColor = useThemeColor({}, "background");
  const tintColor = useThemeColor({}, "tint");
  const tabIconDefault = useThemeColor({}, "tabIconDefault");
  const borderColor = useThemeColor(
    { light: "#E5E7EB", dark: "#374151" },
    "background",
  );

  useEffect(() => {
    if (isCollapsed) {
      Animated.sequence([
        Animated.timing(animatedTextOpacity, {
          toValue: 0,
          duration: 100,
          useNativeDriver: true,
        }),
        Animated.timing(animatedWidth, {
          toValue: COLLAPSED_WIDTH,
          duration: 150,
          useNativeDriver: false,
        }),
      ]).start();
    } else {
      Animated.sequence([
        Animated.timing(animatedWidth, {
          toValue: width,
          duration: 150,
          useNativeDriver: false,
        }),
        Animated.timing(animatedTextOpacity, {
          toValue: 1,
          duration: 100,
          useNativeDriver: true,
        }),
      ]).start();
    }
  }, [isCollapsed, width, animatedWidth, animatedTextOpacity]);

  const isActive = (item: NavItem) => {
    if (item.name === "index") {
      return pathname === "/" || pathname === "";
    }
    return pathname.startsWith(`/${item.name}`);
  };

  const handlePress = (item: NavItem) => {
    router.push(item.path as Route);
  };

  const toggleSidebar = () => {
    setIsCollapsed(!isCollapsed);
  };

  return (
    <Animated.View
      style={[
        styles.container,
        {
          width: animatedWidth,
          backgroundColor,
          borderRightColor: borderColor,
          paddingTop: insets.top + 16,
          paddingBottom: insets.bottom + 16,
        },
      ]}
    >
      {/* Header with toggle */}
      <View style={styles.header}>
        <Animated.View style={{ opacity: animatedTextOpacity, flex: 1 }}>
          <ThemedText type="title" style={styles.appTitle}>
            Kanaji
          </ThemedText>
        </Animated.View>
        <Pressable
          onPress={toggleSidebar}
          style={({ pressed }) => [
            styles.toggleButton,
            pressed && { opacity: 0.7 },
          ]}
        >
          <IconSymbol
            name={isCollapsed ? "sidebar.right" : "sidebar.left"}
            size={20}
            color={tabIconDefault}
          />
        </Pressable>
      </View>

      {/* Navigation Items */}
      <View style={styles.navItems}>
        {NAV_ITEMS.map((item) => {
          const active = isActive(item);
          return (
            <Pressable
              key={item.name}
              style={({ pressed }) => [
                styles.navItem,
                active && { backgroundColor: `${tintColor}15` },
                pressed && { opacity: 0.7 },
              ]}
              onPress={() => handlePress(item)}
            >
              <IconSymbol
                name={item.icon}
                size={22}
                color={active ? tintColor : tabIconDefault}
              />
              <Animated.View style={{ opacity: animatedTextOpacity, flex: 1 }}>
                <ThemedText
                  style={[
                    styles.navLabel,
                    { color: active ? tintColor : tabIconDefault },
                    active && styles.navLabelActive,
                  ]}
                  numberOfLines={1}
                >
                  {t(item.labelKey)}
                </ThemedText>
              </Animated.View>
            </Pressable>
          );
        })}
      </View>

      {/* Settings at bottom */}
      <View style={[styles.footer, { borderTopColor: borderColor }]}>
        <Pressable
          style={({ pressed }) => [styles.navItem, pressed && { opacity: 0.7 }]}
          onPress={() => router.push("/settings")}
        >
          <IconSymbol name="gearshape.fill" size={22} color={tabIconDefault} />
          <Animated.View style={{ opacity: animatedTextOpacity, flex: 1 }}>
            <ThemedText
              style={[styles.navLabel, { color: tabIconDefault }]}
              numberOfLines={1}
            >
              {t("settings.title")}
            </ThemedText>
          </Animated.View>
        </Pressable>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRightWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingBottom: 24,
  },
  appTitle: {
    fontSize: 28,
  },
  toggleButton: {
    padding: 8,
  },
  navItems: {
    flex: 1,
    paddingHorizontal: 12,
  },
  navItem: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 4,
  },
  navLabel: {
    fontSize: 16,
    marginLeft: 12,
  },
  navLabelActive: {
    fontWeight: "600",
  },
  footer: {
    paddingHorizontal: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 12,
  },
});

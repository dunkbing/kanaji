import { Linking } from "react-native";
import * as WebBrowser from "expo-web-browser";

// Some devices can't hand a link to another app (App Review phones have no App Store,
// some iPhones refuse wa.me/instagram/github); open it in the in-app browser instead.
export function openLink(url: string) {
  Linking.openURL(url)
    .catch(() => WebBrowser.openBrowserAsync(url))
    .catch((error) => console.log("Open link:", error));
}

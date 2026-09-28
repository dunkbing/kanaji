#!/usr/bin/env bash
# Capture raw App Store screenshots from the demo mode (dev build).
#
#   EXPO_PUBLIC_DEMO=1 bunx expo start --port 8082     # in another terminal
#   aso/capture-ios.sh [iphone|ipad|all] [en vi ja]
#
# Uses dedicated simulators ("Kanaji Capture iPhone" = iPhone 17 Pro Max,
# 1320x2868; "Kanaji Capture iPad" = iPad Pro 13", 2064x2752) so your own
# simulators and data are untouched. Create them once with:
#   xcrun simctl create "Kanaji Capture iPhone" com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro-Max com.apple.CoreSimulator.SimRuntime.iOS-27-0
#   xcrun simctl create "Kanaji Capture iPad" com.apple.CoreSimulator.SimDeviceType.iPad-Pro-13-inch-M5-12GB com.apple.CoreSimulator.SimRuntime.iOS-27-0
# and install a debug build (bun ios, then: xcrun simctl install <udid> path/to/Kanaji.app).
#
# ONLY="writing kana" limits the run to those shots.
#
# Output: aso/screenshots/raw/ios-<device>/<lang>/<shot>.png (gitignored)
set -euo pipefail

BUNDLE=kanaji.db99.dev.kanajiIOS
METRO_PORT=8082
ROOT="$(cd "$(dirname "$0")" && pwd)"
DEVICES="${1:-all}"; shift || true
LANGS="${*:-en vi ja}"

# name|demo query|seconds to wait (auto-draw needs longer)
SHOTS=(
  "writing|shot=writing-hint&char=%E6%9B%B8&strokes=7|26"
  "kana|shot=writing&char=%E3%81%82|22"
  "deck|shot=deck|15"
  "home|shot=home|15"
  "kanji|shot=kanji&char=%E6%9B%B8|15"
  "radical|shot=radical|15"
)

curl -fs "localhost:$METRO_PORT/status" | grep -q running || {
  echo "Start the demo Metro first: EXPO_PUBLIC_DEMO=1 bunx expo start --port $METRO_PORT" >&2; exit 1; }

# The RN dev "Refreshing..." banner (Metro reload mid-capture) is a blue band
# under the status bar; the app background there is cream.
has_banner() {
  local r g b
  read -r r g b < <(ffmpeg -loglevel error -i "$1" -vf "crop=iw:ih*0.012:0:ih*0.05,scale=1:1" \
    -f rawvideo -pix_fmt rgb24 - | od -An -tu1)
  [ "${b:-0}" -gt $(( ${r:-0} + 60 )) ]
}

udid_for() {
  xcrun simctl list devices -j | python3 -c "
import json,sys
for r in json.load(sys.stdin)['devices'].values():
  for d in r:
    if d['name']=='$1' and d['isAvailable']: print(d['udid']); break" | head -1
}

capture() { # device-key simulator-name
  local key=$1 udid; udid=$(udid_for "$2")
  [ -n "$udid" ] || { echo "Simulator '$2' not found (see header)" >&2; exit 1; }
  xcrun simctl boot "$udid" 2>/dev/null || true
  xcrun simctl bootstatus "$udid" >/dev/null
  xcrun simctl spawn "$udid" defaults write "$BUNDLE" RCT_jsLocation "localhost:$METRO_PORT"
  xcrun simctl status_bar "$udid" override --time 9:41 --batteryState charged \
    --batteryLevel 100 --cellularBars 4 --wifiBars 3 --operatorName ""
  xcrun simctl ui "$udid" appearance light

  for lang in $LANGS; do
    local out="$ROOT/screenshots/raw/ios-$key/$lang"; mkdir -p "$out"
    for entry in "${SHOTS[@]}"; do
      IFS='|' read -r name query wait <<<"$entry"
      if [ -n "${ONLY:-}" ] && [[ " $ONLY " != *" $name "* ]]; then continue; fi
      for attempt in 1 2 3; do
        xcrun simctl terminate "$udid" "$BUNDLE" 2>/dev/null || true
        xcrun simctl launch "$udid" "$BUNDLE" -demoURL "kanaji://demo?$query&lang=$lang&theme=light" >/dev/null
        sleep "$wait"
        xcrun simctl io "$udid" screenshot "$out/$name.png" >/dev/null 2>&1
        has_banner "$out/$name.png" || break
        echo "  reload banner in $name, retrying ($attempt)" >&2
      done
      echo "ios-$key/$lang/$name.png"
    done
  done
}

case "$DEVICES" in
  iphone) capture iphone "Kanaji Capture iPhone" ;;
  ipad) capture ipad "Kanaji Capture iPad" ;;
  all) capture iphone "Kanaji Capture iPhone"; capture ipad "Kanaji Capture iPad" ;;
  *) echo "usage: $0 [iphone|ipad|all] [langs...]" >&2; exit 1 ;;
esac

#!/usr/bin/env bash
# Record the app-preview clips from the demo mode (real app UI, auto-drawn strokes).
#
#   EXPO_PUBLIC_DEMO=1 bunx expo start --port 8082     # in another terminal
#   aso/video/record-ios.sh [en vi ja]        (ONLY="stroke-order" limits the clips)
#
# Uses the "Kanaji Capture iPhone" simulator (see aso/capture-ios.sh).
# Output: aso/video/rec/<lang>/<clip>.mp4 (gitignored)
set -euo pipefail

BUNDLE=kanaji.db99.dev.kanajiIOS
METRO_PORT=8082
DIR="$(cd "$(dirname "$0")" && pwd)"
LANGS="${*:-en vi ja}"

# clip|demo query|seconds to record. Each launch spends ~10 s loading the dev
# bundle behind the splash screen; the editor trims that (start offsets in
# app-preview/src/lib.rs).
# The 書 writing scene is drawn by the editor, not recorded. search: draws 学 on
# the search pad, taps it, and the 学 page plays its stroke order.
CLIPS=(
  "search|shot=search-draw&char=%E5%AD%A6|32"
  "jlpt|shot=jlpt|20"
  "home|shot=home|15"
)

curl -fs "localhost:$METRO_PORT/status" | grep -q running || {
  echo "Start the demo Metro first: EXPO_PUBLIC_DEMO=1 bunx expo start --port $METRO_PORT" >&2; exit 1; }

UDID=$(xcrun simctl list devices -j | python3 -c "
import json,sys
for r in json.load(sys.stdin)['devices'].values():
  for d in r:
    if d['name']=='Kanaji Capture iPhone' and d['isAvailable']: print(d['udid'])" | head -1)
[ -n "$UDID" ] || { echo "Simulator 'Kanaji Capture iPhone' not found" >&2; exit 1; }
xcrun simctl boot "$UDID" 2>/dev/null || true
xcrun simctl bootstatus "$UDID" >/dev/null
xcrun simctl spawn "$UDID" defaults write "$BUNDLE" RCT_jsLocation "localhost:$METRO_PORT"
xcrun simctl status_bar "$UDID" override --time 9:41 --batteryState charged \
  --batteryLevel 100 --cellularBars 4 --wifiBars 3 --operatorName ""
xcrun simctl ui "$UDID" appearance light

# Warm-up so the first clip doesn't include a full cold bundle build.
xcrun simctl terminate "$UDID" "$BUNDLE" 2>/dev/null || true
xcrun simctl launch "$UDID" "$BUNDLE" -demoURL "kanaji://demo?shot=home" >/dev/null
sleep 30

for lang in $LANGS; do
  out="$DIR/rec/$lang"; mkdir -p "$out"
  for entry in "${CLIPS[@]}"; do
    IFS='|' read -r name query secs <<<"$entry"
    if [ -n "${ONLY:-}" ] && [[ " $ONLY " != *" $name "* ]]; then continue; fi
    xcrun simctl terminate "$UDID" "$BUNDLE" 2>/dev/null || true
    xcrun simctl io "$UDID" recordVideo --codec=h264 --force "$out/$name.mp4" 2>/dev/null &
    rec=$!
    sleep 1
    xcrun simctl launch "$UDID" "$BUNDLE" -demoURL "kanaji://demo?$query&lang=$lang&theme=light" >/dev/null
    sleep "$secs"
    kill -INT "$rec"; wait "$rec" || true
    echo "rec/$lang/$name.mp4"
  done
done

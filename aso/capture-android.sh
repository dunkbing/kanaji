#!/usr/bin/env bash
# Capture raw Google Play screenshots from the demo mode (debug build).
#
#   EXPO_PUBLIC_DEMO=1 bunx expo start --port 8082     # in another terminal
#   aso/capture-android.sh <phone|tablet> [serial] [en vi ja]
#
# Needs a booted emulator with the debug APK installed
# (android/app/build/outputs/apk/debug/app-debug.apk). Emulators reach Metro at
# 10.0.2.2:8081 (your normal Metro), so this sets RN's debug_http_host to the
# demo Metro on localhost:8082 via adb reverse.
# ONLY="writing kana" limits the run to those shots.
# Note the empty host (kanaji:///demo): with kanaji://demo the router sees
# "demo" as the host and shows Unmatched Route.
#
# Output: aso/screenshots/raw/android-<kind>/<lang>/<shot>.png (gitignored)
set -euo pipefail

PKG=kanaji.db99.dev
METRO_PORT=8082
ROOT="$(cd "$(dirname "$0")" && pwd)"
KIND="${1:?usage: $0 <phone|tablet> [serial] [langs...]}"; shift
SERIAL="${1:-$(adb devices | awk 'NR>1 && $2=="device" {print $1; exit}')}"; [ $# -gt 0 ] && shift
LANGS="${*:-en vi ja es pt}"
ADB=(adb -s "$SERIAL")

SHOTS=(
  "writing|shot=writing-hint&char=%E6%9B%B8&strokes=7|26"
  "kana|shot=writing&char=%E3%81%82|22"
  "deck|shot=deck|15"
  "home|shot=home|15"
  "kanji|shot=kanji&char=%E6%9B%B8|15"
  "listening|shot=listening-answered|18"
)

curl -fs "localhost:$METRO_PORT/status" | grep -q running || {
  echo "Start the demo Metro first: EXPO_PUBLIC_DEMO=1 bunx expo start --port $METRO_PORT" >&2; exit 1; }

"${ADB[@]}" reverse "tcp:$METRO_PORT" "tcp:$METRO_PORT" >/dev/null
"${ADB[@]}" shell am force-stop "$PKG"
prefs=$(mktemp)
printf '<?xml version="1.0" encoding="utf-8" standalone="yes" ?>\n<map><string name="debug_http_host">localhost:%s</string></map>\n' "$METRO_PORT" > "$prefs"
"${ADB[@]}" push "$prefs" /data/local/tmp/rn-prefs.xml >/dev/null
"${ADB[@]}" shell "run-as $PKG sh -c 'mkdir -p shared_prefs && cp /data/local/tmp/rn-prefs.xml shared_prefs/${PKG}_preferences.xml'"
rm -f "$prefs"
"${ADB[@]}" shell cmd uimode night no

# Clean status bar (SystemUI demo mode): 9:41, full battery and signal, no notifications.
"${ADB[@]}" shell settings put global sysui_demo_allowed 1
# No "System UI isn't responding" / crash dialogs over the shots (slow emulators).
"${ADB[@]}" shell settings put global hide_error_dialogs 1
demo() { "${ADB[@]}" shell am broadcast -a com.android.systemui.demo -e command "$@" >/dev/null; }
demo enter
demo clock -e hhmm 0941
demo battery -e level 100 -e plugged false
demo network -e wifi show -e level 4
demo network -e mobile hide
demo notifications -e visible false

# The RN dev "Refreshing..." banner (Metro reload mid-capture) is a blue band
# under the status bar; the app background there is cream.
has_banner() {
  local r g b
  read -r r g b < <(ffmpeg -loglevel error -i "$1" -vf "crop=iw:ih*0.012:0:ih*0.05,scale=1:1" \
    -f rawvideo -pix_fmt rgb24 - | od -An -tu1)
  [ "${b:-0}" -gt $(( ${r:-0} + 60 )) ]
}

# Warm-up: the first launch after an install compiles and caches the bundle.
"${ADB[@]}" shell am start -W -a android.intent.action.VIEW \
  -d "'kanaji:///demo?shot=home&lang=en'" "$PKG" >/dev/null
sleep 30

for lang in $LANGS; do
  out="$ROOT/screenshots/raw/android-$KIND/$lang"; mkdir -p "$out"
  for entry in "${SHOTS[@]}"; do
    IFS='|' read -r name query wait <<<"$entry"
    if [ -n "${ONLY:-}" ] && [[ " $ONLY " != *" $name "* ]]; then continue; fi
    for attempt in 1 2 3; do
      "${ADB[@]}" shell am force-stop "$PKG"
      "${ADB[@]}" shell am start -W -a android.intent.action.VIEW \
        -d "'kanaji:///demo?$query&lang=$lang&theme=light'" "$PKG" >/dev/null
      sleep "$wait"
      # adb screencap returns blank frames on these emulators (host GPU); the emulator console grabs the real frame
      "${ADB[@]}" emu screenrecord screenshot "$out/$name.png" >/dev/null
      has_banner "$out/$name.png" || break
      echo "  reload banner in $name, retrying ($attempt)" >&2
    done
    echo "android-$KIND/$lang/$name.png"
  done
done

demo exit

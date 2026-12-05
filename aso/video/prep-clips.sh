#!/usr/bin/env bash
# Trim the splash screen off each recording and normalise it for the editor:
# constant 30 fps, 660x1434 (half the 1320x2868 capture), optional speed-up.
# simctl records only when the screen changes, so a clip ends at the last
# change; the last frame is held for 8 s so still endings aren't cut off.
#
#   aso/video/prep-clips.sh [en vi ja]
#
# Reads rec/<lang>/<clip>.mp4, writes rec-prep/<lang>/<clip>.mp4 (both gitignored).
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
LANGS="${*:-en vi ja es pt}"

# clip|speed|extra seconds to skip (home: counts load and a card pops in during
# the first ~0.4 s). search (draw 学, then its stroke-order animation) runs a
# little faster to keep the App Store preview under 30 s. The writing scene is
# drawn from stroke data in the editor.
CLIPS=("search|1.25|0" "jlpt|1.0|0" "home|1.0|0.5")
# Seconds of stills to export per clip (search feeds two scenes, with margin)
FRAME_SECONDS=14

# The splash is yellow-green (#E0E994: low U), the app background cream (U ~126),
# and right after the splash the app shows an empty cream screen while the demo
# data seeds. Content starts at the first frame after the splash with dark text
# in the screen body (status bar cropped out): min luma below 90.
content_start() {
  ffprobe -v error -f lavfi -i "movie=$1,tpad=stop_mode=clone:stop_duration=2,crop=iw:ih*0.8:0:ih*0.1,scale=160:-1,signalstats" \
    -show_entries frame=pts_time:frame_tags=lavfi.signalstats.UAVG,lavfi.signalstats.YMIN \
    -of csv=p=0 |
    awk -F, '$3 < 110 { splash = $1; found = "" }   # columns: time, YMIN, UAVG
             $1 > splash && $2 < 90 && found == "" { found = $1 }
             END { printf "%.2f", (found == "" ? splash + 0.3 : found + 0.1) }'
}

for lang in $LANGS; do
  mkdir -p "$DIR/rec-prep/$lang"
  for entry in "${CLIPS[@]}"; do
    IFS='|' read -r name speed skip <<<"$entry"
    src="$DIR/rec/$lang/$name.mp4"
    [ -f "$src" ] || { echo "missing $src" >&2; continue; }
    start=$(echo "$(content_start "$src") + $skip" | bc)
    # Pad before trimming: a clip that goes still right after the splash (home)
    # ends there, before its content start.
    ffmpeg -loglevel error -y -i "$src" \
      -vf "tpad=stop_mode=clone:stop_duration=$FRAME_SECONDS,trim=start=$start,setpts=(PTS-STARTPTS)/$speed,fps=30,scale=660:1434:flags=lanczos,format=yuv420p" \
      -an -c:v libx264 -crf 16 -preset fast "$DIR/rec-prep/$lang/$name.mp4"
    dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$DIR/rec-prep/$lang/$name.mp4")
    echo "rec-prep/$lang/$name.mp4  start=${start}s  speed=${speed}x  length=${dur%.*}s"
    # Numbered stills for the editor: decoding the mp4 inside the parallel
    # renderer occasionally returned no frame (a one-frame blank flash).
    rm -f "$DIR/rec-prep/$lang/$name"-*.jpg
    ffmpeg -loglevel error -y -i "$DIR/rec-prep/$lang/$name.mp4" -t "$FRAME_SECONDS" \
      -vf "scale=560:1217:flags=lanczos" -q:v 3 "$DIR/rec-prep/$lang/$name-%04d.jpg"
  done
done

#!/usr/bin/env bash
# Render the store videos from the prepped clips.
#
#   aso/video/record-ios.sh && aso/video/prep-clips.sh    # once, see those files
#   aso/video/render.sh [en vi ja]
#
# Output (gitignored):
#   out/app-preview-<lang>.mp4  App Store app preview, 886x1920, 30 fps, H.264 + silent AAC
#   out/play-<lang>.mp4         Google Play promo, 1920x1080 (upload to YouTube, set the URL)
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
LANGS="${*:-en vi ja es pt}"
PROJECT="$DIR/app-preview"
BIN="$PROJECT/target/release/app-preview"
mkdir -p "$DIR/out"

# Skia's bindings don't compile against Xcode 27's libc++ headers; use the 26.5 SDK.
SDK=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk
if [ -d "$SDK" ]; then
  export SDKROOT="$SDK" BINDGEN_EXTRA_CLANG_ARGS="-isysroot $SDK"
fi

# Apple requires an audio track; the preview is silent.
with_silent_audio() { # in out
  ffmpeg -loglevel error -y -i "$1" -f lavfi -i anullsrc=r=48000:cl=stereo -shortest \
    -c:v copy -c:a aac -b:a 128k -movflags +faststart "$2"
  rm -f "$1"
}

render_all() { # features prefix
  (cd "$PROJECT" && cargo build --release -q $1 2>/dev/null)
  for lang in $LANGS; do
    local tmp="$DIR/out/.$2-$lang.mp4"
    "$BIN" --lang "$lang" render -o "$tmp" >/dev/null
    with_silent_audio "$tmp" "$DIR/out/$2-$lang.mp4"
    ffprobe -v error -show_entries stream=codec_type,width,height,r_frame_rate -show_entries format=duration \
      -of compact=p=0:nk=1 "$DIR/out/$2-$lang.mp4" | tr '\n' ' '
    echo " -> out/$2-$lang.mp4"
  done
}

render_all "" app-preview
render_all "--features landscape" play

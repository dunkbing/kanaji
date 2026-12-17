#!/bin/sh
# Voice clips and synth sounds for the kanji-of-2026 short (src/kotoshi.rs),
# written to kotoshi-audio/ (gitignored) and loaded at runtime.
# Voice: macOS Kyoko reading kana, so readings are never guessed.
set -e
cd "$(dirname "$0")"
mkdir -p kotoshi-audio
cd kotoshi-audio

voice() { # name kana
  say -v Kyoko -r 150 -o "$1.aiff" "$2"
  ffmpeg -y -v error -i "$1.aiff" -ar 48000 -ac 1 "$1.wav"
  rm "$1.aiff"
}
voice kotoshi "ことしの、かんじは"
voice arashi "あらし"
voice yama "やま"
voice kaze "かぜ"
voice ran "らん"
voice neage "ねあげの、あらし"
voice kandou "かんどうの、あらし"
voice yoiotoshi "よいおとしを"

synth() { # name source filter
  ffmpeg -y -v error -f lavfi -i "$2" -af "$3" -ar 48000 -ac 2 "$1.wav"
}
# Rain: filtered noise with a slow swell, 60 s
synth rain "anoisesrc=d=60:c=pink:a=0.5:seed=3" \
  "highpass=f=1200,lowpass=f=7000,volume=0.5,afade=t=in:d=0.3"
# Low pad (A minor-ish), 60 s
synth pad "aevalsrc='0.10*sin(2*PI*110*t)*(0.6+0.4*sin(2*PI*0.15*t))+0.07*sin(2*PI*164.81*t)*(0.6+0.4*sin(2*PI*0.11*t+1))+0.05*sin(2*PI*220*t)*(0.5+0.5*sin(2*PI*0.07*t+2))+0.04*sin(2*PI*261.63*t)*(0.5+0.5*sin(2*PI*0.09*t+3))':s=48000:d=60" \
  "lowpass=f=1400,aecho=0.8:0.7:500:0.3,afade=t=in:d=0.5"
synth swish "anoisesrc=d=0.4:c=pink:a=0.5:seed=7" \
  "highpass=f=900,lowpass=f=5000,afade=t=in:d=0.04,afade=t=out:st=0.12:d=0.28"
synth thud "aevalsrc='0.9*sin(2*PI*70*t)*exp(-16*t)+0.25*sin(2*PI*140*t)*exp(-30*t)':s=48000:d=0.35" \
  "afade=t=out:st=0.25:d=0.1"
synth tick "aevalsrc='0.5*sin(2*PI*1800*t)*exp(-90*t)':s=48000:d=0.06" "anull"
for f in *.wav; do printf '%s %s\n' "$f" "$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$f")"; done

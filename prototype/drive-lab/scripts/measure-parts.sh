#!/bin/sh
# Loudness of each part of a candidate alone and of the whole mix, at the three
# steady speeds of the "listen" drive (30, 70 and 125 km/h). LUFS, by ffmpeg.
#   sh scripts/measure-parts.sh fracture-b nightcast
cd "$(dirname "$0")/.." || exit 1
lufs() { ffmpeg -hide_banner -nostats -ss "$2" -t 9 -i "$1" -af ebur128 -f null - 2>&1 | awk '/^ +I:/{v=$2} END{printf "%8s", v}'; }
for name in "$@"; do
  parts="drums sub mid pad stab tine"
  case "$name" in fracture-band|fracture-form) parts="drums bass keys lead pluck strings choir";; esac
  for part in $parts; do node scripts/render-candidates.mjs "$name" --solo $part >/dev/null & done
  node scripts/render-candidates.mjs "$name" | head -1
  wait
  printf '%-8s%8s%8s%8s\n' part 30 70 125
  for part in $parts; do
    f="renders/$name-listen-$part.wav"
    printf '%-8s' $part; lufs "$f" 17; lufs "$f" 37; lufs "$f" 65; echo; rm -f "$f"
  done
  printf '%-8s' all; for at in 17 37 65; do lufs "renders/$name-listen.wav" $at; done; echo
done

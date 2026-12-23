#!/bin/sh
# Encodes a render at -18 LUFS so versions can be compared without the louder one
# winning, and prints its level in the sub, bass and low-mid bands at the three
# steady speeds of the "listen" drive (30 | 70 | 125 km/h).
#   sh scripts/match-loudness.sh renders/fracture-b-listen.wav output/scegli/a/b.mp3
gain=$(ffmpeg -hide_banner -nostats -i "$1" -af ebur128 -f null - 2>&1 | awk '/^ +I:/{v=$2} END{print -18-v}')
ffmpeg -v error -y -i "$1" -af "volume=${gain}dB,alimiter=limit=0.95:level=false" -b:a 192k "$2" || exit 1
line=""
for at in 13 37 63; do
  for band in "lowpass=f=70,lowpass=f=70" "highpass=f=70,highpass=f=70,lowpass=f=200,lowpass=f=200" "highpass=f=200,lowpass=f=700"; do
    line="$line $(ffmpeg -hide_banner -nostats -ss $at -t 10 -i "$2" -af "$band,volumedetect" -f null - 2>&1 | awk '/mean_volume/{printf "%6s",$5}')"
  done
  line="$line |"
done
echo "$line $2 (gain $gain dB)"

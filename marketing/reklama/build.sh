#!/usr/bin/env bash
# Reklama videosini qayta yig'ish: ../reklama-9x16.mp4
# Oldin frontendni ishga tushiring: cd frontend && npx vite --port 4173 --host 127.0.0.1
# Kerak: node + playwright (chromium), python3 + numpy, ffmpeg
# Yakuniy kadrdagi bot nomi: @sotuvxona_bot (boshqasi uchun: HANDLE=BotUsername ./build.sh)
# Diktor ovozini qo'shish: python3 ovoz.py
set -euo pipefail
cd "$(dirname "$0")"
[ -d node_modules ] || npm install --no-audit --no-fund
mkdir -p shots && rm -rf fr
node capture.js & python3 audio.py & wait
for i in 0 1 2 3; do node render.js all $i 4 & done; wait
ffmpeg -hide_banner -loglevel error -y -framerate 30 -i fr/%05d.jpg -i a.wav \
  -vf "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p" -af "volume=-1.5dB" \
  -c:v libx264 -preset medium -crf 18 -colorspace bt709 -color_primaries bt709 -color_trc bt709 \
  -c:a aac -b:a 192k -movflags +faststart -shortest ../reklama-9x16.mp4

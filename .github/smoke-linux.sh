#!/usr/bin/env bash
set -euo pipefail

name=$1
shift
export TO_BY_DO_DATA_DIR=$PWD/data-$name
mkdir -p shots
cp -R data "$TO_BY_DO_DATA_DIR"
saved() { grep -q "$1" "$TO_BY_DO_DATA_DIR/matrices.json"; }
shot() { import -window root "shots/linux-$name-$1.png"; }

openbox &
sleep 2
"$@" &
app=$!
timeout 60 xdotool search --sync --onlyvisible --name '^To by do$' >/dev/null
sleep 5
shot open

for title in 'Typed in the smoke test' 'Undone in the smoke test'; do
  xdotool key ctrl+n
  xdotool type --delay 40 "$title"
  xdotool key Return Escape
  sleep 2
  saved "$title" || { shot failed; echo '::error::Ctrl+N and typing did not save an item'; exit 1; }
done
xdotool key ctrl+z
sleep 2
saved 'Typed in the smoke test' && ! saved 'Undone in the smoke test' || { shot failed; echo '::error::Ctrl+Z did not undo exactly one step'; exit 1; }

xdotool key ctrl+n
xdotool type --delay 40 'Notes in the smoke test'
xdotool key Return shift+Tab Return Return
xdotool type --delay 40 -- '- one'
xdotool key Return Tab
xdotool type --delay 40 'two'
convert -size 300x120 gradient:skyblue-orange picture.png
xclip -selection clipboard -t image/png -i picture.png
xdotool key ctrl+v
sleep 3
shot notes
grep -qE -- '- one\\n  - two\\n!\[\]\([0-9]+-0\.png\)' "$TO_BY_DO_DATA_DIR/matrices.json" || { echo '::error::The list or the picture was not saved'; exit 1; }
[ -s "$TO_BY_DO_DATA_DIR"/images/*.png ]
xdotool key Escape
sleep 1

xdotool key ctrl+k
sleep 2
shot clean-up
xdotool key Escape
sleep 1

timeout 20 "$@" || { shot failed; echo '::error::Opening the app twice left two copies running'; exit 1; }
xdotool key ctrl+n
xdotool type --delay 40 'Still being typed'
sleep 1
wmctrl -c 'To by do'
timeout 20 tail --pid="$app" -f /dev/null || { shot failed; echo '::error::Closing the window did not quit the app'; exit 1; }
wait "$app"
saved 'Typed in the smoke test'
saved 'Still being typed' || { echo '::error::Closing the window lost what was being typed'; exit 1; }

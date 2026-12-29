#!/usr/bin/env bash
set -euo pipefail

export TO_BY_DO_DATA_DIR=$PWD/data-update
cp -R data "$TO_BY_DO_DATA_DIR"
mkdir -p shots installed
app=$PWD/installed/To-by-do.AppImage
cp To-by-do-linux.AppImage "$app"
chmod +x "$app"
touch -d 2001-01-01 "$app"
shot() { import -window root "shots/linux-$1-$2.png"; }
fail() { shot "$1" failed; echo "::error::$2"; exit 1; }

python3 -m http.server 8765 --bind 127.0.0.1 --directory offer &
trap 'kill %1' EXIT
curl -sf --retry 30 --retry-connrefused --retry-delay 1 -o /dev/null http://127.0.0.1:8765/latest.json
openbox &
sleep 2
"$app" &
old=$!
window=$(timeout 60 xdotool search --sync --onlyvisible --name '^To by do$' | tail -n 1)
sleep 8
shot "$1" update-ready
eval "$(xdotool getwindowgeometry --shell "$window")"
xdotool key ctrl+n
xdotool type --delay 40 'Typed before updating'
sleep 1
xdotool mousemove --window "$window" 110 $((HEIGHT - 36)) click 1

for _ in $(seq 60); do
  [ "$(stat -c %Y "$app")" -gt 1000000000 ] && break
  sleep 1
done
[ "$(stat -c %Y "$app")" -gt 1000000000 ] || fail "$1" 'The app was not replaced'
cmp "$app" To-by-do-linux.AppImage
sleep 10
again=$(timeout 60 xdotool search --sync --onlyvisible --name '^To by do$' | tail -n 1)
[ "$again" != "$window" ] || fail "$1" 'The app did not restart'
shot "$1" updated
grep -q 'Typed before updating' "$TO_BY_DO_DATA_DIR/matrices.json" || fail "$1" 'Updating lost what was being typed'
wmctrl -c 'To by do'
timeout 20 tail --pid="$old" -f /dev/null || true

#!/bin/sh
# Takes the README's pictures on a showcase stage (herdr-showcase), with the kit's shoot.sh:
#
#   sh docs/demo/showcase-shots.sh          builds a stage with showcase.sh as its hook, takes the
#                                           pictures and takes the stage down
#   sh docs/demo/showcase-shots.sh <stage>  on a stage built with that hook; leaves it up
#
# preview.png              the player window over the cockpit, with the chip it opened from in the
#                          status bar; the rest dimmed
# docs/media/places.png    the player in every place the cockpit has room for, at once
# docs/media/menu.png      the menu of places, cut out of a picture of the window
# docs/media/demo.gif      the chip; next; the player window; pause, play, louder; next; closed
#
# ONLY=menu,demo takes some of them (preview, places, menu, demo).
#
# Every picture comes from the kit's shoot.sh, which waits until nobody has touched the keyboard
# or mouse for a minute and takes turns with other stages, so a run can take some minutes. The
# film is one shoot.sh --burst; the presses happen beside it, once the burst has the front, and
# are the mod's own key commands (spotify.next, spotify.panel...), not a pointer.
set -eu
here=$(cd "$(dirname "$0")" && pwd -P)
repo=$(cd "$here/../.." && pwd -P)
kit=${SHOWCASE_KIT:-$HOME/workspace/herdr/herdr-showcase}
if [ $# -gt 0 ]; then
  w=$(cd "$1" && pwd -P)
else
  w=$(SHOWCASE_HOOK="$here/showcase.sh" SHOWCASE_VPN=0 sh "$kit/stage.sh")
  trap 'sh "$kit/stage.sh" --down "$w"' EXIT
fi
# Programs of this Mac, found before the stage's PATH (whose `node` is a server stand-in).
node_bin=$(command -v node || /bin/zsh -lc 'command -v node')
ffmpeg_bin=$(command -v ffmpeg || /bin/zsh -lc 'command -v ffmpeg')
pil=${PIL_PYTHON:-$(for p in /opt/homebrew/bin/python3 /usr/local/bin/python3 /usr/bin/python3; do [ -x "$p" ] && "$p" -c 'import PIL' 2>/dev/null && echo "$p" && break; done)}
[ -n "$pil" ] || { echo "shots: needs a python3 with Pillow (PIL_PYTHON picks one)" >&2; exit 1; }
# shellcheck disable=SC1091
. "$w/env.sh"
mkdir -p "$repo/docs/media"

say() { printf '%s\n' "shots: $*" >&2; }
want() { case ",${ONLY:-preview,places,menu,demo}," in *",$1,"*) return 0 ;; *) return 1 ;; esac; }
do_() { herdr-app do "$@" >/dev/null; }
shoot() { sh "$kit/shoot.sh" "$w" "$@" >/dev/null; }
zoom=$(herdr-app status | /usr/bin/python3 -c 'import json, sys; print(json.load(sys.stdin).get("zoom", 1))')
# The stage's layout as this script last set it.
cp "$HERDR_APP_HOME/layouts/$SC_LAYOUT.json" "$w/layout.json"
set_layout() { do_ layout.set --layout "$(cat "$w/layout.json")"; sleep 2; }
place() { # place add|remove <place>[:card]...: what the menu does, on the stage's layout
  "$node_bin" "$here/place.mjs" "$w/layout.json" "$@" > "$w/layout.next"
  mv "$w/layout.next" "$w/layout.json"
  set_layout
}
floating() { # floating <id> [json of a floating entry]: puts it in the layout, or takes it out
  /usr/bin/python3 - "$w/layout.json" "$1" "${2:-}" <<'PY'
import json, sys
path, ident, entry = sys.argv[1:4]
layout = json.load(open(path))
layout["floating"] = [f for f in layout.get("floating", []) if f.get("id") != ident] + ([json.loads(entry)] if entry else [])
json.dump(layout, open(path, "w"))
PY
  set_layout
}
song() { # song <index> <position> [paused]: what the stand-in Spotify plays
  playing=true
  [ "${3:-}" = paused ] && playing=false
  printf '{"running": true, "index": %s, "playing": %s, "pos": %s, "at": %s, "shuffle": false, "repeat": false, "volume": 70}\n' \
    "$1" "$playing" "$2" "$(date +%s)" > "$w/run/spotify.json"
  sleep 2
}
# dim <src> <dst> <box>...: the picture at 0.45 brightness (as shoot.sh's --dim) but for the boxes
# (x,y,w,h in pixels), each with a margin for its shadow.
dim() {
  "$pil" - "$@" <<'PY'
import sys
from PIL import Image, ImageEnhance
src, dst, *boxes = sys.argv[1:]
img = Image.open(src).convert("RGB")
out = ImageEnhance.Brightness(img).enhance(0.45)
for b in boxes:
    x, y, w, h, m = (int(float(v)) for v in b.split(","))
    box = (max(0, x - m), max(0, y - m), min(img.width, x + w + m), min(img.height, y + h + m))
    out.paste(img.crop(box), box[:2])
out.save(dst, optimize=True)
PY
}
size() { "$pil" -c 'import sys; from PIL import Image; print(*Image.open(sys.argv[1]).size)' "$1"; }
player_open() { herdr-app status | /usr/bin/python3 -c 'import json, sys; sys.exit(0 if "spotify" in json.load(sys.stdin).get("overlays", []) else 1)'; }
player() { # player open|closed: the key that toggles the window, until it is so
  i=0
  while :; do
    if player_open; then [ "$1" = open ] && return 0; else [ "$1" = closed ] && return 0; fi
    [ $i -lt 3 ] || { say "the player window won't be $1"; exit 1; }
    do_ spotify.panel
    i=$((i + 1))
    sleep 1.5
  done
}

# The toast stack moves to the middle of the right edge, as if dragged there, for every picture:
# in its corner it covers the end of the status bar, where the chip is.
/usr/bin/python3 - "$w/layout.json" <<'PY'
import json, sys
layout = json.load(open(sys.argv[1]))
for f in layout.get("floating", []):
    if f.get("id") == "agent-toasts":
        f.update(edge="right", align="center")
json.dump(layout, open(sys.argv[1], "w"))
PY
set_layout

# 1. The player window (what showcase.sh opened), centred in the window, and the chip at the end
# of the status bar, lit; the rest dimmed. PREVIEW_LIT ("x,y,w,h,margin x,y,w,h,margin" in
# pixels) overrides the boxes.
if want preview; then
say "preview.png"
player open
song 1 14
shoot "$w/preview-raw.png"
set -- $(size "$w/preview-raw.png")
W=$1 H=$2
if [ -n "${PREVIEW_LIT:-}" ]; then
  # shellcheck disable=SC2086
  dim "$w/preview-raw.png" "$repo/preview.png" $PREVIEW_LIT
else
  boxes=$(/usr/bin/python3 - "$W" "$H" "$zoom" <<'PY'
import sys
W, H, z = int(sys.argv[1]), int(sys.argv[2]), float(sys.argv[3])
px = lambda pt: round(pt * z * 2)
# The player: 340 pt wide, about 618 pt tall with a song playing, centred.
pw, ph = px(340), px(618)
print(f"{(W - pw) // 2},{(H - ph) // 2},{pw},{ph},6", end=" ")
# The chip: the status bar's last 320 pt, left of the cockpit's 365 pt right sidebar.
right = W - px(365)
print(f"{right - px(320)},{H - px(28)},{px(320)},{px(28)},0")
PY
)
  # shellcheck disable=SC2086
  dim "$w/preview-raw.png" "$repo/preview.png" $boxes
fi
fi

# 2. Every place at once: a row in the left sidebar, a card in the right one, the chip in the
# status bar, and floating, moved to the top centre (as if dragged there) since its corner, the
# bottom left, is where the left sidebar's row is now. The cockpit hides its tab bar, so that
# place isn't offered.
if want places; then
say "places.png"
player closed
place add left right:card
floating spotify-float '{"id":"spotify-float","content":{"mod":"spotify","props":{"spot":"float"}},"edge":"top","align":"center"}'
shoot "$repo/docs/media/places.png"
fi

# 3. The menu, in a floating block of its own at the top centre of the window (in the app it
# opens from a right-click on any copy, or the player's ⋯), cut out with some of the window
# around it.
if want menu; then
say "menu.png"
player closed
place add left right:card
floating spotify-float
floating spotify-menu-demo '{"id":"spotify-menu-demo","content":{"mod":"spotify","props":{"view":"menu"}},"edge":"top","align":"center"}'
shoot "$w/menu-full.png"
floating spotify-menu-demo
"$pil" - "$w/menu-full.png" "$repo/docs/media/menu.png" "$zoom" "${MENU_CROP:-}" <<'PY'
import sys
from PIL import Image
src, dst, zoom, crop = sys.argv[1:5]
img = Image.open(src)
if crop:
    x, y, w, h = (int(v) for v in crop.split(","))
else:  # the menu is 290 pt wide at the top centre: 360 by 470 pt of window around it
    w, h = round(720 * float(zoom)), round(940 * float(zoom))
    x, y = (img.width - w) // 2, 0
img.crop((x, y, x + w, y + h)).save(dst, optimize=True)
PY
fi

# 4. The film: the chip alone in the status bar, Midnight City playing.
want demo || exit 0
say "demo.gif"
place remove left right
player closed
song 1 74
film="$w/film"
rm -rf "$film"
# Enough pictures for the presses (about 0.2 s each, plus 0.1 s between); the ones after the
# last press has settled are left out of the film.
sh "$kit/shoot.sh" "$w" --burst "$film" 140 0.1 >/dev/null &
burst=$!
# The presses start with the burst's first picture: from then on the stage is in front.
until [ -f "$film/001.png" ]; do kill -0 "$burst" 2>/dev/null || { say "the burst ended early"; exit 1; }; sleep 0.1; done
sleep 2
do_ spotify.next        # Lisztomania: the cover, the color and the line start again
sleep 3
do_ spotify.panel       # the player window
sleep 3
do_ spotify.toggle      # paused: the line stops, the bars rest
sleep 2
do_ spotify.toggle      # playing again
sleep 1.5
do_ spotify.louder      # 80%
sleep 1.5
do_ spotify.next        # Time (You and I): another cover, another color
sleep 3.5
do_ spotify.panel       # the window closes
sleep 2
date +%s > "$film/end"
wait "$burst"
# Each frame stays as long as it did on screen (the time to the next one), the last a while.
/usr/bin/python3 - "$film" > "$film/list.txt" <<'PY'
import os, sys
d = sys.argv[1]
end = int(open(os.path.join(d, "end")).read())
fs = sorted(f for f in os.listdir(d) if f.endswith(".png") and os.path.getmtime(os.path.join(d, f)) <= end + 1)
ts = [os.path.getmtime(os.path.join(d, f)) for f in fs]
for i, f in enumerate(fs):
    print(f"file '{os.path.join(d, f)}'\nduration {(ts[i + 1] - ts[i]) if i + 1 < len(fs) else 1.5:.2f}")
print(f"file '{os.path.join(d, fs[-1])}'")
PY
# The part of the window where it happens: the player's window, centred, down to the status bar
# with the chip at its end (FILM_CROP, "w:h:x:y" in pixels, overrides it).
set -- $(size "$film/001.png")
crop=${FILM_CROP:-$(/usr/bin/python3 -c 'import sys
W, H, z = int(sys.argv[1]), int(sys.argv[2]), float(sys.argv[3])
px = lambda pt: round(pt * z * 2)
x0, x1 = (W - px(340)) // 2 - px(150), W - px(365) + px(20)
y0 = (H - px(618)) // 2 - px(60)
print(f"{x1 - x0}:{H - y0}:{x0}:{y0}")' "$1" "$2" "$zoom")}
"$ffmpeg_bin" -loglevel error -y -f concat -safe 0 -i "$film/list.txt" \
  -vf "crop=$crop,scale=900:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=128:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle" \
  "$repo/docs/media/demo.gif"
say "done"

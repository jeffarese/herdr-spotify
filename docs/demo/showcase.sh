#!/bin/sh
# The Spotify player's scene on the showcase stage (herdr-showcase), run after its cast:
#
#   w=$(SHOWCASE_HOOK=$PWD/docs/demo/showcase.sh SHOWCASE_VPN=0 sh ~/workspace/herdr/herdr-showcase/stage.sh)
#
# The stage has no Spotify of its own: this puts a stand-in for osascript on its PATH
# (standin/osascript), which answers the mod's helper from a made-up Spotify playing a short
# queue of real songs, with their real covers. It installs the mod from this working tree and
# opens it the way a person does the first time (mod.open, the key behind ⌥⌘P): that puts the
# chip in the status bar and opens the player window. showcase-shots.sh takes the pictures.
set -eu
w=$(cd "${1:?usage: showcase.sh <stage folder>}" && pwd -P)
here=$(cd "$(dirname "$0")" && pwd -P)
repo=$(cd "$here/../.." && pwd -P)
# shellcheck disable=SC1091
. "$w/env.sh"

cp "$here/standin/osascript" "$w/bin/osascript"
chmod +x "$w/bin/osascript"
mkdir -p "$w/run"
# Midnight City, playing, 1:14 in, at 70% volume.
printf '{"running": true, "index": 1, "playing": true, "pos": 74.0, "at": %s, "shuffle": false, "repeat": false, "volume": 70}\n' \
  "$(date +%s)" > "$w/run/spotify.json"

rm -rf "$HERDR_APP_HOME/mods/spotify"
cp -R "$repo/mods/spotify" "$HERDR_APP_HOME/mods/spotify"
rm -f "$HERDR_APP_HOME/mods/spotify/"*.error
herdr-app check "$HERDR_APP_HOME/mods/spotify" > "$w/log/check-spotify.log" 2>&1

# The binding the installer adds, so the player's foot shows its key.
/usr/bin/python3 - "$HERDR_APP_HOME/keys.json" <<'PY'
import json, sys
path = sys.argv[1]
try:
    keys = json.load(open(path))
except (OSError, ValueError):
    keys = {}
keys.setdefault("global", {}).setdefault("cmd-alt-p", "mod.open:spotify")
json.dump(keys, open(path, "w"), indent=2)
PY
sleep 1

# The first opening: the chip goes into the status bar, and the player window opens.
herdr-app do mod.open --name spotify >/dev/null
sleep 3

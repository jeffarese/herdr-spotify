#!/bin/sh
# Install the Spotify mod into the Herdr app, update it, or take it out.
#
#   ./install.sh            copy mods/spotify in, bind ⌥⌘P, open the player
#   ./install.sh --remove   take the player out of your layouts and delete the mod
#
# Without a clone, the script fetches the rest itself:
#
#   curl -fsSL https://raw.githubusercontent.com/jeffarese/herdr-spotify/main/install.sh | sh
#
# The app's home is ~/.config/herdr-app, or $HERDR_APP_HOME. Needs python3. It never touches
# Spotify itself: removing the mod leaves your music playing.
set -eu
here=$(CDPATH= cd -- "$(dirname -- "$0")" 2>/dev/null && pwd || pwd)
home=${HERDR_APP_HOME:-$HOME/.config/herdr-app}
dest="$home/mods/spotify"
app=$(command -v herdr-app 2>/dev/null || echo "$HOME/.local/bin/herdr-app")

[ -d "$home/mods" ] || { echo "No Herdr app home at $home. Start the Herdr app once first." >&2; exit 1; }
command -v python3 >/dev/null 2>&1 || { echo "The installer needs python3." >&2; exit 1; }
running() { [ -x "$app" ] && "$app" status >/dev/null 2>&1; }

# Run from a pipe, or from a copy of this file alone: fetch the rest.
if [ ! -f "$here/scripts/install.py" ] || [ ! -f "$here/mods/spotify/main.js" ]; then
  tarball=${HERDR_SPOTIFY_TARBALL:-https://github.com/jeffarese/herdr-spotify/archive/refs/heads/main.tar.gz}
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  curl -fsSL "$tarball" | tar -xz -C "$tmp" --strip-components 1
  [ -f "$tmp/scripts/install.py" ] && [ -f "$tmp/mods/spotify/main.js" ] || { echo "Couldn't fetch the mod from $tarball" >&2; exit 1; }
  here=$tmp
fi

if [ "${1:-}" = "--remove" ]; then
  python3 "$here/scripts/install.py" layouts remove
  python3 "$here/scripts/install.py" keys remove
  rm -rf "$dest" "$home/data/spotify"
  echo "Removed the Spotify mod and its covers. Spotify itself was not touched."
  exit 0
fi

was_there=0
[ -d "$dest" ] && was_there=1
if [ -x "$app" ]; then "$app" check "$here/mods/spotify"; fi
mkdir -p "$dest"
# main.js last: a reload that starts mid-copy finds everything it imports.
for f in "$here"/mods/spotify/*; do
  case ${f##*/} in main.js|gpui-kit.d.ts|herdr.d.ts|jsconfig.json|*.error) ;; *) cp "$f" "$dest/" ;; esac
done
cp "$here/mods/spotify/main.js" "$dest/"
python3 "$here/scripts/install.py" keys add
[ "$(uname -s)" = Darwin ] || echo "Note: the mod talks to Spotify through macOS. On this system it shows that it can't."
if [ $was_there = 1 ]; then
  echo "Updated the Spotify mod. Herdr reloads it by itself."
elif running; then
  # Herdr picks a new mod folder up within a second: until it has, it doesn't know the name.
  i=0
  until "$app" do mod.open --name spotify >/dev/null 2>&1; do
    i=$((i + 1)); [ $i -lt 20 ] || { echo "Installed, but Herdr didn't open it: press ⌥⌘P, or run: herdr-app do mod.open --name spotify"; exit 0; }
    sleep 0.5
  done
  echo "Installed. The player is open in Herdr: its ⋯ picks where it shows (status bar, tab bar, a sidebar, or floating)."
  echo "The first time it reads Spotify (with Spotify open), macOS asks whether Herdr may control Spotify: say OK."
else
  echo "Installed. With Herdr open, press ⌥⌘P (or run: herdr-app do mod.open --name spotify)."
fi

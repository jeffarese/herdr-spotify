# The README's pictures

[preview.png](../../preview.png) and the pictures in [docs/media](../media) show the real mod in
the real Herdr app, on a showcase stage (`herdr-showcase`, a private kit): a second Herdr app
with its own home and herdr-cores, a set of mods installed, a cockpit layout, and a made-up world
around them (the spaces `shop`, `api`, `web`, `docs` and `search`, a Mac Studio called `studio`,
pull requests, servers). No Spotify runs to make them, and no account, playlist or listening
history is in them.

**Real:** the Herdr app, herdr-core, this repository's mod, and the songs, with their names,
artists, albums, lengths and cover art (Apple's public catalogue artwork, from its image server).

**Synthetic:**

- **Spotify.** The stage has no Spotify. Its `osascript` is a stand-in,
  [standin/osascript](standin/osascript), that answers the mod's helper the way the real helper
  answers from Spotify: it plays a queue of five songs (Heat Waves, Midnight City, Lisztomania,
  Time (You and I), Get Lucky) on the real clock, so a song moves on and ends by itself, and every
  button works. Its `wait` sleeps until something changes, like the real one. Every other use of
  `osascript` goes to the real one, and so does the helper's `art` (it only downloads a cover and
  reads its colors). The state is a file, `$SC_STAGE/run/spotify.json`.
- **Track ids.** `spotify:track:demo1midnightcity` and so on: made up, so the **Copy link** in the
  pictures leads nowhere.
- **Everything around the player:** agents that draw Claude Code's and Codex's screens, pull
  requests, servers that bind nothing.

Your own Spotify is not read or touched: the stand-in is only on the stage's `PATH`, and the
stage has its own `HOME`.

## Where each picture comes from

All four come from [showcase-shots.sh](showcase-shots.sh), on a stage whose hook is
[showcase.sh](showcase.sh). The hook installs the mod from this working tree and opens it the
way a person does the first time (`mod.open`): that puts the chip in the status bar and opens the
player window. Before the first picture the stage's toast stack is moved to the middle of the
right edge, as if dragged there: in its corner it covers the end of the status bar.

| Picture | Scene |
| --- | --- |
| `preview.png` | Midnight City playing, the player window open over the cockpit and the chip in the status bar. The rest of the window is dimmed to 0.45 brightness (as the kit's `shoot.sh --dim` does) around the two |
| `docs/media/places.png` | the player added to the left sidebar (a row) and the right sidebar (a card) with [place.mjs](place.mjs) (the mod's own placement code), beside the status bar's chip, and floating, moved to the top centre as if dragged there (its first spot, the bottom left, is where the left sidebar's row is). The cockpit hides its tab bar, so that place isn't offered |
| `docs/media/menu.png` | the menu in a floating block of its own at the top centre (in the app it opens from a right-click on any copy, or the player's `⋯`), cut out of a picture of the window |
| `docs/media/demo.gif` | one `shoot.sh --burst`, with the presses beside it: `spotify.next`, `spotify.panel` (the window), `spotify.toggle` twice, `spotify.louder`, `spotify.next`, `spotify.panel`. Each frame lasts as long as it was on screen; the pictures taken after the last press has settled are left out. The film is cut down to the player's window and the end of the status bar |

Every press is the mod's own key command, not a pointer.

## Take them again

```sh
sh docs/demo/showcase-shots.sh
```

It needs the showcase kit beside this repository (`SHOWCASE_KIT` points elsewhere), `ffmpeg`,
and a `python3` with Pillow (`PIL_PYTHON` picks one). The kit waits until nobody has touched the
keyboard or mouse for a minute before each picture, so a run takes some minutes.

# herdr-spotify

A mod for the [Herdr](https://herdr.dev) desktop app: what Spotify is playing, with its cover,
its time and the buttons, wherever it fits in your layout. A chip in the status bar or the tab
bar, a row or a card in a sidebar, a small player floating over the window, and a full player in
a window of its own, one key away.

![The Herdr window with the Spotify player's window open over the middle and the rest of the window dimmed. The player's head reads Hurry Up, We're Dreaming, with a ⋯ menu and a close button; under it the album's cover, large; Midnight City by M83, with three small bars beside the song's name; a seek slider at 0:22 with -3:41 left; shuffle, previous, a round pink pause button, next and repeat; a volume slider at 70; and a foot with Open Spotify, Copy link and the key ⌥⌘P. The pink comes from the cover. At the end of the status bar, also lit, the chip: the cover, Midnight City, M83, previous, pause and next. Behind, dimmed: the Sessions sidebar on the left, Claude Code in the middle, pull requests, stats and running servers on the right, and two notifications at the right edge. The sessions are made up](preview.png)

*Around it: the [Sessions sidebar](https://github.com/jeffarese/herdr-agents-sidebar) on the left, a pane header with the model and limits over Claude Code, [pull requests](https://github.com/jeffarese/herdr-prs) and [stats](https://github.com/jeffarese/herdr-stats-mod) on the right with what's running, and two notifications at the right edge. Every session in it is made up.*

Music runs all day beside the terminals, and the one thing you want from it is a glance and a
press: **what is this song, and skip it.** Not a trip to another app, not a window that hides
your work.

<p align="center"><img src="docs/media/demo.gif" width="800" alt="The middle of the Herdr window, with the chip at the end of the status bar playing Midnight City by M83. A press on next: Lisztomania by Phoenix, its cover in the chip and the line under it starting again. The player window opens over the terminal with the Wolfgang Amadeus Phoenix cover, its buttons pink. Pause: the round button shows play; play again. The volume goes up to 80%, and the chip says Volume 80% in the artist's place. Next: Time (You and I) by Khruangbin, and the pink turns salmon, from its cover. The window closes. The sessions behind are made up."></p>

## Highlights

- **Wherever it fits.** The status bar, the tab bar, either sidebar, or floating over the
  window, picked from a menu inside the mod, several at once if you like. Each copy measures its
  room: cover, song, artist and three buttons where there is room; the song and play; play
  alone; the cover alone.
- **A real player, one key away.** ⌥⌘P opens a window with the cover large, a seek slider, the
  times, shuffle, previous, play, next, repeat, and the volume. It takes the keyboard: space,
  arrows, `n`, `p`, `s`, `r`, `esc`.
- **The cover's color.** The progress, the play button and the player's backdrop take the main
  color of the cover, made light enough for a dark theme and dark enough for a light one. Grey
  covers keep your theme's accent. One click in the menu turns it off.
- **Drawn by the GPU, not by a timer.** The song's progress line is one native transition from
  where the song is to where it ends, so nothing in the mod runs while it moves. The bars that
  dance beside a playing song are a native loop, the player's backdrop a natively painted
  gradient. The times move once a second only where they are shown.
- **Costs nothing while nothing changes.** One helper sleeps on Spotify's own "something
  changed" notification and wakes when a song changes, starts or stops, however many copies are
  on screen. A heartbeat every 15 s while a song plays in front (a minute otherwise) catches what
  Spotify doesn't announce, like a seek made in Spotify.
- **Presses show at once.** Play, pause, skip, seek and the volume change on screen before
  Spotify has answered, and Spotify's answer replaces them.
- **Out of the way when there is no music.** With Spotify closed a placed player gives its room
  back (its block folds to a pixel) and takes it again when Spotify opens. The menu turns that
  off: then play opens Spotify in the background and picks up where it left off.

## What you need

- The Herdr app (tested with 0.1.16) on **macOS**, and `python3` for the installer.
- The Spotify desktop app. No account linking, no Spotify developer key, no sign-in: the mod
  talks to the app on your Mac, as the media keys do.
- The first time the mod reads Spotify (as soon as it shows, with Spotify open), macOS asks whether Herdr may control Spotify. Say OK. (It is under
  System Settings › Privacy & Security › Automation › Herdr › Spotify if you said no.)

On Linux and Windows the mod installs but only says that it needs macOS.

## Install

```sh
curl -fsSL https://raw.githubusercontent.com/jeffarese/herdr-spotify/main/install.sh | sh
```

Or from a clone: `git clone https://github.com/jeffarese/herdr-spotify && cd herdr-spotify && ./install.sh`.

It copies `mods/spotify` into `~/.config/herdr-app/mods`, checks it with `herdr-app check`,
binds **⌥⌘P** to the player (unless that key is already yours), and opens the player. On a
layout of your own that first opening also puts a chip at the end of your status bar; the
player's `⋯` moves it or adds more places. Run it again to update.

Or ask your agent, in a terminal inside Herdr:

> Add the Herdr mod at github.com/jeffarese/herdr-spotify

## Where it shows

The first time the mod is opened it puts a chip at the end of the status bar (in a layout without
one: the right sidebar, else floating). It does that once: take it out and it stays out. The menu
(`⋯` in the player, or a right-click on any copy) lists the places your layout has room for.
Each is a toggle.

<p align="center"><img src="docs/media/menu.png" width="290" alt="The menu. Under Show the player in: Status bar, Left sidebar and Right sidebar are checked, Floating is not, and Tab bar is greyed out because this layout hides its tab bar. Under In a sidebar: A row and A card are both checked, since the left sidebar has a row and the right one a card. Then Color from the cover and Hide while Spotify is closed, checked, and Tell me when the song changes, not. Last, Open the player with its key, ⌥⌘P, and Open Spotify."></p>

| Place | What you get |
| --- | --- |
| **Status bar** | A 320 px chip at the end of the status bar: the cover, the song and the artist, previous, play, next, and the song's progress as a line along the bar's foot. It joins a row another mod already made there (the VPN switch, say) instead of wrapping it again. A layout without a status bar gets a 28 px line under the terminals. |
| **Tab bar** | The same chip at the end of the tab bar, which is the title bar in layouts that draw their own; the bar under it still moves the window. Not offered where the layout hides the tab bar. |
| **Left sidebar**, **Right sidebar** | A 64 px row at the bottom of the sidebar, above its footer: the cover, the song over the artist, previous, play and next, the line under them. Or, under **In a sidebar › A card**, a 172 px card: a larger cover, the album, a seek bar you can click, the times and every button. Folded to a rail it is the cover alone. It never makes a sidebar of its own. |
| **Floating** | A 300 px player in a small frame over the window, at the bottom left to begin with (the bottom right is where notifications stack). Drag it to any edge; Herdr remembers the spot. |

![The Herdr window with the player in four places at once, all playing Midnight City by M83: a small floating player at the top centre, over the pane header, with the cover, the song, previous, a pink pause button and next; a row at the bottom of the left sidebar with the same; a card at the bottom of the right sidebar with a larger cover, the album, the line at 1:29 with 2:34 left, and shuffle, previous, pause, next and repeat; and the chip at the end of the status bar. Two notifications sit at the right edge. The sessions are made up.](docs/media/places.png)

Everywhere, a click opens the player window, a right-click the menu, and the scroll wheel turns
the volume (it says `Volume 60%` in the artist's place while you turn).

Herdr's own layouts are read-only, so on one of them nothing is placed by itself: your first pick
in the menu makes a personal copy (`main-spotify`) and switches to it, and the menu says so
before you click.

A block you write into a layout by hand works too: `{ "type": "block", "content": { "mod":
"spotify" } }` anywhere draws the chip under 36 px of height, the row up to 140 px, the card
above.

## The player

**⌥⌘P**, or a click on any copy. Again closes it.

| Key | Does |
| --- | --- |
| `space` | play or pause |
| `←` `→` | back or forward 10 s |
| `↑` `↓` | volume up or down 10% |
| `n` `p` | next or previous song |
| `s` `r` | shuffle or repeat on or off |
| `esc` | close |

Its foot has **Open Spotify** and **Copy link** (the song's `open.spotify.com` link). With no
song to show, it says why and offers the one thing to do: open Spotify, allow Herdr in System
Settings, get Spotify, or try again.

## Settings

In the menu, each a toggle shared by every copy:

- **Color from the cover** (on): the cover's color, or your theme's accent.
- **Hide while Spotify is closed** (on): placed copies give their room back.
- **Tell me when the song changes** (off): a notification with each new song while Herdr is in
  front, not for songs you skipped to yourself. A click on it opens the player.

## Keys

The installer binds one key. More are there for the binding, in
`~/.config/herdr-app/keys.json`:

```json
{ "global": {
    "cmd-alt-p": "mod.open:spotify",
    "f8": "spotify:toggle",
    "f9": "spotify:next",
    "f7": "spotify:previous"
} }
```

| Action | Does |
| --- | --- |
| `mod.open:spotify` | opens or closes the player; works with the mod placed nowhere |
| `spotify:toggle` | play or pause (opens Spotify if it is closed) |
| `spotify:next`, `spotify:previous` | the next or the previous song |
| `spotify:louder`, `spotify:quieter` | volume up or down 10% |
| `spotify:panel` | opens or closes the player |
| `spotify:menu` | opens the menu of places |

All but the first reach the mod only while a copy of it is on screen: that is how Herdr delivers
a mod's own commands.

## How it works

- **The helper.** `mods/spotify/macos.jxa`, a JavaScript for Automation script run with
  `osascript`, asks Spotify for its state (song, position, volume, shuffle, repeat) and sends it
  the buttons, all through Spotify's own AppleScript dictionary. It prints one line of JSON.
- **Listening.** One copy at a time runs the helper's `wait`: it sleeps on Spotify's
  `PlaybackStateChanged` notification (and on Spotify starting or quitting) for up to 50 s, then
  answers. The other copies hear the news through a shared feed. When that copy closes, another
  takes over.
- **Drawing.** Every copy draws from the same summary. The progress line is drawn twice per
  change: at where the song is, then, a frame later, at its end with a linear transition as long
  as what is left of the song. GPUI animates it; the mod does nothing until the next change.
- **The cover.** Fetched once per album from Spotify's image server into
  `~/.config/herdr-app/data/spotify/art` (the 60 newest are kept), and read at 12 × 12 pixels for
  its main color.

## Privacy and what it touches

- **Runs programs:** `osascript` with the mod's helper, and `open -b com.spotify.client` (Open
  Spotify). Nothing else.
- **Talks to Spotify the app,** never to Spotify's servers on your behalf: no account, no token,
  no Web API. What you listen to stays on your Mac, except as Spotify itself reports it.
- **Network:** the cover image, downloaded from the address Spotify gives for it
  (`i.scdn.co`), once per album.
- **Writes:** the covers, under `~/.config/herdr-app/data/spotify`; the clipboard, only when you
  press Copy link; your layout, only when you pick a place in the menu; and three settings in
  Herdr's shared state.
- **Shows:** a notification with the song's name, only if you turn that on.

## Remove

```sh
./install.sh --remove
```

It takes the player out of every personal layout (keeping the old file as
`<layout>.json.before-spotify`), removes the ⌥⌘P binding if it's still the mod's, and deletes the
mod and its covers. Spotify is not touched: the music keeps playing.

## Troubleshooting

- **Nothing shows after installing.** You are on one of Herdr's own layouts, where the player
  isn't placed by itself: press ⌥⌘P and pick a place under `⋯`.
- **"Allow Herdr to control Spotify".** macOS asked once and was told no. System Settings ›
  Privacy & Security › Automation › Herdr: turn on Spotify. The player's button opens that page.
- **The chip went away.** Spotify is closed and **Hide while Spotify is closed** is on: it comes
  back when Spotify opens. Turn the setting off to keep a play button there.
- **A seek made in Spotify shows late.** Spotify doesn't announce seeks; the heartbeat finds them
  within 15 s, or at once when you press anything.
- **⌥⌘P does nothing.** The installer leaves a key that's already bound alone and says so. Bind
  another: `"global": { "<key>": "mod.open:spotify" }`.

## Develop

```sh
npm test                                  # model, feed, placement, views, installer, the demo's stand-in (node, no Herdr needed)
sh docs/demo/showcase-shots.sh            # take the README's pictures again, on the showcase stage
```

The mod is plain ES modules against Herdr's `gpui-kit`, `gpui-base` and `herdr` APIs; the tests
run the real views and handlers against a recording stub of all three. [RECIPE.md](RECIPE.md)
describes every view to the pixel, for whoever rebuilds or adapts it. [docs/demo](docs/demo)
explains how the pictures are made with no Spotify and no account in them. Changes are in
[CHANGELOG.md](CHANGELOG.md).

## Works well with

The pictures above are one Herdr window with these mods running together:

- [Sessions sidebar](https://github.com/jeffarese/herdr-agents-sidebar): every agent and shell on all your machines in one sidebar, with sub-agents and background work.
- [Pull requests](https://github.com/jeffarese/herdr-prs): your pull requests and the state of their checks, in a sidebar.
- [Stats](https://github.com/jeffarese/herdr-stats-mod): CPU, memory, GPU, network and temperatures beside your terminals, and which agent is using them.
- [Quick switcher](https://github.com/jeffarese/herdr-bar-mod): ⌘K to any agent, tab, pane or space on every machine.
- [Mod hub](https://github.com/jeffarese/herdr-mod-hub): browse the gallery, read a mod's code before installing it, and manage your mods.
- [Outside](https://github.com/jeffarese/herdr-outside): the agents and terminals herdr-core runs outside your spaces.

## Credits

The icons are from [Lucide](https://lucide.dev) (ISC licence), some filled for the play buttons.
The songs in the pictures are real; their covers come from Apple's public catalogue artwork. This
project is not affiliated with Spotify; Spotify is a trademark of Spotify AB.

MIT licence: see [LICENSE](LICENSE).

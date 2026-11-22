# Spotify

What Spotify plays, with its cover, its time and the buttons, in whichever part of the window the
person picks, and a full player in a window of its own one key away.

![Spotify](preview.png)

## What you see

Every color comes from `theme()`, except the **accent**: with **Color from the cover** on and a
cover with a color of its own, it is that color (see below); otherwise the theme's `accent`. The
accent fills the progress, the play disc and the playing bars; the play glyph on it is
`background` (or `accent_foreground` without a cover color). Words: the song `foreground`
(`muted` when paused), the artist `dim`, a state that asks for something `ansi3` (amber, macOS
said no) or `ansi1` (red, an error).

- **Cover.** `image()` of the cover file, rounded: 18 px radius 4 in the chip, 38 px radius 6 in
  a row and floating, 64 px radius 8 in a card, 30 px radius 6 on a rail, 300 px radius 10 in the
  window. Without one (first load, a local file, an ad), a tile of `foreground` at 8% with a
  music note in `dim`; while macOS refuses, a shield in amber on amber at 16%.
- **Bars.** Three bars, `size / 5` wide with `size / 8` between, rounded, in the accent. While
  playing each runs a native `loop` on its height (30–100%, 20–80%, 40–95% of the size; 820,
  1040 and 700 ms; ease-in-out). Paused, they rest at 50, 80 and 60% in `dim`.
- **Line.** A track (`foreground` at 5–10%) and a fill in the accent, 2 px tall in bars and
  rows, 4 px with radius 2 in a seek bar. Drawn in two steps per change: at where the song is,
  then 32 ms later at the full width with a linear `transition` as long as the time left. A new
  song, a seek, a pause, a new size or a tint change gives the fill a new id, so it starts from
  where the song is instead of sliding back.
- **Buttons.** Icons are 24-unit Lucide glyphs; previous, play, pause and next are filled.
  Icon buttons are square, radius a quarter of their size, `muted`, `foreground` and `hover`
  behind on hover; a switched-on toggle (shuffle, repeat) is in the accent with a 3 px dot
  under its glyph. The **play disc** is round, in the accent, the glyph at 40% of it and nudged
  right when it is a triangle; without controls it is `foreground` at 15%. Every button stops
  its click from reaching what is under it (a bar that drags the window, a chip that opens the
  player).
- **Chip** (status bar, tab bar; any block under 36 px tall): one 22 px line, 5 px padding, 7 px
  gaps, radius 6, `hover` behind it: the cover, the playing bars, the song (12 px) and the artist
  (11.5 px `dim`), previous, play, next (20 px buttons, 12 px glyphs). It lets go of what doesn't
  fit: under 240 px previous, next, the bars and the artist; under 150 px the song; under 84 px
  play; under 34 px the cover, for the bars alone. In a bar the block is 320 px wide on
  `chrome` (in the status bar with a `border` line on top), the chip filling it less 6 px a side,
  and the line runs along the block's foot under the chip.
- **Row** (a sidebar, under 140 px tall): the block on `chrome` with a `border` line on top;
  inside, 8 px in, a 50 px row, radius 8, `hover` behind: the cover, the bars and the song
  (12.5 px) over the artist (11 px `dim`), and at 250 px wide and up previous and next (24 px)
  around a 30 px play disc; under that only the disc. The line runs the block's whole width at its
  foot. Narrower than 150 px (the sidebar folded to a rail): the 30 px cover alone, centred, with
  the bars under it.
- **Card** (a sidebar, 140 px tall and up; the menu makes it 172): 12 px padding, 8 px gaps. A
  head (click: the player) with the 64 px cover, the bars and the song (13.5 px semibold), the
  artist (12 px `muted`) and the album (11 px `dim`); a 14 px seek bar (click anywhere on it to go
  there); the elapsed and remaining times (10.5 px, the terminal font, `dim`); and shuffle,
  previous, the 34 px play disc, next, repeat.
- **Floating** (300 px wide): the row's line of cover, words and buttons (46 px tall, all three
  buttons always), the line under it inset 6 px.
- **Window** (340 px wide, as tall as its content, about 618 px with a song): on `popover`, with
  a natively painted gradient behind everything from the cover's **wash** at the top to
  `popover` at 62% of the height. A 40 px head: the album (11.5 px `dim`; `Spotify` without
  one), `⋯` and `×` (26 px buttons). The 300 px cover. The bars and the song (17 px semibold) over
  the artist (13 px `muted`). A seek slider (gpui-base's `Slider`: a 4 px track at
  `foreground` 14%, the fill in the accent, a 12 px `foreground` thumb) over the times. The
  controls spread across the width with a 52 px play disc. A volume row: mute (its icon follows
  the level: off, low under 50, full), a slider (fill `foreground` at 75%), the level. A 44 px
  foot with a `border` line at 8%: **Open Spotify**, **Copy link** (28 px text buttons) and the
  key that opens the window. With no song the controls give way to a sentence and the one button
  that helps (a button in the accent): Open Spotify, Open System Settings, Get Spotify,
  Try again.
- **Menu** (popup, 290 wide): "Show the player in" and five 29 px items with an icon and a check
  (Status bar, Tab bar, Left sidebar, Right sidebar, Floating; a place the layout has no room
  for is `dim` with the reason as its tooltip); "In a sidebar": A row, A card (ticked as the
  layout shows them, both with a row on one side and a card on the other); then Color from
  the cover, Hide while Spotify is closed, Tell me when the song changes; then Open the player
  with its key, and Open Spotify. On one of Herdr's own layouts a 44 px note says the first pick
  makes a copy.

### The cover's color

The helper draws the cover into 12 × 12 pixels. Pixels that are near grey (saturation under
22%), near black (lightness under 12%) or near white (over 92%) are skipped; the rest go into 15
hue bins of 24°, each pixel weighted by how vivid it is (saturation, less the further its
lightness is from the middle). The heaviest bin wins if it holds at least 4% of the pixels (and
4 at least): its hue (averaged as an angle), saturation and lightness, weighted the same way.
The accent is that hue at a saturation of 45–85%, and a lightness of 58–70% on a dark theme or
34–44% on a light one. The wash is the hue at 17% lightness (90% on a light theme) and about
half the saturation. Otherwise: no cover color, and the theme's accent.

## How it behaves

- **States.** Playing and paused: the song over the artist. A press shows at once what it asked
  for (paused, playing, a new position, a volume, shuffle or repeat) for up to 2.5 s or until
  Spotify agrees. Closed: `Spotify` over `Not open`, with play, which opens Spotify in the
  background and plays; placed copies give their room back unless **Hide while Spotify is
  closed** is off. Spotify open with nothing loaded: `Nothing playing`. Not installed: `Not
  installed`, no buttons, the room given back, and the window offers Get Spotify. macOS refusing
  (error -1743): `Allow Herdr to control Spotify` in amber, and a press brings a notification
  that says where to allow it. The helper failing: `Spotify didn't answer` in red, the reason in
  the tooltip. Not macOS: `Works on macOS`. An ad: `Advertisement`, no link. A podcast episode:
  its show in the artist's place.
- **Places.** The menu adds or removes a place in the current layout, through the mod's own
  placement code: in the status bar or the tab bar the bar is wrapped in a row with the chip at
  its end (a row another mod made for a chip of its own is joined instead), and unwrapped again
  when the chip goes, the bar back exactly as it was. In a sidebar the row or card goes at the
  bottom, above a footer, inside the column of Herdr's lists if there is one. Floating starts at
  the bottom left, clear of a notification stack in the bottom right. The first opening of the mod places the chip once (status bar, else right
  sidebar, else floating), never on Herdr's own layouts, where the menu makes a personal copy
  first.
- **Giving the room back.** A placed copy with nothing to show resizes its block to 1 px
  (`layout.resize`), and back to its size (320, 64 or 172 px) when there is something.
- **Clicks.** A click on any placed copy opens the window, again closes it; a right-click opens
  the menu; the wheel changes the volume 5% a notch (a trackpad: by distance), one command a
  moment after the wheel stops, saying `Volume 60%` in the artist's place meanwhile.
- **The window** takes the keyboard: space plays or pauses, ←/→ go back or forward 10 s, ↑/↓
  change the volume 10%, `n`/`p` next and previous, `s` shuffle, `r` repeat, `esc` closes. Its
  sliders show where you drag and send the seek or the volume when you let go.
- **Notifications** (off by default): a new song while Herdr is in front and nothing was pressed
  in the last 4 s, with the song as the title and the artist and album as the body; its action
  opens the window.

## How it gets its data

- **The helper**, `macos.jxa`, run as `osascript -l JavaScript macos.jxa <command>`, prints one
  line of JSON. `state` reads Spotify's player state, position, volume, shuffle, repeat and the
  current track (id, name, artist, album, duration, artwork address) with Spotify's AppleScript
  dictionary; without Spotify running it reports that, and whether it is installed at all, and it
  never starts Spotify. `playpause`, `next`, `previous`, `seek <s>`, `volume <0-100>`, `shuffle
  <bool>`, `repeat <bool>` act and then read until the change shows. `launch` opens Spotify in the
  background and plays. `art <url> <file>` downloads a cover once and returns its 12 × 12 pixels.
  `copy <text>` puts text on the clipboard.
- **Waiting.** `wait <s>` registers for the `com.spotify.client.PlaybackStateChanged`
  distributed notification and for Spotify launching or quitting, runs the run loop for up to
  `s` seconds, and answers with the state. One copy of the mod holds a lease (65 s, renewed with
  each wait, released when it closes) and keeps a wait running; every other copy wakes from the
  shared feed.
- **Heartbeat.** Every 5 s each copy checks how old the last answer is, and the first to find it
  older than 15 s (a song playing, Herdr in front) or 60 s (otherwise) asks again, for all of
  them. A song that should have ended with no word of the next is asked about at once. Answers
  that come back out of order are dropped.
- **Times.** The position is the last answer's plus the time since (while playing), so the
  times move by themselves: once a second, and only in a card or the window.
- **Covers** go to `<Herdr home>/data/spotify/art/<hash of the address>.jpg`; the 60 newest are
  kept.

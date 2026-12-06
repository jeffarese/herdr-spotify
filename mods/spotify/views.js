// Every way the player can look. Each view takes `ui` (the summary `m`, the room it has, the
// colors, what clicks do) and returns elements; main.js decides which one a copy is.
//
// The same few things everywhere, as far as the room allows: the cover, the song and who
// sings it, play or pause, and a line that fills as the song goes. The line fills natively:
// render says where it is and how long the rest takes, and GPUI moves it, so a playing song
// costs the script nothing between changes. Bigger looks add the rest of the buttons, the
// times, seeking and the volume.

import { div, svg, image, PathBuilder, Background } from "gpui-kit";
import { h_flex, v_flex, Slider, SliderTrack, SliderIndicator, SliderThumb } from "gpui-base";
import { clock } from "./model.js";
import { SPOTS } from "./placement.js";

const ICON = (name) => `mods/spotify/${name}.svg`;

/** A theme color with an opacity, for `#rrggbb` and `#rrggbbaa` alike. */
export function alpha(color, a) {
  if (typeof color !== "string" || !/^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(color)) return color;
  const own = color.length === 9 ? parseInt(color.slice(7), 16) / 255 : 1;
  const v = Math.round(Math.min(1, Math.max(0, a * own)) * 255);
  return color.slice(0, 7) + v.toString(16).padStart(2, "0");
}

/** Ink that reads on a solid fill: near-black on a light fill, white on a dark one. A theme's own
 *  colors can't be trusted for this: a glass theme's `background` is fully transparent. */
export function inkOn(fill, dark = "#111111", light = "#ffffff") {
  if (typeof fill !== "string" || !/^#[0-9a-f]{6}/i.test(fill)) return light;
  const lin = (i) => {
    const c = parseInt(fill.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  const lum = 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5);
  // Whichever contrasts more (WCAG): black wins above a luminance of about 0.18.
  return (lum + 0.05) / 0.05 > 1.05 / (lum + 0.05) ? dark : light;
}

// A press on a control is the control's: it neither drags a window nor opens the player.
const own = (el, onClick) =>
  el
    .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
    .on_click((e, cx) => {
      cx.stop_propagation();
      onClick(cx, e);
    });

/** Words for a state that asks for something, in the colors of the other mods. */
function toneOf(ui) {
  const { t, m } = ui;
  if (m.kind === "denied") return t.ansi3 ?? t.blocked;
  if (m.kind === "error") return t.ansi1 ?? t.blocked;
  return null;
}

// ---------------------------------------------------------------------------
// Pieces

/** The cover, or a note in its place while there is none (a local file, an ad, the first load). */
export function cover(ui, size, radius) {
  const { t, m } = ui;
  if (m.art) return image(m.art).size(size).flex_none().rounded(radius);
  const tone = toneOf(ui);
  return div()
    .size(size)
    .flex_none()
    .rounded(radius)
    .bg(alpha(tone ?? t.foreground, tone ? 0.16 : 0.08))
    .flex()
    .items_center()
    .justify_center()
    .text_color(tone ?? t.dim)
    .child(svg(ICON(m.kind === "denied" ? "settings-shield" : "music")).size(Math.max(8, Math.round(size * 0.46))));
}

/** Three bars that dance while the song plays (natively), and stand still when it doesn't. */
export function bars(ui, id, size, color) {
  const playing = ui.m.playing;
  const w = Math.max(2, Math.round(size / 5));
  const gap = Math.max(1, Math.round(size / 8));
  const SPEC = [
    [0.3, 1, 820, 0.5],
    [0.2, 0.8, 1040, 0.8],
    [0.4, 0.95, 700, 0.6],
  ];
  return h_flex()
    .h(size)
    .w(3 * w + 2 * gap)
    .flex_none()
    .items_end()
    .gap(gap)
    .children(
      SPEC.map(([lo, hi, period, rest], i) =>
        div()
          .id(`${id}-${i}`)
          .w(w)
          .h(Math.round(size * (playing ? hi : rest)))
          .rounded(w / 2)
          .bg(color)
          .when(playing, (el) => el.loop("height", { from: size * lo, to: size * hi, period, easing: "ease-in-out" })),
      ),
    );
}

/**
 * The line that fills as the song plays: `width` px wide. It is drawn twice per change (`step`
 * 0 where the song is, then 1 at the end over the time left) and GPUI animates between them.
 * A new `rev` (a new song, a seek, a pause) is a new line, so it never slides back.
 */
export function progress(ui, id, width, { h = 2, round = 1, track } = {}) {
  const { t, m } = ui;
  const W = Math.max(0, Math.round(width));
  const at = Math.round(W * (ui.scrubFrac ?? m.frac));
  const running = m.playing && ui.step === 1 && m.remaining > 0 && ui.scrubFrac === undefined;
  return div()
    .w(W)
    .h(h)
    .flex_none()
    .rounded(round)
    .bg(track ?? alpha(t.foreground, 0.1))
    .child(
      div()
        .id(`${id}-${ui.rev}`)
        .h(h)
        .rounded(round)
        .bg(ui.accent)
        .w(running ? W : at)
        .transition("width", running ? { duration: Math.max(1, Math.round(ui.runFor ?? m.remaining)), easing: "linear" } : 1),
    );
}

export function iconButton(ui, id, icon, tip, onClick, { size = 24, glyph = 14, active = false, dead = false, color = null } = {}) {
  const { t } = ui;
  const ink = color ?? (active ? ui.accent : t.muted);
  return own(
    div()
      .id(id)
      .size(size)
      .flex_none()
      .rounded(Math.round(size / 4))
      .flex()
      .items_center()
      .justify_center()
      .relative()
      .text_color(ink)
      .role("button")
      .accessibility_label(tip)
      .tooltip(tip)
      .when(dead, (el) => el.opacity(0.4))
      .when(!dead, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover).text_color(active ? ui.accent : t.foreground)))
      .child(svg(ICON(icon)).size(glyph))
      // A switched-on toggle gets a dot under its glyph, as in Spotify.
      .when(active, (el) => el.child(div().absolute().bottom(Math.max(1, Math.round(size / 10))).size(3).rounded(2).bg(ui.accent))),
    dead ? () => {} : onClick,
  );
}

function playTip(m) {
  if (m.kind === "closed") return "Open Spotify and play";
  return m.playing ? "Pause" : "Play";
}

/** Play or pause. `filled`: a disc in the accent color, for the card and the window. */
export function playButton(ui, id, size, { filled = false } = {}) {
  const { t, m } = ui;
  const icon = m.playing ? "pause" : "play";
  const glyph = Math.round(size * (filled ? 0.4 : 0.62));
  const dead = !m.controls;
  if (!filled) return iconButton(ui, id, icon, playTip(m), (cx) => ui.act.toggle(cx), { size, glyph, dead, color: t.foreground });
  return own(
    div()
      .id(id)
      .size(size)
      .flex_none()
      .rounded(size / 2)
      .flex()
      .items_center()
      .justify_center()
      .bg(dead ? alpha(t.foreground, 0.15) : ui.accent)
      .text_color(ui.onAccent)
      .role("button")
      .accessibility_label(playTip(m))
      .tooltip(playTip(m))
      .when(!dead, (el) => el.cursor_pointer().hover((s) => s.opacity(0.88)))
      // The triangle's weight sits left of its box: nudge it to look centred.
      .child(svg(ICON(icon)).size(glyph).when(!m.playing, (el) => el.ml(Math.max(1, Math.round(size / 24))))),
    dead ? () => {} : (cx) => ui.act.toggle(cx),
  );
}

const fullTip = (m) => m.tip || [m.title, m.artist].filter(Boolean).join(" · ");

// What every placed copy answers to: a click opens the player, a right-click the menu, the
// wheel the volume.
const clickable = (el, ui) =>
  el
    .cursor_pointer()
    .on_click((_e, cx) => ui.act.panel(cx))
    .on_mouse_down("right", (_e, cx) => {
      cx.stop_propagation();
      ui.act.menu(cx);
    })
    .on_scroll_wheel((e, cx) => ui.act.scroll(e, cx));

// The two lines of words: the song, and who sings it (or what a state asks for).
function words(ui) {
  const { m } = ui;
  if (ui.flash) return { title: m.title, sub: ui.flash };
  return { title: m.title, sub: m.artist };
}

// ---------------------------------------------------------------------------
// The chip: one line, for the status bar, the tab bar and any block under 36 px tall. What
// doesn't fit goes in this order: prev and next, the artist, the song, play.

export const CHIP = { full: 240, words: 150, play: 84, cover: 34 };

function chip(ui, width) {
  const { t, m } = ui;
  const w = words(ui);
  const tone = toneOf(ui);
  const quiet = !m.playing;
  const kids = [];
  if (width >= CHIP.cover) kids.push(cover(ui, 18, 4));
  else kids.push(bars(ui, "chip-bars", 11, m.playing ? ui.accent : t.dim));
  if (width >= CHIP.words) {
    const text = h_flex().flex_1().min_w(0).gap(6).items_center();
    if (m.playing && width >= CHIP.full) text.child(bars(ui, "chip-bars", 10, ui.accent));
    text.child(div().min_w(0).flex_shrink(1).truncate().text_size(12).text_color(tone ?? (quiet ? t.muted : t.foreground)).child(w.title));
    if (width >= CHIP.full && w.sub) text.child(div().min_w(0).flex_shrink(1).truncate().text_size(11.5).text_color(ui.flash ? t.muted : t.dim).child(w.sub));
    kids.push(text);
  } else {
    kids.push(div().flex_1());
  }
  if (m.controls && width >= CHIP.full) kids.push(iconButton(ui, "chip-prev", "prev", "Previous", (cx) => ui.act.prev(cx), { size: 20, glyph: 12 }));
  if (m.controls && width >= CHIP.play) kids.push(playButton(ui, "chip-play", 20));
  if (m.controls && width >= CHIP.full) kids.push(iconButton(ui, "chip-next", "next", "Next", (cx) => ui.act.next(cx), { size: 20, glyph: 12 }));
  return clickable(
    h_flex()
      .id("chip")
      .w(width)
      .h(22)
      .px(5)
      .gap(width >= CHIP.words ? 7 : 4)
      .flex_none()
      .items_center()
      .rounded(6)
      .hover((s) => s.bg(t.hover))
      .role("button")
      .accessibility_label(`${fullTip(m)}. Open the player`)
      .tooltip(fullTip(m))
      .children(kids),
    ui,
  );
}

/** In a bar: the chip filling the block, and the song's line along the block's foot. */
export function strip(ui) {
  const { t, m } = ui;
  const inner = Math.max(0, ui.width - 12);
  return v_flex()
    .id("root")
    .size_full()
    .relative()
    .bg(t.chrome)
    .when(ui.spot === "status", (el) => el.border_t(1).border_color(t.border))
    .justify_center()
    .on_size_change((size, cx) => ui.act.resized(size, cx))
    .child(h_flex().w_full().px(6).items_center().child(chip(ui, inner)))
    .when(m.duration > 0, (el) => el.child(div().absolute().left(6).bottom(0).child(progress(ui, "strip-line", inner, { track: alpha(t.foreground, 0.06) }))));
}

/** Nothing to show (Spotify closed or missing, with "hide" on): the block's paint and nothing in it. */
export function blank(ui) {
  const { t } = ui;
  return h_flex()
    .id("root")
    .size_full()
    .bg(t.chrome)
    .when(ui.spot === "status", (el) => el.border_t(1).border_color(t.border))
    .when(ui.spot === "left" || ui.spot === "right", (el) => el.border_t(1).border_color(t.border))
    .on_size_change((size, cx) => ui.act.resized(size, cx));
}

// ---------------------------------------------------------------------------
// In a sidebar: a row like the rows of Herdr's own lists, or with the height for it a card
// with every button. Folded to a rail, the cover alone.

export const RAIL_UNDER = 150;
export const CARD_FROM = 140;

function rail(ui) {
  const { t, m } = ui;
  return v_flex()
    .id("root")
    .size_full()
    .relative()
    .bg(t.chrome)
    .border_t(1)
    .border_color(t.border)
    .items_center()
    .justify_center()
    .gap(5)
    .on_size_change((size, cx) => ui.act.resized(size, cx))
    .child(
      clickable(
        div().id("rail").rounded(8).p(3).hover((s) => s.bg(t.hover)).role("button").accessibility_label(`${fullTip(m)}. Open the player`).tooltip(fullTip(m)).child(cover(ui, 30, 6)),
        ui,
      ),
    )
    .when(m.controls && m.kind !== "closed", (el) => el.child(bars(ui, "rail-bars", 8, m.playing ? ui.accent : t.dim)));
}

export function row(ui) {
  const { t, m } = ui;
  if (ui.width < RAIL_UNDER) return rail(ui);
  const w = words(ui);
  const tone = toneOf(ui);
  const roomy = ui.width >= 250;
  return v_flex()
    .id("root")
    .size_full()
    .relative()
    .bg(t.chrome)
    .border_t(1)
    .border_color(t.border)
    .justify_center()
    .px(8)
    .on_size_change((size, cx) => ui.act.resized(size, cx))
    .child(
      clickable(
        h_flex()
          .id("row")
          .h(50)
          .px(6)
          .gap(10)
          .items_center()
          .rounded(8)
          .hover((s) => s.bg(t.hover))
          .role("button")
          .accessibility_label(`${fullTip(m)}. Open the player`)
          .tooltip(fullTip(m))
          .child(cover(ui, 38, 6))
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .gap(1)
              .child(
                h_flex()
                  .gap(6)
                  .items_center()
                  .when(m.playing, (el) => el.child(bars(ui, "row-bars", 9, ui.accent)))
                  .child(div().min_w(0).truncate().text_size(12.5).text_color(tone ?? (m.playing ? t.foreground : t.muted)).child(w.title)),
              )
              .child(div().truncate().text_size(11).text_color(t.dim).child(w.sub)),
          )
          .when(m.controls && roomy, (el) => el.child(iconButton(ui, "row-prev", "prev", "Previous", (cx) => ui.act.prev(cx), { size: 24, glyph: 13 })))
          .when(m.controls, (el) => el.child(playButton(ui, "row-play", 30, { filled: true })))
          .when(m.controls && roomy, (el) => el.child(iconButton(ui, "row-next", "next", "Next", (cx) => ui.act.next(cx), { size: 24, glyph: 13 }))),
        ui,
      ),
    )
    .when(m.duration > 0, (el) => el.child(div().absolute().left(0).bottom(0).child(progress(ui, "row-line", ui.width, { track: alpha(t.foreground, 0.05) }))));
}

/** A bar to click anywhere on to go there, with the line in it. */
function seekBar(ui, id, width) {
  const { t, m } = ui;
  return div()
    .id(id)
    .w(Math.round(width))
    .h(14)
    .flex()
    .items_center()
    .when(m.duration > 0, (el) =>
      el
        .cursor_pointer()
        .tooltip("Click to go there")
        .on_mouse_down("left", (e, cx) => {
          cx.stop_propagation();
          const b = e.bounds;
          if (!b?.width || !e.local_position) return;
          ui.act.seek((Math.min(1, Math.max(0, e.local_position.x / b.width)) * m.duration), cx);
        }),
    )
    .child(progress(ui, `${id}-line`, width, { h: 4, round: 2 }));
}

function times(ui, at) {
  const { t, m } = ui;
  const left = m.duration ? `-${clock(Math.max(0, m.duration - at))}` : "";
  return h_flex()
    .justify_between()
    .text_size(10.5)
    .font_family(ui.mono)
    .text_color(t.dim)
    .child(div().child(m.duration ? clock(at) : ""))
    .child(div().child(left));
}

/** The card: cover, words, the bar to seek, the times and every button. */
export function card(ui) {
  const { t, m } = ui;
  if (ui.width < RAIL_UNDER) return rail(ui);
  const w = words(ui);
  const tone = toneOf(ui);
  const inner = Math.max(0, ui.width - 24);
  const at = ui.scrub ?? m.position;
  return v_flex()
    .id("root")
    .size_full()
    .bg(t.chrome)
    .border_t(1)
    .border_color(t.border)
    .px(12)
    .py(12)
    .gap(8)
    .on_size_change((size, cx) => ui.act.resized(size, cx))
    .on_mouse_down("right", (_e, cx) => {
      cx.stop_propagation();
      ui.act.menu(cx);
    })
    .on_scroll_wheel((e, cx) => ui.act.scroll(e, cx))
    .child(
      h_flex()
        .id("card-head")
        .gap(12)
        .items_center()
        .cursor_pointer()
        .on_click((_e, cx) => ui.act.panel(cx))
        .tooltip("Open the player")
        .child(cover(ui, 64, 8))
        .child(
          v_flex()
            .flex_1()
            .min_w(0)
            .gap(2)
            .child(
              h_flex()
                .gap(6)
                .items_center()
                .when(m.playing, (el) => el.child(bars(ui, "card-bars", 10, ui.accent)))
                .child(div().min_w(0).truncate().text_size(13.5).font_semibold().text_color(tone ?? t.foreground).child(w.title)),
            )
            .child(div().truncate().text_size(12).text_color(t.muted).child(w.sub))
            .when(Boolean(m.album) && !ui.flash, (el) => el.child(div().truncate().text_size(11).text_color(t.dim).child(m.album))),
        ),
    )
    .child(v_flex().gap(1).child(seekBar(ui, "card-seek", inner)).child(times(ui, at)))
    .child(controls(ui, { big: 34, gap: 8 }));
}

/** Shuffle, previous, play, next, repeat. */
function controls(ui, { big, gap }) {
  const { m } = ui;
  const dead = !m.controls || m.kind === "closed";
  const small = Math.round(big * 0.8);
  return h_flex()
    .justify_center()
    .items_center()
    .gap(gap)
    .child(iconButton(ui, "c-shuffle", "shuffle", m.shuffle ? "Shuffle is on" : "Shuffle", (cx) => ui.act.shuffle(cx), { size: small, glyph: Math.round(small * 0.5), active: m.shuffle, dead }))
    .child(iconButton(ui, "c-prev", "prev", "Previous", (cx) => ui.act.prev(cx), { size: small, glyph: Math.round(small * 0.55), dead, color: dead ? null : ui.t.foreground }))
    .child(playButton(ui, "c-play", big, { filled: true }))
    .child(iconButton(ui, "c-next", "next", "Next", (cx) => ui.act.next(cx), { size: small, glyph: Math.round(small * 0.55), dead, color: dead ? null : ui.t.foreground }))
    .child(iconButton(ui, "c-repeat", "repeat", m.repeat ? "Repeat is on" : "Repeat", (cx) => ui.act.repeat(cx), { size: small, glyph: Math.round(small * 0.5), active: m.repeat, dead }));
}

// ---------------------------------------------------------------------------
// Floating: a small player in Herdr's frame, the width of a sidebar row.

export const FLOAT_WIDTH = 300;

export function floating(ui) {
  const { t, m } = ui;
  const w = words(ui);
  const tone = toneOf(ui);
  return v_flex()
    .id("root")
    .w(FLOAT_WIDTH)
    .gap(4)
    .child(
      clickable(
        h_flex()
          .id("float")
          .h(46)
          .px(6)
          .gap(10)
          .items_center()
          .rounded(8)
          .hover((s) => s.bg(t.hover))
          .tooltip(fullTip(m))
          .child(cover(ui, 38, 6))
          .child(
            v_flex()
              .flex_1()
              .min_w(0)
              .gap(1)
              .child(
                h_flex()
                  .gap(6)
                  .items_center()
                  .when(m.playing, (el) => el.child(bars(ui, "float-bars", 9, ui.accent)))
                  .child(div().min_w(0).truncate().text_size(12.5).text_color(tone ?? t.foreground).child(w.title)),
              )
              .child(div().truncate().text_size(11).text_color(t.dim).child(w.sub)),
          )
          .when(m.controls, (el) =>
            el
              .child(iconButton(ui, "float-prev", "prev", "Previous", (cx) => ui.act.prev(cx), { size: 24, glyph: 13 }))
              .child(playButton(ui, "float-play", 30, { filled: true }))
              .child(iconButton(ui, "float-next", "next", "Next", (cx) => ui.act.next(cx), { size: 24, glyph: 13 })),
          ),
        ui,
      ),
    )
    .when(m.duration > 0, (el) => el.child(h_flex().px(6).child(progress(ui, "float-line", FLOAT_WIDTH - 12, { track: alpha(t.foreground, 0.08) }))));
}

// ---------------------------------------------------------------------------
// The player window: the cover large, on a wash of its color, with everything Spotify lets
// a script do.

export const PLAYER = { width: 340, pad: 20 };

// A layer that fills its (relative) parent with a gradient, painted natively.
function wash(top, bottom) {
  const paint = globalThis.window?.paint_path;
  if (typeof paint !== "function") return div().absolute().top(0).left(0).size_full().bg(bottom);
  const rect = PathBuilder.fill().move_to("0%", "0%").line_to("100%", "0%").line_to("100%", "100%").line_to("0%", "100%").close().build();
  return globalThis.window.paint_path(rect, Background.linear_gradient(180, Background.stop(top, 0), Background.stop(bottom, 0.62))).absolute().top(0).left(0).size_full();
}

function slider(ui, state, id, { accent }) {
  const { t } = ui;
  return Slider.new(state).w_full().child(
    SliderTrack.new(state)
      .flex()
      .items_center()
      .h(16)
      .w_full()
      .cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .child(
        SliderIndicator.new(state)
          .relative()
          .w_full()
          .h(4)
          .rounded(2)
          .bg(alpha(t.foreground, 0.14))
          .range_style((fill) => fill.rounded(2).bg(accent))
          .child(SliderThumb.new(state).id(`${id}-thumb`).size(12).rounded(6).bg(t.foreground).ml(-6).mt(-4).shadow_sm()),
      ),
  );
}

function textButton(ui, id, icon, label, onClick, { primary = false } = {}) {
  const { t } = ui;
  return own(
    h_flex()
      .id(id)
      .h(28)
      .px(10)
      .gap(7)
      .flex_none()
      .items_center()
      .rounded(7)
      .text_size(12)
      .cursor_pointer()
      .when(primary, (el) => el.bg(ui.accent).text_color(ui.onAccent).hover((s) => s.opacity(0.9)))
      .when(!primary, (el) => el.text_color(t.muted).hover((s) => s.bg(alpha(t.foreground, 0.08)).text_color(t.foreground)))
      .role("button")
      .accessibility_label(label)
      .when(Boolean(icon), (el) => el.child(svg(ICON(icon)).size(13)))
      .child(label),
    onClick,
  );
}

// What the window says when there is no song to show, and the one thing to do about it.
function notice(ui) {
  const { m } = ui;
  switch (m.kind) {
    case "closed":
      return { text: "Spotify isn't open. Play opens it in the background and picks up where it left off.", label: "Open Spotify", icon: "external", go: (cx) => ui.act.open(cx) };
    case "idle":
      return { text: "Spotify is open with nothing loaded. Pick something there.", label: "Open Spotify", icon: "external", go: (cx) => ui.act.open(cx) };
    case "denied":
      return { text: "macOS asks once whether Herdr may control Spotify. Turn on Spotify under Herdr in Privacy & Security › Automation, then come back.", label: "Open System Settings", icon: "external", go: (cx) => ui.act.settings(cx) };
    case "missing":
      return { text: "Spotify isn't installed on this computer.", label: "Get Spotify", icon: "external", go: (cx) => ui.act.download(cx) };
    case "unsupported":
      return { text: "The player talks to the Spotify app through macOS scripting, so it works on macOS only.", label: null };
    case "error":
      return { text: m.tip || "Spotify didn't answer.", label: "Try again", icon: null, go: (cx) => ui.act.retry(cx) };
    case "loading":
      return { text: "Asking Spotify…", label: null };
    default:
      return null;
  }
}

export function player(ui) {
  const { t, m } = ui;
  const W = PLAYER.width;
  const inner = W - 2 * PLAYER.pad;
  const tone = toneOf(ui);
  const note = notice(ui);
  const at = ui.scrub ?? m.position;
  const volIcon = m.volume === 0 ? "volume-off" : m.volume < 50 ? "volume-low" : "volume";
  const head = h_flex()
    .h(40)
    .pl(PLAYER.pad)
    .pr(10)
    .gap(6)
    .items_center()
    .child(div().flex_1().min_w(0).truncate().text_size(11.5).text_color(t.dim).child(m.album && m.controls ? m.album : "Spotify"))
    .child(iconButton(ui, "p-menu", "more", "Where the player shows, and its settings", (cx) => ui.act.menu(cx), { size: 26, glyph: 15 }))
    .when(Boolean(ui.overlay), (el) => el.child(iconButton(ui, "p-close", "x", "Close (Esc)", (cx) => ui.act.close(cx), { size: 26, glyph: 15 })));

  const body = v_flex().px(PLAYER.pad).gap(0);
  body.child(h_flex().justify_center().child(cover(ui, inner, 10)));
  body.child(
    v_flex()
      .mt(18)
      .gap(3)
      .child(
        h_flex()
          .gap(8)
          .items_center()
          .when(m.playing, (el) => el.child(bars(ui, "p-bars", 12, ui.accent)))
          .child(div().min_w(0).truncate().text_size(17).font_semibold().text_color(tone ?? t.foreground).child(m.title)),
      )
      .child(div().truncate().text_size(13).text_color(t.muted).child(ui.flash ?? m.artist)),
  );
  if (note) {
    body.child(div().mt(12).text_size(12).text_color(t.dim).child(note.text));
    if (note.label) body.child(h_flex().mt(14).child(textButton(ui, "p-go", note.icon, note.label, note.go, { primary: true })));
  }
  if (m.controls && m.kind !== "closed" && m.kind !== "idle") {
    body.child(
      v_flex()
        .mt(16)
        .gap(2)
        .child(ui.seek ? slider(ui, ui.seek, "p-seek", { accent: ui.accent }) : seekBar(ui, "p-seekbar", inner))
        .child(times(ui, at)),
    );
    body.child(h_flex().mt(8).child(div().w_full().child(controls(ui, { big: 52, gap: 14 }).w_full().justify_between())));
    body.child(
      h_flex()
        .mt(14)
        .gap(10)
        .items_center()
        .child(iconButton(ui, "p-mute", volIcon, m.volume === 0 ? "Unmute" : "Mute", (cx) => ui.act.mute(cx), { size: 24, glyph: 15 }))
        .child(div().flex_1().child(ui.volume ? slider(ui, ui.volume, "p-volume", { accent: alpha(t.foreground, 0.75) }) : div()))
        .child(div().w(26).flex_none().text_size(10.5).font_family(ui.mono).text_color(t.dim).text_right().child(String(ui.volumeNow ?? m.volume))),
    );
  } else if (m.kind === "closed") {
    body.child(h_flex().mt(18).child(div().w_full().child(controls(ui, { big: 52, gap: 14 }).w_full().justify_between())));
  }
  const foot = h_flex()
    .mt(16)
    .h(44)
    .px(10)
    .gap(4)
    .items_center()
    .border_t(1)
    .border_color(alpha(t.foreground, 0.08))
    .child(textButton(ui, "p-open", "external", "Open Spotify", (cx) => ui.act.open(cx)))
    .when(Boolean(m.link), (el) => el.child(textButton(ui, "p-copy", "link", "Copy link", (cx) => ui.act.copy(cx))))
    .child(div().flex_1())
    .when(Boolean(ui.key), (el) => el.child(div().pr(8).text_size(11).text_color(t.dim).child(ui.key)));

  return v_flex()
    .id("root")
    .w(W)
    .relative()
    .bg(t.popover)
    .when(Boolean(ui.focus), (el) => el.track_focus(ui.focus).on_key_down((e, cx) => ui.act.key(e, cx)))
    .child(wash(ui.wash, t.popover))
    .child(head)
    .child(body)
    .child(foot);
}

// ---------------------------------------------------------------------------
// The menu: where the player shows, how a sidebar shows it, and its settings.

export const MENU = { width: 290, row: 29, title: 25, rule: 11, note: 44, pad: 10 };

/** How tall the popup must be for what the menu lists. */
export function menuHeight({ note }) {
  const rows = SPOTS.length + 2 + 3 + 2;
  return MENU.pad + rows * MENU.row + 2 * MENU.title + 3 * MENU.rule + (note ? MENU.note : 0);
}

export function menu(ui) {
  const { t } = ui;
  const title = (text) => div().h(MENU.title).px(8).flex().items_center().text_size(11).text_color(t.dim).child(text);
  const rule = () => div().h(1).mx(4).my(5).flex_none().bg(t.border);
  const check = (on) => (on ? svg(ICON("check")).size(13).flex_none().text_color(t.foreground) : div().size(13).flex_none());
  const item = (id, icon, label, on, enabled, tip, click, hint) =>
    h_flex()
      .id(id)
      .h(MENU.row)
      .px(8)
      .gap(9)
      .flex_none()
      .rounded(7)
      .items_center()
      .text_size(12.5)
      .text_color(enabled ? t.foreground : t.dim)
      .when(enabled, (el) => el.cursor_pointer().hover((s) => s.bg(t.hover)).on_click((_e, cx) => click(cx)))
      .when(Boolean(tip), (el) => el.tooltip(tip))
      .when(Boolean(icon), (el) => el.child(svg(ICON(icon)).size(14).flex_none().text_color(enabled ? t.muted : t.dim)))
      .child(div().flex_1().min_w(0).truncate().child(label))
      .when(Boolean(hint), (el) => el.child(div().text_size(11).text_color(t.dim).child(hint)))
      .child(check(on));
  const spots = SPOTS.map((s) => {
    const state = ui.spots[s.id];
    return item(`spot-${s.id}`, s.icon, s.label, state.on, state.enabled, state.enabled ? s.about : state.why, (cx) => ui.act.place(s.id, cx));
  });
  return v_flex()
    .id("root")
    .when(!ui.width, (el) => el.w_full())
    .when(Boolean(ui.width), (el) => el.w(ui.width))
    .p(5)
    .bg(t.popover)
    .child(title("Show the player in"))
    .children(spots)
    .when(Boolean(ui.note), (el) => el.child(div().h(MENU.note).px(8).text_size(11).text_color(t.dim).child(ui.note)))
    .child(rule())
    .child(title("In a sidebar"))
    .child(item("side-row", "rows", "A row", ui.side.row, true, "One line: cover, song, play", (cx) => ui.act.sidebar("row", cx)))
    .child(item("side-card", "card", "A card", ui.side.card, true, "Cover, song, the times and every button", (cx) => ui.act.sidebar("card", cx)))
    .child(rule())
    .child(item("menu-tint", "palette", "Color from the cover", ui.tint, true, "The progress, the play button and the player's wash take the cover's color", (cx) => ui.act.tint(cx)))
    .child(item("menu-hide", "eye-off", "Hide while Spotify is closed", ui.hide, true, "Placed players give their room back while Spotify isn't open", (cx) => ui.act.hide(cx)))
    .child(item("menu-notify", "bell", "Tell me when the song changes", ui.notify, true, "A notification with each new song, while Herdr is in front", (cx) => ui.act.notify(cx)))
    .child(rule())
    .child(item("menu-panel", "expand", "Open the player", false, true, null, (cx) => ui.act.panel(cx), ui.key))
    .child(item("menu-spotify", "external", "Open Spotify", false, true, null, (cx) => ui.act.open(cx)));
}

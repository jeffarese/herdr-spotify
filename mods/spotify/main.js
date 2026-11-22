// spotify: what Spotify plays, in whichever part of the Herdr window you put it. One mod, many
// looks: it reads where it was put (a bar, a sidebar, floating, a window) and how much room it
// has, and draws to fit. The cover, the song, play and pause everywhere; the rest of the
// buttons, the times, seeking and the volume where there is room, and in the player window.

import { View, div } from "gpui-kit";
import { SliderState } from "gpui-base";
import {
  exec,
  appHome,
  readTextFile,
  checking,
  theme,
  settings,
  props,
  placement,
  window as appWindow,
  layout,
  layouts,
  shared,
  setShared,
  run,
  openOverlay,
  closeOverlay,
  keys,
  notify,
  nextCommand,
} from "herdr";
import { sharedFeed } from "./feed.js";
import { news, chord } from "./model.js";
import { MOD, SPOTS, SIZES, spotsIn, blockIn, findNode, availability, addSpot, toggleSpot, sizeSidebars, copyName } from "./placement.js";
import * as views from "./views.js";

// Shared settings (every copy, every layout, kept by Herdr).
const TINT_KEY = "spotify.tint"; // false: the theme's accent instead of the cover's color
const HIDE_KEY = "spotify.hide"; // false: a placed player stays while Spotify is closed
const NOTIFY_KEY = "spotify.notify"; // true: a notification with each new song
const SIDE_KEY = "spotify.sidebar"; // "card": a sidebar gets the card
const PLACED_KEY = "spotify.placed"; // the first opening placed the player (once)

// Where the player goes by itself the first time: the first of these the layout has room for.
const FIRST_PLACES = ["status", "right", "float"];
const WINDOW_KEY = "spotify-player";
const SHIPPED = ["main", "terminals", "win98"]; // until installed.json says otherwise
// What Spotify doesn't announce (a seek in Spotify, the volume, shuffle) shows within this.
const BEAT = 5000;
const STALE_PLAYING = 15_000;
const STALE_IDLE = 60_000;
// The covered line can drift from a song that played while Herdr drew nothing: draw it again.
const RESYNC = 60_000;
const DEFAULT_SIZE = { status: [SIZES.status, SIZES.line], tabs: [SIZES.tabs, 42], left: [268, SIZES.row], right: [328, SIZES.row] };
const SETTINGS_URL = "x-apple.systempreferences:com.apple.preference.security?Privacy_Automation";
const DOWNLOAD_URL = "https://www.spotify.com/download";

let copies = 0;

export default class Spotify extends View {
  init(_props, cx) {
    const p = props() ?? {};
    this.id = `c${++copies}-${Date.now() % 100000}`;
    this.overlay = p.overlay ?? null;
    // Opened by `mod.open` (a key, the palette): that copy only opens the real window.
    this.view = p.view ?? (p.overlay ? "launcher" : null);
    this.size = null;
    this.seen = -1;
    this.flash = null;
    this.flashUntil = 0;
    this.folded = null; // true: this copy's block was given back (nothing to show)
    this.rev = null;
    this.step = 0;
    this.runFor = null;
    this.scrubFrac = undefined;
    this.volumeNow = null;
    this.wheel = 0;
    this.shipped = new Set(SHIPPED);
    this.feed = sharedFeed(() => ({ exec, now: () => Date.now(), appHome }));
    this.mac = appWindow()?.platform === "macos";
    if (this.view === "player") {
      this.focus = cx.focus_handle();
      this.seekState = SliderState.new({ min: 0, max: 1000, step: 1, value: 0 });
      this.volumeState = SliderState.new({ min: 0, max: 100, step: 1, value: 100 });
      this.seekState.on("change", (v, cx) => {
        this.scrubFrac = Number(v) / 1000;
        cx.notify();
      });
      this.seekState.on("release", (v, cx) => {
        const m = this.model();
        this.scrubFrac = undefined;
        if (m.duration) this.press(cx, () => this.feed.seek((Number(v) / 1000) * m.duration));
      });
      this.volumeState.on("change", (v, cx) => {
        this.volumeNow = Math.round(Number(v));
        cx.notify();
      });
      this.volumeState.on("release", (v, cx) => {
        this.volumeNow = null;
        this.press(cx, () => this.feed.volume(Number(v)));
      });
    }
    // `herdr-app check` runs init for real: it should start nothing.
    if (checking()) return;

    if (this.view === "launcher") {
      cx.spawn(async (cx) => {
        await this.loadShipped();
        this.firstPlace();
        closeOverlay(this.overlay);
        this.openPlayer({ toggle: true });
        cx.notify();
      });
      return;
    }

    cx.spawn(() => this.loadShipped());
    if (this.view === "player") {
      // This is the open player, however it was opened, also after the mod reloaded: ⌥⌘P closes it.
      if (this.overlay) this.feed.panel = this.overlay;
      this.focus.focus();
      cx.timer.after(250, () => this.focus?.focus());
    }
    if (!this.mac) return;

    cx.spawn(async (cx) => {
      // Its own look, not a share in another copy's: that copy may be gone before the answer.
      await this.feed.refresh();
      this.changed(cx);
      // Whichever copy learns something (the listener heard Spotify, a button was pressed), all redraw.
      for (;;) {
        await this.feed.changes();
        this.changed(cx);
      }
    });
    // The second half of the line's animation: once the start has been drawn, the end.
    cx.spawn(async (cx) => {
      for (;;) {
        await new Promise((resolve) => (this.kick = resolve));
        await cx.sleep(32);
        const m = this.model();
        this.runFor = m.remaining;
        this.step = 1;
        cx.notify();
      }
    });
    if (this.view === "menu") return;
    this.listen(cx);
    this.listenKeys(cx);
    cx.timer.every(BEAT, (cx) => this.beat(cx));
    // The times (in the card and the window) move once a second while the song plays.
    cx.timer.every(1000, (cx) => this.tick(cx));
  }

  async close() {
    this.feed.release(this.id);
    if (this.overlay && this.feed.panel === this.overlay) this.feed.panel = null;
  }

  async loadShipped() {
    const text = await readTextFile(`${appHome()}/installed.json`).catch(() => null);
    try {
      if (text) this.shipped = new Set(Object.keys(JSON.parse(text)).filter((k) => k.startsWith("layout:")).map((k) => k.slice(7)));
    } catch {
      // keep the fallback list
    }
  }

  // A player nobody can see does nothing: the first time the mod is opened, it goes into the
  // status bar (or the first place there is room for). Once only: taken out again, it stays
  // out. Not on one of Herdr's own layouts, where placing means making a copy and switching to
  // it: there the menu does it, and says so first.
  firstPlace() {
    if (shared(PLACED_KEY)) return;
    const tree = layout();
    if (spotsIn(tree).size === 0) {
      const name = shared("layout");
      if (typeof name !== "string" || this.shipped.has(name)) return;
      const spot = FIRST_PLACES.find((id) => availability(tree, id).ok);
      const next = spot ? addSpot(tree, spot) : null;
      if (!next) return;
      run("layout.set", { layout: next });
    }
    setShared(PLACED_KEY, true);
  }

  // One copy at a time keeps the helper waiting on Spotify's notifications. Another copy
  // takes over when that one closes (it lets go) or its lease runs out.
  listen(cx) {
    cx.spawn(async (cx) => {
      for (;;) {
        if (!this.feed.lead(this.id)) {
          await cx.sleep(5000);
          continue;
        }
        const ok = await this.feed.wait();
        this.changed(cx);
        if (!ok) await cx.sleep(5000);
      }
    });
  }

  // Keys (keys.json): "spotify:toggle", "spotify:next", "spotify:previous", "spotify:louder",
  // "spotify:quieter", "spotify:panel", "spotify:menu". Every shown copy hears a key: one of
  // them takes it.
  listenKeys(cx) {
    cx.spawn(async (cx) => {
      for (;;) {
        const command = await nextCommand();
        if (command === "focus") {
          this.focus?.focus();
          continue;
        }
        if (!["toggle", "next", "previous", "louder", "quieter", "panel", "menu"].includes(command) || !this.feed.claim(command)) continue;
        if (command === "toggle") this.press(cx, () => this.feed.toggle());
        else if (command === "next") this.press(cx, () => this.feed.next());
        else if (command === "previous") this.press(cx, () => this.feed.previous());
        else if (command === "louder" || command === "quieter") this.nudgeVolume(cx, command === "louder" ? 10 : -10);
        else if (command === "panel") this.openPlayer({ toggle: true });
        else this.openMenu();
        cx.notify();
      }
    });
  }

  beat(cx) {
    const playing = this.feed.player?.state === "playing";
    const away = appWindow()?.active === false;
    const m = this.model();
    // A song that should have ended a moment ago and no word of the next one: ask.
    const overdue = playing && m.duration > 0 && m.position >= m.duration - 0.05 && Date.now() - this.feed.askedAt > 2000;
    const every = overdue ? 0 : playing && !away ? STALE_PLAYING : STALE_IDLE;
    cx.spawn(async (cx) => {
      if (await this.feed.refreshIfStale(every)) this.changed(cx);
      // Draw the line again now and then: it may have fallen behind while Herdr drew nothing.
      if (playing && Date.now() - (this.syncedAt ?? 0) > RESYNC) {
        this.syncedAt = Date.now();
        this.rev = null;
        cx.notify();
      }
    });
  }

  tick(cx) {
    if (!this.showsTime() || appWindow()?.active === false) return;
    const m = this.model();
    if (!m.playing && this.scrubFrac === undefined) return;
    if (this.seekState && this.scrubFrac === undefined && m.duration) this.seekState.set_value(Math.round(m.frac * 1000));
    cx.notify();
  }

  showsTime() {
    if (this.view === "player") return true;
    return Boolean(this.size) && this.size.height / this.zoom() >= views.CARD_FROM && !placement();
  }

  zoom() {
    const z = Number(settings()?.zoom);
    return z > 0 ? z : 1;
  }

  // ---- what Spotify says --------------------------------------------------

  model() {
    const dark = settings()?.dark !== false;
    return this.feed.summary(Date.now(), dark, { unsupported: !this.mac });
  }

  /** Redraws when the feed has news, and tells the person what is worth telling. */
  changed(cx) {
    const f = this.feed;
    const m = this.model();
    const before = f.changed(m);
    // A new song while nobody pressed anything here, and Herdr in front: a notification.
    if (before && shared(NOTIFY_KEY) === true && appWindow()?.active !== false && Date.now() - f.pressedAt > 4000) {
      const n = news(before, m);
      if (n) notify({ title: n.title, ...(n.body ? { body: n.body } : {}), level: "info", timeout: 4000, action: { name: "mod.open", args: { name: MOD } } });
    }
    if (m.kind === "playing" || m.kind === "paused") cx.spawn(() => f.cover());
    if (this.seekState && this.scrubFrac === undefined) this.seekState.set_value(Math.round(m.frac * 1000));
    if (this.volumeState && this.volumeNow === null) this.volumeState.set_value(m.volume);
    this.fit(m);
    if (f.version === this.seen) return false;
    this.seen = f.version;
    cx.notify();
    return true;
  }

  // Nothing to show (Spotify closed, or not on this computer): a placed player gives its room
  // back, its block folded to one pixel, unless the person turned that off. It takes the room
  // again when there is something to show, also after a restart (the size is remembered).
  fit(m) {
    const spot = props()?.spot;
    if (!spot || spot === "float" || m.kind === "loading") return;
    const empty = this.hides(m);
    if (empty === this.folded) return;
    const room = this.room(spot);
    if (!empty && this.folded === null) {
      // Never folded by this copy: only a block found at a pixel is one to open again.
      const z = this.zoom();
      const now = this.size ? (spot === "left" || spot === "right" ? this.size.height : this.size.width) / z : null;
      if (now === null) return;
      this.folded = false;
      if (now > 2) return;
    }
    const id = blockIn(layout(), spot);
    if (!id) return;
    this.folded = empty;
    run("layout.resize", { id, px: empty ? 1 : room });
  }

  hides(m) {
    if (shared(HIDE_KEY) === false) return m.kind === "missing" || m.kind === "unsupported";
    return m.kind === "closed" || m.kind === "missing" || m.kind === "unsupported";
  }

  room(spot) {
    if (spot === "left" || spot === "right") return shared(SIDE_KEY) === "card" ? SIZES.card : SIZES.row;
    return SIZES[spot] ?? SIZES.status;
  }

  // ---- the window and the menu ----------------------------------------------

  openPlayer({ toggle = false } = {}) {
    const f = this.feed;
    if (toggle && f.panel) {
      closeOverlay(f.panel);
      f.panel = null;
      return;
    }
    if (f.panel) closeOverlay(f.panel);
    f.panel = openOverlay({ mod: MOD, kind: "window", key: WINDOW_KEY, width: views.PLAYER.width, props: { view: "player" } });
  }

  openMenu() {
    const name = shared("layout");
    const note = typeof name === "string" && this.shipped.has(name);
    openOverlay({ mod: MOD, kind: "popup", width: views.MENU.width, height: views.menuHeight({ note }), props: { view: "menu" } });
  }

  // ---- what a press does ----------------------------------------------------

  // Runs one of the feed's commands and says so when it didn't work. The feed shows what was
  // asked for at once; Spotify's answer replaces it.
  press(cx, body) {
    cx.spawn(async (cx) => {
      cx.notify();
      const r = await body();
      if (r && !r.ok && r.error !== "Still on the last one") {
        if (r.code === -1743) {
          notify({ title: "Allow Herdr to control Spotify", body: "System Settings › Privacy & Security › Automation", level: "warning", action: { name: "mod.open", args: { name: MOD } } });
        } else if (r.error) {
          notify({ title: "Spotify", body: r.error, level: "error" });
        }
      }
      this.changed(cx);
      cx.notify();
    });
  }

  say(text, cx, ms = 1500) {
    this.flash = text;
    this.flashUntil = Date.now() + ms;
    cx.notify();
    cx.spawn(async (cx) => {
      await cx.sleep(ms + 20);
      if (Date.now() >= this.flashUntil) {
        this.flash = null;
        cx.notify();
      }
    });
  }

  nudgeVolume(cx, by) {
    const m = this.model();
    if (!m.controls || m.kind === "closed") return;
    const level = Math.max(0, Math.min(100, (this.wheelTarget ?? m.volume) + by));
    this.wheelTarget = level;
    this.say(`Volume ${level}%`, cx);
    // Many wheel steps are one command: the last one, a moment after the wheel stops.
    const token = (this.wheelToken = (this.wheelToken ?? 0) + 1);
    cx.spawn(async (cx) => {
      await cx.sleep(220);
      if (token !== this.wheelToken) return;
      this.wheelTarget = null;
      this.press(cx, () => this.feed.volume(level));
    });
  }

  scroll(e, cx) {
    // Lines when the device counts them, else pixels (a trackpad): about 5% a notch.
    const dy = e?.delta_lines?.y ?? (e?.delta?.y ?? 0) / 24;
    this.wheel += dy;
    const steps = Math.trunc(this.wheel);
    if (!steps) return;
    this.wheel -= steps;
    this.nudgeVolume(cx, steps * 5);
  }

  key(e, cx) {
    const k = e?.keystroke ?? "";
    const m = this.model();
    const at = () => Math.max(0, m.position);
    switch (k) {
      case "space":
        return this.press(cx, () => this.feed.toggle());
      case "right":
        return m.duration && this.press(cx, () => this.feed.seek(Math.min(m.duration - 1, at() + 10)));
      case "left":
        return m.duration && this.press(cx, () => this.feed.seek(at() - 10));
      case "up":
        return this.nudgeVolume(cx, 10);
      case "down":
        return this.nudgeVolume(cx, -10);
      case "n":
      case "cmd-right":
        return this.press(cx, () => this.feed.next());
      case "p":
      case "cmd-left":
        return this.press(cx, () => this.feed.previous());
      case "s":
        return this.press(cx, () => this.feed.shuffle());
      case "r":
        return this.press(cx, () => this.feed.repeat());
      case "escape":
        return this.closeSelf();
      default:
    }
  }

  closeSelf() {
    if (this.feed.panel === this.overlay) this.feed.panel = null;
    if (this.overlay) closeOverlay(this.overlay);
  }

  // ---- where it shows ---------------------------------------------------------

  spotStates() {
    const tree = layout();
    const on = spotsIn(tree);
    const out = {};
    for (const s of SPOTS) {
      const can = availability(tree, s.id);
      out[s.id] = { on: on.has(s.id), enabled: on.has(s.id) || can.ok, why: can.why ?? null };
    }
    return out;
  }

  // How the sidebars show the player, as the layout has it (a row on one side and a card on the
  // other ticks both); with none placed, how the next one will be.
  sideStyle() {
    const tree = layout();
    const heights = ["left", "right"]
      .map((spot) => blockIn(tree, spot))
      .filter(Boolean)
      .map((id) => findNode(tree, (n) => n.id === id)?.node?.size?.px)
      // A block folded to a pixel (Spotify closed) says nothing about its style.
      .filter((px) => typeof px === "number" && px > 2);
    if (heights.length) return { row: heights.some((px) => px < views.CARD_FROM), card: heights.some((px) => px >= views.CARD_FROM) };
    const card = shared(SIDE_KEY) === "card";
    return { row: !card, card };
  }

  // Herdr's own layouts are replaced on every start: the player goes into a copy.
  personalTree({ adding }) {
    const name = shared("layout");
    if (typeof name === "string" && this.shipped.has(name)) {
      if (!adding) return null;
      run("layout.clone", { name, as: copyName(name, layouts()) });
    }
    return layout();
  }

  place(spot) {
    const adding = !spotsIn(layout()).has(spot);
    const tree = this.personalTree({ adding });
    if (!tree) return;
    const next = toggleSpot(tree, spot, { card: shared(SIDE_KEY) === "card" });
    if (next) run("layout.set", { layout: next });
  }

  sidebar(style) {
    setShared(SIDE_KEY, style);
    const tree = layout();
    if (![...spotsIn(tree)].some((s) => s === "left" || s === "right")) return;
    const name = shared("layout");
    if (typeof name === "string" && this.shipped.has(name)) return;
    const next = sizeSidebars(tree, style === "card" ? SIZES.card : SIZES.row);
    if (next) run("layout.set", { layout: next });
  }

  // ---- what to draw -----------------------------------------------------------

  ui(t) {
    const s = settings() ?? {};
    const zoom = this.zoom();
    const spot = props()?.spot ?? null;
    const [dw, dh] = DEFAULT_SIZE[spot] ?? [this.view === "player" ? views.PLAYER.width : 260, SIZES.row];
    const m = this.model();
    const width = this.size ? this.size.width / zoom : dw;
    const height = this.size ? this.size.height / zoom : dh;
    const tint = shared(TINT_KEY) !== false;
    const cc = tint ? m.colors : null;
    const binding = keys().find((k) => k.section === "global" && k.action === `mod.open:${MOD}`);

    // A new song, a press, a seek or a new size starts the line again from where the song is.
    const rev = `${this.feed.version}-${Math.round(width)}-${tint}`;
    if (rev !== this.rev) {
      this.rev = rev;
      this.step = 0;
      this.runFor = null;
      this.syncedAt = Date.now();
      this.kick?.();
    }
    const flash = this.flash && Date.now() < this.flashUntil ? this.flash : null;
    return {
      t,
      m,
      mono: s.font_family ?? s.font ?? "JetBrains Mono",
      width,
      height,
      spot,
      overlay: this.overlay,
      accent: cc?.accent ?? t.accent,
      onAccent: cc ? t.background : t.accent_foreground ?? t.background,
      wash: cc?.wash ?? views.alpha(t.accent, 0.22),
      rev: this.rev,
      step: this.step,
      runFor: this.runFor,
      flash,
      scrub: this.scrubFrac !== undefined && m.duration ? this.scrubFrac * m.duration : undefined,
      scrubFrac: this.scrubFrac,
      seek: this.seekState ?? null,
      volume: this.volumeState ?? null,
      volumeNow: this.volumeNow,
      focus: this.focus ?? null,
      key: binding ? chord(binding.keys, this.mac) : "",
      tint,
      hide: shared(HIDE_KEY) !== false,
      notify: shared(NOTIFY_KEY) === true,
      side: this.sideStyle(),
      act: {
        toggle: (cx) => this.press(cx, () => this.feed.toggle()),
        next: (cx) => this.press(cx, () => this.feed.next()),
        prev: (cx) => this.press(cx, () => this.feed.previous()),
        seek: (seconds, cx) => this.press(cx, () => this.feed.seek(seconds)),
        shuffle: (cx) => this.press(cx, () => this.feed.shuffle()),
        repeat: (cx) => this.press(cx, () => this.feed.repeat()),
        mute: (cx) => {
          const v = this.model().volume;
          if (v > 0) this.lastVolume = v;
          this.press(cx, () => this.feed.volume(v > 0 ? 0 : this.lastVolume ?? 60));
        },
        scroll: (e, cx) => this.scroll(e, cx),
        key: (e, cx) => this.key(e, cx),
        open: () => this.feed.open(),
        copy: (cx) => {
          const link = this.model().link;
          if (!link) return;
          cx.spawn(async (cx) => {
            const r = await this.feed.copy(link);
            this.say(r.ok ? "Link copied" : "Couldn't copy the link", cx);
          });
        },
        settings: () => exec("open", [SETTINGS_URL]).catch(() => null),
        download: () => exec("open", [DOWNLOAD_URL]).catch(() => null),
        retry: (cx) =>
          cx.spawn(async (cx) => {
            await this.feed.refresh();
            this.changed(cx);
          }),
        panel: () => {
          const menu = this.view === "menu" && this.overlay;
          if (menu) closeOverlay(this.overlay);
          // From the window's own menu, "Open the player" keeps it open; anywhere else a click toggles it.
          this.openPlayer({ toggle: !menu });
        },
        menu: () => this.openMenu(),
        close: () => this.closeSelf(),
        place: (id) => this.place(id),
        sidebar: (style) => this.sidebar(style),
        tint: () => setShared(TINT_KEY, shared(TINT_KEY) === false),
        hide: () => setShared(HIDE_KEY, shared(HIDE_KEY) === false),
        notify: () => setShared(NOTIFY_KEY, shared(NOTIFY_KEY) !== true),
        resized: (size, cx) => {
          const old = this.size;
          if (old && Math.abs(old.width - size.width) < 1 && Math.abs(old.height - size.height) < 1) return;
          this.size = size;
          cx.notify();
        },
      },
    };
  }

  render() {
    if (this.view === "launcher") return div();
    const ui = this.ui(theme());
    switch (this.view) {
      case "menu": {
        const name = shared("layout");
        const copying = typeof name === "string" && this.shipped.has(name);
        return views.menu({
          ...ui,
          // In its popup the menu fills it; placed anywhere else it keeps its width.
          width: this.overlay ? null : views.MENU.width,
          spots: this.spotStates(),
          note: copying ? `Herdr's own layouts are read-only, so your first pick makes a copy (${copyName(name, layouts())}) and shows it.` : null,
        });
      }
      case "player":
        return views.player(ui);
      default:
    }
    // Nothing to show here: a placed player draws nothing (fit() gives its room back).
    if (this.hides(ui.m)) return placement() ? div() : views.blank(ui);
    if (placement()) return views.floating(ui);
    if (ui.spot === "status" || ui.spot === "tabs" || ui.height < 36) return views.strip(ui);
    if (ui.height >= views.CARD_FROM && ui.width >= views.RAIL_UNDER) return views.card(ui);
    return views.row(ui);
  }
}

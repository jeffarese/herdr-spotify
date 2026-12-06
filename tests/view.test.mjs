// The real views and their handlers, drawn into an in-memory builder (tests/stubs). This checks
// what is drawn and what clicks, keys and sliders do; `herdr-app check` and a look in the app
// check that GPUI takes it.
import test from "node:test";
import assert from "node:assert/strict";
import { world } from "herdr";
import { byId, ids, text, nodes } from "gpui-kit";
import Spotify from "../mods/spotify/main.js";
import { forgetSharedFeed } from "../mods/spotify/feed.js";
import { MENU, menuHeight } from "../mods/spotify/views.js";
import { SIZES } from "../mods/spotify/placement.js";
import { track } from "./fixtures/player.mjs";

const LAYOUT = {
  id: "root",
  type: "row",
  children: [
    { id: "sidebar", type: "column", children: [{ id: "spaces", type: "block", content: { mod: "spaces" } }] },
    {
      id: "work",
      type: "column",
      children: [
        { id: "tabs", type: "block", size: { px: 42 }, content: { mod: "tabs" } },
        { id: "main", type: "block", content: { tab: "active" } },
        { id: "status", type: "block", size: { px: 28 }, content: { mod: "workspace-status" } },
      ],
    },
  ],
};
const PLACED = structuredClone(LAYOUT);
PLACED.children[1].children[2] = {
  id: "spotify-wrap-status",
  type: "row",
  size: { px: 28 },
  resizable: false,
  children: [
    { id: "status", type: "block", size: { weight: 1 }, content: { mod: "workspace-status" } },
    { id: "spotify-status", type: "block", size: { px: SIZES.status }, content: { mod: "spotify", props: { spot: "status" } } },
  ],
};

const SECOND = track({ id: "spotify:track:demo2lisztomania", name: "Lisztomania", artist: "Phoenix", album: "Wolfgang Amadeus Phoenix", duration: 241.6, url: "spotify:track:demo2lisztomania", art: "https://example.com/cover/two.jpg" });

// Spotify, as the helper would report it: `world.spotify` is its state, and every command the
// helper understands changes it. A wait hangs until a test lets it go (world.wake).
function spotify(state) {
  world.spotify = state;
  world.waits = [];
  world.wake = () => {
    for (const w of world.waits.splice(0)) w();
  };
  return async (cmd, args, opts) => {
    if (cmd === "open") return { code: 0, stdout: "", stderr: "" };
    if (cmd !== "osascript") return { code: 0, stdout: "", stderr: "" };
    const [what, ...rest] = args.slice(3);
    const s = world.spotify;
    const out = (v) => ({ code: 0, stdout: JSON.stringify(v), stderr: "" });
    const now = { ...s, at: Date.now() };
    switch (what) {
      case "state":
        return out(now);
      case "wait":
        await new Promise((r) => world.waits.push(r));
        return out({ ...world.spotify, at: Date.now() });
      case "playpause":
        world.spotify = { ...now, state: s.state === "playing" ? "paused" : "playing" };
        return out(world.spotify);
      case "next":
        world.spotify = { ...now, track: SECOND, position: 0 };
        return out(world.spotify);
      case "previous":
        world.spotify = { ...now, position: 0 };
        return out(world.spotify);
      case "seek":
        world.spotify = { ...now, position: Number(rest[0]) };
        return out(world.spotify);
      case "volume":
        world.spotify = { ...now, volume: Number(rest[0]) };
        return out(world.spotify);
      case "shuffle":
        world.spotify = { ...now, shuffle: rest[0] === "true" };
        return out(world.spotify);
      case "repeat":
        world.spotify = { ...now, repeat: rest[0] === "true" };
        return out(world.spotify);
      case "launch":
        world.spotify = { ok: true, running: true, state: "playing", position: 0, at: Date.now(), shuffle: false, repeat: false, volume: 70, track: track() };
        return out(world.spotify);
      case "art":
        return out({ ok: true, path: rest[1], pixels: "6a3fd8".repeat(144) });
      case "copy":
        world.copied = rest[0];
        return out({ ok: true });
      default:
        return out({ ok: false, error: `unknown ${what}`, code: -1 });
    }
  };
}

const playingNow = (over = {}) => ({ ok: true, running: true, state: "playing", position: 74, at: Date.now(), shuffle: false, repeat: false, volume: 70, track: track(), ...over });
const closedNow = () => ({ ok: true, running: false, at: Date.now() });
const deniedNow = () => ({ ok: false, error: "Not authorized to send Apple events to Spotify.", code: -1743 });

function reset({ props = { spot: "status" }, state = playingNow(), layout = PLACED, layoutName = "mine", shared = {}, platform = "macos", checking = false } = {}) {
  forgetSharedFeed();
  Object.assign(world, {
    props, checking, placement: null, shared: { ...shared }, runs: [], overlays: [], closed: [], execs: [], notes: [], listeners: [],
    layoutName, layouts: ["main", "mine"], layout: structuredClone(layout),
    window: { platform, active: true }, settings: { zoom: 1, font_family: "JetBrains Mono", dark: true },
    keys: [{ section: "global", keys: "cmd-alt-p", action: "mod.open:spotify" }],
    files: { "/home/me/.config/herdr-app/installed.json": JSON.stringify({ "layout:main": {}, "layout:terminals": {} }) },
    copied: null,
    exec: spotify(state),
  });
}

function cx() {
  const c = {
    tasks: [], notified: 0, timers: [], stopped: 0, focused: 0,
    spawn(body) {
      c.tasks.push(Promise.resolve().then(() => body(c)));
      return { cancel() {} };
    },
    timer: { every: (ms, fn) => c.timers.push({ ms, fn }), after: (ms, fn) => c.timers.push({ ms, fn, once: true }) },
    // Short waits (a debounce, a frame) pass at once; long ones (a retry, a flash) wait for good.
    sleep: (ms) => (ms > 500 ? new Promise(() => {}) : new Promise((r) => setImmediate(r))),
    notify() {
      c.notified++;
    },
    stop_propagation() {
      c.stopped++;
    },
    focus_handle: () => ({ focus: () => c.focused++ }),
  };
  return c;
}
// Lets what was started run: the listen loops never end, so this waits a few turns instead.
const settle = async () => {
  for (let i = 0; i < 40; i++) await new Promise((r) => setImmediate(r));
};

async function mount(opts = {}) {
  reset(opts);
  const c = cx();
  const view = new Spotify();
  view.init(world.props, c);
  await settle();
  if (opts.size) {
    view.ui(world.theme ?? {}).act.resized(opts.size, c);
  }
  return { view, c, draw: () => view.render(c) };
}
const click = async (root, id, c, which = "on_click") => {
  const el = byId(root, id);
  assert.ok(el, `no ${id} in ${ids(root).join(", ")}`);
  assert.ok(el.handlers[which], `${id} has no ${which}`);
  el.handlers[which]({}, c);
  await settle();
};
const sent = () => world.execs.filter((e) => e[0] === "osascript").map((e) => e[1].slice(3)).filter((a) => !["state", "wait", "art"].includes(a[0]));
const icons = (root) => [...nodes(root)].filter((n) => n.kind === "svg").map((n) => n.arg.replace(/^mods\/spotify\/|\.svg$/g, ""));

test("status bar: cover, song, artist, prev / play / next, and the song's line under it", async () => {
  const { draw } = await mount();
  const root = draw();
  assert.deepEqual(ids(root).filter((id) => !/-\d|bars/.test(id)), ["root", "chip", "chip-prev", "chip-play", "chip-next"]);
  assert.match(text(root), /Midnight City/);
  assert.match(text(root), /M83/);
  assert.equal(byId(root, "chip").tip, "Midnight City · M83 · Hurry Up, We're Dreaming · 1:14 of 4:03");
  assert.deepEqual(icons(root), ["prev", "pause", "next"]);
  const cover = [...nodes(root)].find((n) => n.kind === "image");
  assert.match(cover.arg, /^data\/spotify\/art\/[0-9a-f]{16}\.jpg$/, "the cover, from Herdr's data folder");
  const line = [...nodes(root)].find((n) => /^strip-line-/.test(n.idValue ?? ""));
  assert.ok(line, "the line along the foot");
  assert.ok(line.calls.some((c) => c[0] === "transition"), "drawn by the GPU, not by a timer");
});

test("the chip lets go of what doesn't fit: next and prev, then the words, then play", async () => {
  const at = async (width) => {
    const { draw } = await mount({ size: { width, height: 28 } });
    const root = draw();
    return { ids: ids(root).filter((id) => /^chip-(prev|play|next)$/.test(id)), text: text(root) };
  };
  assert.deepEqual((await at(320)).ids, ["chip-prev", "chip-play", "chip-next"]);
  const words = await at(200);
  assert.deepEqual(words.ids, ["chip-play"]);
  assert.match(words.text, /Midnight City/);
  assert.doesNotMatch(words.text, /M83/);
  const play = await at(110);
  assert.deepEqual(play.ids, ["chip-play"]);
  assert.doesNotMatch(play.text, /Midnight/);
  assert.deepEqual((await at(60)).ids, []);
});

test("a click opens the player window, a second click closes it; a right-click opens the menu", async () => {
  const { draw, c } = await mount();
  await click(draw(), "chip", c);
  assert.deepEqual(world.overlays.at(-1), { mod: "spotify", kind: "window", key: "spotify-player", width: 340, props: { view: "player" } });
  await click(draw(), "chip", c);
  assert.deepEqual(world.closed, ["o1"]);
  await click(draw(), "chip", c, "on_mouse_down:right");
  assert.deepEqual(world.overlays.at(-1), { mod: "spotify", kind: "popup", width: MENU.width, height: menuHeight({ note: false }), props: { view: "menu" } });
  assert.equal(c.stopped, 1, "the right-click is the chip's");
});

test("play shows paused at once; next brings the next song", async () => {
  const { draw, c } = await mount();
  const v = c.notified;
  await click(draw(), "chip-play", c);
  assert.deepEqual(sent(), [["playpause"]]);
  assert.ok(c.notified > v);
  assert.deepEqual(icons(draw()), ["prev", "play", "next"]);
  assert.ok(c.stopped >= 1, "a button's click doesn't also open the player");
  assert.equal(world.overlays.length, 0);
  await click(draw(), "chip-next", c);
  assert.match(text(draw()), /Lisztomania/);
  assert.match(text(draw()), /Phoenix/);
});

test("the wheel turns the volume, as one command once it stops", async () => {
  const { draw, c } = await mount();
  const chip = byId(draw(), "chip");
  chip.handlers.on_scroll_wheel({ delta_lines: { y: 1 } }, c);
  chip.handlers.on_scroll_wheel({ delta_lines: { y: 1 } }, c);
  assert.match(text(draw()), /Volume 80%/, "it says so in the artist's place");
  await settle();
  assert.deepEqual(sent(), [["volume", "80"]]);
  // A trackpad counts pixels.
  chip.handlers.on_scroll_wheel({ delta: { y: -12 } }, c);
  chip.handlers.on_scroll_wheel({ delta: { y: -12 } }, c);
  await settle();
  assert.deepEqual(sent().at(-1), ["volume", "75"]);
});

test("a sidebar: a row, with the room for it a card with every button, and a rail when narrow", async () => {
  const row = (await mount({ props: { spot: "left" }, size: { width: 280, height: 64 } })).draw();
  assert.ok(byId(row, "row"));
  assert.ok(byId(row, "row-play"));
  assert.match(text(row), /Midnight City/);

  const { draw, c } = await mount({ props: { spot: "left" }, size: { width: 280, height: 172 } });
  const card = draw();
  for (const id of ["card-head", "c-shuffle", "c-prev", "c-play", "c-next", "c-repeat"]) assert.ok(byId(card, id), id);
  assert.match(text(card), /1:14/);
  assert.match(text(card), /-2:49|4:03/);
  assert.match(text(card), /Hurry Up, We're Dreaming/);
  assert.ok(c.timers.some((t) => t.ms === 1000), "the times move once a second");
  await click(card, "c-shuffle", c);
  assert.deepEqual(sent(), [["shuffle", "true"]]);
  const seek = byId(draw(), "card-seek");
  seek.handlers["on_mouse_down:left"]({ position: { x: 140 }, local_position: { x: 128 }, bounds: { x: 12, y: 0, width: 256, height: 14 } }, c);
  await settle();
  const [cmd, to] = sent().at(-1);
  assert.equal(cmd, "seek");
  assert.ok(Math.abs(Number(to) - 243.9 / 2) < 2, `half way through (${to})`);

  const rail = (await mount({ props: { spot: "left" }, size: { width: 90, height: 172 } })).draw();
  assert.ok(byId(rail, "rail"));
  assert.doesNotMatch(text(rail), /Midnight/);
});

test("floating: cover, song and the three buttons", async () => {
  reset({ props: { spot: "float" } });
  world.placement = { floating: true };
  const c = cx();
  const view = new Spotify();
  view.init(world.props, c);
  await settle();
  const root = view.render(c);
  for (const id of ["float", "float-prev", "float-play", "float-next"]) assert.ok(byId(root, id), id);
});

test("the player window: everything, and the keys", async () => {
  const { view, draw, c } = await mount({ props: { view: "player", overlay: "o9" } });
  const root = draw();
  for (const id of ["p-menu", "p-close", "p-seek-thumb", "c-shuffle", "c-prev", "c-play", "c-next", "c-repeat", "p-mute", "p-volume-thumb", "p-open", "p-copy"]) assert.ok(byId(root, id), id);
  assert.match(text(root), /Hurry Up, We're Dreaming/);
  assert.match(text(root), /⌥⌘P/, "the key that opens it");
  assert.ok([...nodes(root)].some((n) => n.kind === "paint_path"), "the wash behind it is painted natively");
  assert.ok(c.focused >= 1, "it takes the keyboard");
  assert.equal(view.seekState.value(), Math.round((74 / 243.9) * 1000), "the slider is where the song is");
  assert.equal(view.volumeState.value(), 70);

  view.seekState.drag(500, c);
  await settle();
  assert.deepEqual(sent().at(-1), ["seek", String(243.9 / 2)]);
  view.volumeState.drag(35, c);
  await settle();
  assert.deepEqual(sent().at(-1), ["volume", "35"]);

  const key = async (keystroke) => {
    byId(draw(), "root").handlers.on_key_down({ keystroke }, c);
    await settle();
    return sent().at(-1);
  };
  assert.deepEqual(await key("space"), ["playpause"]);
  assert.deepEqual(await key("n"), ["next"]);
  assert.deepEqual(await key("p"), ["previous"]);
  assert.deepEqual(await key("s"), ["shuffle", "true"]);
  assert.deepEqual(await key("r"), ["repeat", "true"]);
  await key("escape");
  assert.deepEqual(world.closed, ["o9"]);

  await click(draw(), "p-copy", c);
  assert.equal(world.copied, "https://open.spotify.com/track/demo2lisztomania");
  assert.match(text(draw()), /Link copied/);
});

test("the menu: places, sidebar style, the settings, and Herdr's own layouts are copied first", async () => {
  const { draw, c } = await mount({ props: { view: "menu", overlay: "o2" }, layout: LAYOUT });
  let root = draw();
  assert.equal(byId(root, "spot-status").handlers.on_click !== undefined, true);
  assert.equal(byId(root, "spot-right").handlers.on_click, undefined, "no right sidebar here: not offered");
  assert.match(byId(root, "spot-right").tip, /right sidebar/);
  await click(root, "spot-left", c);
  assert.equal(world.runs.at(-1)[0], "layout.set");
  assert.ok(JSON.stringify(world.layout).includes('"spotify-left"'));
  root = draw();
  const ticked = (el) => el.kids.some((k) => k.kind === "svg" && /check/.test(k.arg));
  assert.ok(ticked(byId(root, "spot-left")), "ticked");
  assert.deepEqual([ticked(byId(root, "side-row")), ticked(byId(root, "side-card"))], [true, false], "the menu ticks what the layout shows");
  await click(root, "side-card", c);
  assert.deepEqual([ticked(byId(draw(), "side-row")), ticked(byId(draw(), "side-card"))], [false, true]);
  assert.equal(world.shared["spotify.sidebar"], "card");
  assert.ok(JSON.stringify(world.layout).includes(`"px":${SIZES.card}`), "the sidebar's player grows into a card");
  await click(draw(), "menu-notify", c);
  assert.equal(world.shared["spotify.notify"], true);
  await click(draw(), "menu-tint", c);
  assert.equal(world.shared["spotify.tint"], false);
  await click(draw(), "spot-left", c);
  assert.ok(!JSON.stringify(world.layout).includes('"spotify-left"'), "a second click takes it out");

  const herdrs = await mount({ props: { view: "menu", overlay: "o2" }, layout: LAYOUT, layoutName: "main" });
  root = herdrs.draw();
  assert.match(text(root), /read-only, so your first pick makes a copy \(main-spotify\)/);
  await click(root, "spot-status", herdrs.c);
  assert.deepEqual(world.runs.map((r) => r[0]), ["layout.clone", "layout.set"]);
  assert.equal(world.runs[0][1].as, "main-spotify");
});

test("the first ⌥⌘P puts the player in the status bar and opens the window; later ones only toggle the window", async () => {
  await mount({ props: { overlay: "o1" }, layout: LAYOUT });
  assert.equal(world.runs[0][0], "layout.set");
  assert.ok(JSON.stringify(world.runs[0][1].layout).includes('"spotify-status"'));
  assert.equal(world.shared["spotify.placed"], true);
  assert.deepEqual(world.closed, ["o1"], "the launcher closes itself");
  assert.equal(world.overlays.at(-1).props.view, "player");
  assert.equal(sent().length, 0, "and asks Spotify nothing");

  await mount({ props: { overlay: "o1" }, layout: LAYOUT, shared: { "spotify.placed": true } });
  assert.equal(world.runs.length, 0, "taken out once, it stays out");
  // On one of Herdr's own layouts the window opens, and the menu does the placing.
  await mount({ props: { overlay: "o1" }, layout: LAYOUT, layoutName: "main" });
  assert.equal(world.runs.length, 0);
  assert.equal(world.overlays.at(-1).props.view, "player");
});

test("Spotify closed: a placed player gives its room back, and takes it again when Spotify opens", async () => {
  const { view, draw, c } = await mount({ state: closedNow(), size: { width: 320, height: 28 } });
  assert.deepEqual(world.runs.at(-1), ["layout.resize", { id: "spotify-status", px: 1 }]);
  view.ui({}).act.resized({ width: 1, height: 28 }, c);
  assert.deepEqual(ids(draw()), ["root"], "nothing drawn in the pixel left");
  world.spotify = playingNow();
  world.wake();
  await settle();
  assert.deepEqual(world.runs.at(-1), ["layout.resize", { id: "spotify-status", px: SIZES.status }]);
});

test("Spotify closed, with hiding off: play opens it in the background", async () => {
  const { draw, c } = await mount({ state: closedNow(), shared: { "spotify.hide": false } });
  const root = draw();
  assert.equal(world.runs.length, 0);
  assert.match(text(root), /Spotify/);
  assert.equal(byId(root, "chip-play").tip, "Open Spotify and play");
  await click(root, "chip-play", c);
  assert.deepEqual(sent(), [["launch"]]);
  assert.match(text(draw()), /Midnight City/);
});

test("macOS saying no: the chip says what to do, and a press says where", async () => {
  const { draw, c } = await mount({ state: deniedNow() });
  const root = draw();
  assert.match(byId(root, "chip").tip, /Privacy & Security › Automation/);
  const player = await mount({ props: { view: "player", overlay: "o3" }, state: deniedNow() });
  assert.match(text(player.draw()), /Turn on Spotify under Herdr/);
  await click(player.draw(), "p-go", player.c);
  assert.deepEqual(world.execs.at(-1).slice(0, 2), ["open", ["x-apple.systempreferences:com.apple.preference.security?Privacy_Automation"]]);
  void c;
});

test("off macOS the player says so and runs nothing", async () => {
  const { draw } = await mount({ props: { view: "player" }, platform: "linux" });
  assert.match(text(draw()), /works on macOS only/);
  assert.equal(world.execs.length, 0);
});

test("herdr-app check runs init: nothing starts", async () => {
  await mount({ checking: true });
  assert.equal(world.execs.length, 0);
  await mount({ props: { overlay: "o1" }, checking: true, layout: LAYOUT });
  assert.equal(world.runs.length, 0);
  assert.equal(world.overlays.length, 0);
});

test("a new song is a notification, when asked for and Herdr is in front", async () => {
  await mount({ shared: { "spotify.notify": true } });
  world.spotify = playingNow({ track: SECOND, position: 0 });
  world.wake();
  await settle();
  assert.equal(world.notes.length, 1);
  assert.equal(world.notes[0].title, "Lisztomania");
  assert.equal(world.notes[0].body, "Phoenix · Wolfgang Amadeus Phoenix");
  assert.deepEqual(world.notes[0].action, { name: "mod.open", args: { name: "spotify" } });

  await mount();
  world.spotify = playingNow({ track: SECOND, position: 0 });
  world.wake();
  await settle();
  assert.equal(world.notes.length, 0, "off by default");
});

test("a key reaches every copy, and one of them acts on it", async () => {
  reset();
  const a = cx();
  const b = cx();
  const one = new Spotify();
  const two = new Spotify();
  one.init(world.props, a);
  two.init(world.props, b);
  await settle();
  world.command("next");
  await settle();
  assert.deepEqual(sent(), [["next"]]);
  world.command("panel");
  await settle();
  assert.equal(world.overlays.filter((o) => o.props?.view === "player").length, 1);
});

test("one copy listens to Spotify; the others hear it through the feed", async () => {
  reset();
  const a = cx();
  const b = cx();
  new Spotify().init(world.props, a);
  new Spotify().init(world.props, b);
  await settle();
  assert.equal(world.execs.filter((e) => e[1]?.[3] === "wait").length, 1);
});

test("a player window already open (opened elsewhere, or before the mod reloaded) closes with the key", async () => {
  await mount({ props: { view: "player", overlay: "o7" } });
  world.command("panel");
  await settle();
  assert.deepEqual(world.closed, ["o7"]);
  assert.equal(world.overlays.length, 0, "not a second window");
});

test("inkOn: dark ink on a light disc, white on a dark one, never the theme's transparent background", async () => {
  const { inkOn } = await import("../mods/spotify/views.js");
  assert.equal(inkOn("#cfb580"), "#111111");
  assert.equal(inkOn("#1db954"), "#111111");
  assert.equal(inkOn("#3b2a6e"), "#ffffff");
  assert.equal(inkOn("#0d0d1500"), "#ffffff");
  assert.equal(inkOn(null), "#ffffff");
});

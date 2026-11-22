// Every builder method the views call exists in the gpui-kit Herdr ships. The stub builder
// accepts any name, so without this a typo would only show up in the app. Herdr writes
// gpui-kit.d.ts into ~/.config/herdr-app (and into each mod folder); where neither exists
// (CI), the test is skipped.
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { methods, nodes } from "gpui-kit";
import { SliderState } from "gpui-base";
import * as views from "../mods/spotify/views.js";
import { parse, summarize } from "../mods/spotify/model.js";
import { SPOTS } from "../mods/spotify/placement.js";
import { NOW, playing, paused, closed, denied, line, track } from "./fixtures/player.mjs";

const candidates = [new URL("../mods/spotify/gpui-kit.d.ts", import.meta.url).pathname, `${process.env.HERDR_APP_HOME ?? `${homedir()}/.config/herdr-app`}/gpui-kit.d.ts`];
const dts = candidates.find((p) => existsSync(p));

// Every state, so every branch of every view is drawn.
function models() {
  const art = { path: "data/spotify/art/0123456789abcdef.jpg", colors: { accent: "#9571f4", wash: "#211641" } };
  const sum = (state, opts = {}) => summarize(state && parse(line(state)), { now: NOW, ...opts });
  return [
    sum(playing(), { art }),
    sum(playing({ shuffle: true, repeat: true, volume: 0 }), { art: { path: art.path, colors: null } }),
    sum(paused({ volume: 30 })),
    sum(playing({ track: track({ id: "spotify:ad:00000000", name: "Spotify", artist: "", album: "" }) })),
    sum(playing({ track: track({ id: "spotify:episode:4rOoJ6Egrf8K2IrywzwOMk", artist: "", album: "A Show" }) })),
    sum(playing(), { pending: { playing: false, at: NOW, until: NOW + 2000 } }),
    sum(closed()),
    sum({ ok: true, running: true, state: "stopped", track: null }),
    sum({ ok: true, running: false, installed: false }),
    sum(denied()),
    sum({ ok: false, error: "boom", code: -1 }),
    summarize(null, { now: NOW }),
    summarize(null, { now: NOW, unsupported: true }),
    summarize(null, { now: NOW, error: "spawn osascript ENOENT" }),
  ];
}

function trees() {
  const out = [];
  const t = new Proxy({}, { get: () => "#808080" });
  const act = new Proxy({}, { get: () => () => {} });
  for (const m of models()) {
    const base = { t, m, mono: "JetBrains Mono", act, accent: "#9571f4", onAccent: "#101010", wash: "#211641", rev: "1-300-true", step: 1, runFor: 1000, overlay: "o1", key: "⌥⌘P", tint: true, hide: true, notify: false, side: { row: true, card: false }, flash: null, focus: null };
    for (const flash of [null, "Volume 60%"]) {
      for (const width of [320, 200, 110, 60, 20]) out.push(views.strip({ ...base, flash, width, height: 28, spot: "status" }));
      for (const [width, height] of [[300, 64], [120, 64], [300, 172], [90, 172]]) out.push(views.row({ ...base, flash, width, height, spot: "left" }), views.card({ ...base, flash, width, height, spot: "left" }));
      out.push(views.floating({ ...base, flash, width: views.FLOAT_WIDTH, height: 64, spot: "float" }));
    }
    out.push(views.blank({ ...base, width: 1, height: 28, spot: "status" }));
    const seek = SliderState.new({ min: 0, max: 1000, step: 1, value: 300 });
    const volume = SliderState.new({ min: 0, max: 100, step: 1, value: 70 });
    for (const sliders of [{ seek, volume }, { seek: null, volume: null }]) {
      out.push(views.player({ ...base, ...sliders, width: views.PLAYER.width, focus: { focus() {} }, scrub: 100, scrubFrac: 0.4, volumeNow: 40 }));
      out.push(views.player({ ...base, ...sliders, overlay: null, key: "", width: views.PLAYER.width }));
    }
    const spots = Object.fromEntries(SPOTS.map((s, i) => [s.id, { on: i === 0, enabled: i !== 1, why: "no room" }]));
    out.push(views.menu({ ...base, width: null, note: "a copy", spots }), views.menu({ ...base, width: views.MENU.width, note: null, side: { row: true, card: true }, tint: false, spots }));
  }
  return out;
}

test("the views only call methods gpui-kit has", { skip: !dts && "no gpui-kit.d.ts here" }, () => {
  const source = readFileSync(dts, "utf8");
  const known = new Set([...source.matchAll(/^\s+([a-z_][a-z0-9_]*)\s*(?:<[^>]*>)?\s*\(/gm)].map((m) => m[1]));
  const all = trees();
  const used = new Set();
  for (const tree of all) for (const name of methods(tree)) used.add(name);
  assert.deepEqual([...used].filter((name) => !known.has(name)).sort(), [], `not in ${dts}`);

  // A method whose every declaration needs an argument, called with none: GPUI fails the
  // whole render on it.
  const needs = new Map();
  for (const [, name, params] of source.matchAll(/^\s+([a-z_][a-z0-9_]*)\s*(?:<[^>]*>)?\s*\(([^)]*)\)/gm)) {
    const required = params.split(",").map((p) => p.trim()).filter((p) => p && !p.startsWith("this") && !p.startsWith("...") && !/^\w+\?/.test(p));
    needs.set(name, (needs.get(name) ?? true) && required.length > 0);
  }
  const bare = new Set();
  for (const tree of all) for (const n of nodes(tree)) for (const [name, ...args] of n.calls ?? []) if (args.length === 0 && needs.get(name)) bare.add(name);
  assert.deepEqual([...bare].sort(), [], "called without the argument gpui-kit requires");
});

test("every icon the views name is in the mod folder", () => {
  const missing = new Set();
  for (const tree of trees()) {
    for (const n of nodes(tree)) {
      if (n.kind !== "svg") continue;
      const file = new URL(`../${n.arg}`, import.meta.url).pathname;
      if (!existsSync(file)) missing.add(n.arg);
    }
  }
  assert.deepEqual([...missing], []);
});

test("ids are unique within each drawing (GPUI keys state by them)", () => {
  for (const tree of trees()) {
    const seen = new Map();
    for (const n of nodes(tree)) if (n.idValue) seen.set(n.idValue, (seen.get(n.idValue) ?? 0) + 1);
    const twice = [...seen].filter(([, k]) => k > 1).map(([id]) => id);
    assert.deepEqual(twice, []);
  }
});

test("the menu's popup is as tall as what it lists", () => {
  const { MENU, menuHeight } = views;
  const rows = SPOTS.length + 2 + 3 + 2;
  assert.equal(menuHeight({ note: false }), MENU.pad + rows * MENU.row + 2 * MENU.title + 3 * MENU.rule);
  assert.equal(menuHeight({ note: true }) - menuHeight({ note: false }), MENU.note);
});

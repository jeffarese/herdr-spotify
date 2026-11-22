// scripts/install.py against a throwaway app home: the key and the layouts.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { addSpot, availability, SPOTS } from "../mods/spotify/placement.js";

const SCRIPT = new URL("../scripts/install.py", import.meta.url).pathname;
const MAIN = {
  id: "root",
  type: "row",
  children: [
    { id: "sidebar", type: "column", size: { px: 240 }, children: [{ id: "spaces", type: "block", content: { mod: "spaces" } }] },
    {
      id: "work",
      type: "column",
      children: [
        { id: "tabs", type: "block", size: { px: 30 }, content: { mod: "tabs" }, window_drag: true },
        { id: "main", type: "block", content: { tab: "active" } },
        { id: "status", type: "block", size: { px: 28 }, content: { mod: "workspace-status" } },
      ],
    },
    { id: "sidebar-right", type: "column", size: { px: 300 }, children: [{ id: "stats", type: "block", content: { mod: "stats" } }] },
  ],
};

function appHome() {
  const home = mkdtempSync(join(tmpdir(), "herdr-spotify-"));
  mkdirSync(join(home, "layouts"));
  writeFileSync(join(home, "installed.json"), JSON.stringify({ "layout:main": {}, agents: {} }));
  return home;
}
const py = (home, ...args) => execFileSync("python3", [SCRIPT, ...args], { env: { ...process.env, HERDR_APP_HOME: home }, encoding: "utf8" });
const json = (p) => JSON.parse(readFileSync(p, "utf8"));

test("keys: binds ⌥⌘P once, leaves a taken key alone, and takes back only its own", () => {
  const home = appHome();
  try {
    const keys = join(home, "keys.json");
    writeFileSync(keys, JSON.stringify({ global: { "cmd-k": "app.palette" }, terminal: {} }));
    py(home, "keys", "add");
    py(home, "keys", "add");
    assert.deepEqual(json(keys).global, { "cmd-k": "app.palette", "cmd-alt-p": "mod.open:spotify" });
    py(home, "keys", "remove");
    assert.deepEqual(json(keys).global, { "cmd-k": "app.palette" });
    writeFileSync(keys, JSON.stringify({ global: { "cmd-alt-p": "tab.new" } }));
    assert.match(py(home, "keys", "add"), /already yours/);
    py(home, "keys", "remove");
    assert.deepEqual(json(keys).global, { "cmd-alt-p": "tab.new" });
    // Bound to another key by the person: nothing to add.
    writeFileSync(keys, JSON.stringify({ global: { f9: "mod.open:spotify" } }));
    py(home, "keys", "add");
    assert.deepEqual(json(keys).global, { f9: "mod.open:spotify" });
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("keys: no keys.json means no file is created (it would drop Herdr's defaults)", () => {
  const home = appHome();
  try {
    py(home, "keys", "add");
    assert.equal(existsSync(join(home, "keys.json")), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("layouts: --remove takes the player out of every personal layout, exactly as the menu put it in", () => {
  const home = appHome();
  try {
    let mine = MAIN;
    for (const s of SPOTS) if (availability(mine, s.id).ok) mine = addSpot(mine, s.id);
    assert.ok(JSON.stringify(mine).includes("spotify-wrap-status") && JSON.stringify(mine).includes("spotify-wrap-tabs") && mine.floating.length === 1);
    // The window's own copy is not a placed player: a layout that holds one keeps it.
    mine.children[1].children.push({ id: "keep", type: "block", content: { mod: "spotify", props: { view: "player" } } });
    const expected = structuredClone(MAIN);
    expected.children[1].children.push(mine.children[1].children.at(-1));
    writeFileSync(join(home, "layouts", "mine.json"), JSON.stringify(mine));
    writeFileSync(join(home, "layouts", "plain.json"), JSON.stringify(MAIN));
    // Herdr's own layout is never touched, even if something put the mod there.
    const herdrs = addSpot(MAIN, "left");
    writeFileSync(join(home, "layouts", "main.json"), JSON.stringify(herdrs));
    const out = py(home, "layouts", "remove");
    assert.deepEqual(json(join(home, "layouts", "mine.json")), expected);
    assert.deepEqual(json(join(home, "layouts", "main.json")), herdrs);
    assert.ok(existsSync(join(home, "layouts", "mine.json.before-spotify")), "the old file is kept");
    assert.equal(existsSync(join(home, "layouts", "plain.json.before-spotify")), false, "a layout without the player is left alone");
    assert.match(out, /out of mine/);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("install.sh copies the mod (not the editor's type files) and --remove deletes it and its covers", { skip: process.platform === "win32" }, () => {
  const home = appHome();
  try {
    mkdirSync(join(home, "mods"));
    writeFileSync(join(home, "keys.json"), JSON.stringify({ global: {} }));
    const sh = new URL("../install.sh", import.meta.url).pathname;
    // No herdr-app on the PATH: the installer skips the check and the opening.
    const env = { ...process.env, HERDR_APP_HOME: home, PATH: "/usr/bin:/bin", HOME: home };
    execFileSync("/bin/sh", [sh], { env, encoding: "utf8" });
    const dest = join(home, "mods", "spotify");
    for (const f of ["main.js", "views.js", "feed.js", "model.js", "placement.js", "mod.json", "macos.jxa", "play.svg"]) assert.ok(existsSync(join(dest, f)), f);
    for (const f of ["gpui-kit.d.ts", "jsconfig.json"]) assert.equal(existsSync(join(dest, f)), false, f);
    assert.equal(json(join(home, "keys.json")).global["cmd-alt-p"], "mod.open:spotify");
    mkdirSync(join(home, "data", "spotify", "art"), { recursive: true });
    execFileSync("/bin/sh", [sh, "--remove"], { env, encoding: "utf8" });
    assert.equal(existsSync(dest), false);
    assert.equal(existsSync(join(home, "data", "spotify")), false);
    assert.equal(json(join(home, "keys.json")).global["cmd-alt-p"], undefined);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

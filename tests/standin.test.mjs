// The demo's stand-in for osascript (docs/demo/standin): it answers as the real helper does, so
// the pictures show what the mod would.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile, execFileSync } from "node:child_process";
import { promisify } from "node:util";
import { parse } from "../mods/spotify/model.js";

const STANDIN = new URL("../docs/demo/standin/osascript", import.meta.url).pathname;
const HELPER = "/x/.config/herdr-app/mods/spotify/macos.jxa";

function place() {
  const dir = mkdtempSync(join(tmpdir(), "herdr-spotify-standin-"));
  const env = { ...process.env, SPOTIFY_STANDIN: join(dir, "spotify.json") };
  const ask = (...args) => parse(execFileSync(STANDIN, ["-l", "JavaScript", HELPER, ...args], { env, encoding: "utf8" }));
  const later = (...args) => promisify(execFile)(STANDIN, ["-l", "JavaScript", HELPER, ...args], { env, encoding: "utf8" }).then((r) => parse(r.stdout));
  return { dir, env, ask, later, done: () => rmSync(dir, { recursive: true, force: true }) };
}

test("the stand-in plays a queue of real songs, and every button works", () => {
  const p = place();
  try {
    const s = p.ask("state");
    assert.equal(s.ok, true);
    assert.equal(s.state, "playing");
    assert.equal(s.track.name, "Midnight City");
    assert.match(s.track.art, /^https:\/\/is1-ssl\.mzstatic\.com\//);
    assert.equal(p.ask("playpause").state, "paused");
    assert.equal(p.ask("next").track.name, "Lisztomania");
    assert.ok(p.ask("seek", "120").position >= 120);
    assert.equal(p.ask("volume", "35").volume, 35);
    assert.equal(p.ask("shuffle", "true").shuffle, true);
    assert.equal(p.ask("previous").track.name, "Lisztomania", "past 3 s, previous starts the song again");
    assert.equal(p.ask("previous").track.name, "Midnight City");
    assert.equal(p.ask("quit").running, false);
    assert.equal(p.ask("next").running, false, "closed, buttons do nothing");
    assert.equal(p.ask("launch").state, "playing");
    p.ask("copy", "https://open.spotify.com/track/x");
  } finally {
    p.done();
  }
});

test("a song that ends gives way to the next", () => {
  const p = place();
  try {
    const at = Date.now() / 1000 - 10;
    writeFileSync(p.env.SPOTIFY_STANDIN, JSON.stringify({ running: true, index: 0, playing: true, pos: 238.8 - 5, at, shuffle: false, repeat: false, volume: 70 }));
    const s = p.ask("state");
    assert.equal(s.track.name, "Midnight City");
    assert.ok(s.position >= 4 && s.position < 7, `5 s into the next song (${s.position})`);
  } finally {
    p.done();
  }
});

test("wait sleeps until something changes, as the real helper does", async () => {
  const p = place();
  try {
    p.ask("state");
    const waiting = p.later("wait", "10");
    await new Promise((r) => setTimeout(r, 400));
    p.ask("next");
    const s = await waiting;
    assert.equal(s.track.name, "Lisztomania");
  } finally {
    p.done();
  }
});

test("any other osascript goes to the real one", { skip: process.platform !== "darwin" && "macOS only" }, () => {
  assert.equal(execFileSync(STANDIN, ["-e", "return 6 * 7"], { encoding: "utf8" }).trim(), "42");
});

// The shared reader: its own calls, answers out of order, the listener's lease, presses that
// show at once, and the cover fetched once.
import test from "node:test";
import assert from "node:assert/strict";
import { createFeed, PENDING_FOR, WAIT_FOR, CLAIM_FOR } from "../mods/spotify/feed.js";
import { NOW, playing, paused, closed, denied, line, track } from "./fixtures/player.mjs";

// A machine whose helper answers from `answers` (a function of the command, or a fixed state).
function machine(answer = () => playing()) {
  const calls = [];
  const clock = { now: NOW };
  const pending = [];
  const deps = {
    now: () => clock.now,
    appHome: () => "/home/me/.config/herdr-app",
    exec: async (cmd, args, opts) => {
      calls.push({ cmd, args, opts });
      const command = args[3];
      const out = answer(command, args.slice(4));
      if (out instanceof Error) throw out;
      if (out && typeof out.then === "function") return out;
      return { code: 0, stdout: typeof out === "string" ? out : line(out), stderr: "" };
    },
  };
  return { feed: createFeed(deps), calls, clock, pending };
}
const commands = (calls) => calls.filter((c) => c.cmd === "osascript").map((c) => c.args.slice(3));

test("refresh asks the helper by its path in the mod folder and keeps the answer", async () => {
  const { feed, calls } = machine();
  const v = feed.version;
  await feed.refresh();
  assert.deepEqual(calls[0].args.slice(0, 4), ["-l", "JavaScript", "/home/me/.config/herdr-app/mods/spotify/macos.jxa", "state"]);
  assert.equal(feed.player.track.name, "Midnight City");
  assert.ok(feed.version > v, "news wakes the copies");
  const m = feed.summary(NOW, true);
  assert.equal(m.kind, "playing");
});

test("a playing song that moves on as expected is not news; a jump, a pause or a new song is", async () => {
  let state = playing({ position: 74, at: NOW });
  const { feed, clock } = machine(() => state);
  await feed.refresh();
  const v = feed.version;
  clock.now = NOW + 15_000;
  state = playing({ position: 89, at: NOW + 15_000 });
  await feed.refresh();
  assert.equal(feed.version, v, "15 s later, 15 s further: nothing to redraw");
  state = playing({ position: 30, at: NOW + 15_000 });
  await feed.refresh();
  assert.ok(feed.version > v, "a seek in Spotify is news");
  const w = feed.version;
  state = paused({ position: 30, at: NOW + 15_000 });
  await feed.refresh();
  assert.ok(feed.version > w);
  const x = feed.version;
  state = paused({ track: track({ id: "spotify:track:other", name: "Other" }) });
  await feed.refresh();
  assert.ok(feed.version > x);
});

test("an answer that comes back after a later one is dropped", async () => {
  const gates = [];
  const { feed } = machine(() => new Promise((resolve) => gates.push(resolve)));
  const first = feed.refresh();
  const second = feed.refresh();
  gates[1]({ code: 0, stdout: line(paused({ position: 10 })), stderr: "" });
  await second;
  gates[0]({ code: 0, stdout: line(playing({ position: 5 })), stderr: "" });
  await first;
  assert.equal(feed.player.state, "paused");
});

test("a helper that can't run is an error, not a crash; the next good answer clears it", async () => {
  let fail = true;
  const { feed } = machine(() => (fail ? new Error("spawn osascript ENOENT") : playing()));
  await feed.refresh();
  assert.equal(feed.player, null);
  assert.match(feed.error, /ENOENT/);
  assert.equal(feed.summary(NOW, true).kind, "error");
  fail = false;
  await feed.refresh();
  assert.equal(feed.error, null);
  assert.equal(feed.summary(NOW, true).kind, "playing");
});

test("macOS refusing Herdr control of Spotify shows as such", async () => {
  const { feed } = machine(() => denied());
  await feed.refresh();
  assert.equal(feed.summary(NOW, true).kind, "denied");
});

test("one listener at a time; another takes over when it lets go or its lease runs out", () => {
  const { feed, clock } = machine();
  assert.equal(feed.lead("a"), true);
  assert.equal(feed.lead("b"), false);
  assert.equal(feed.lead("a"), true, "the listener renews");
  feed.release("b");
  assert.equal(feed.lead("b"), false, "only the listener lets go");
  feed.release("a");
  assert.equal(feed.lead("b"), true);
  clock.now += (WAIT_FOR + 16) * 1000;
  assert.equal(feed.lead("c"), true, "a listener that went quiet is replaced");
});

test("wait asks the helper to wait, with a timeout past the helper's own", async () => {
  const { feed, calls } = machine((cmd) => (cmd === "wait" ? { ...paused(), woke: "spotify" } : playing()));
  await feed.refresh();
  assert.equal(await feed.wait(), true);
  const w = calls.find((c) => c.args[3] === "wait");
  assert.deepEqual(w.args.slice(3), ["wait", String(WAIT_FOR)]);
  assert.ok(w.opts.timeout > WAIT_FOR * 1000);
  assert.equal(feed.player.state, "paused", "what the wait brings back wins over older answers");
});

test("a press shows at once, and Spotify's answer replaces it", async () => {
  let resolve;
  const { feed, clock } = machine((cmd) => (cmd === "playpause" ? new Promise((r) => (resolve = r)) : playing()));
  await feed.refresh();
  const v = feed.version;
  const press = feed.toggle();
  assert.ok(feed.version > v, "the copies redraw before Spotify answers");
  assert.equal(feed.summary(clock.now, true).kind, "paused", "paused at once");
  resolve({ code: 0, stdout: line(paused()), stderr: "" });
  assert.deepEqual(await press, { ok: true });
  assert.equal(feed.pending, null, "Spotify agreed: nothing pending");
  assert.equal(feed.summary(clock.now, true).kind, "paused");
});

test("a press Spotify never confirms runs out", async () => {
  const { feed, clock } = machine((cmd) => (cmd === "playpause" ? playing() : playing()));
  await feed.refresh();
  await feed.toggle();
  assert.equal(feed.summary(clock.now, true).kind, "paused", "still shown as asked");
  clock.now += PENDING_FOR + 1;
  assert.equal(feed.summary(clock.now, true).kind, "playing", "then what Spotify says");
});

test("a double press is one press", async () => {
  let resolve;
  const { feed, calls } = machine((cmd) => (cmd === "next" ? new Promise((r) => (resolve = r)) : playing()));
  await feed.refresh();
  const one = feed.next();
  const two = await feed.next();
  assert.equal(two.ok, false);
  resolve({ code: 0, stdout: line(playing({ track: track({ id: "spotify:track:b" }) })), stderr: "" });
  await one;
  assert.equal(commands(calls).filter((c) => c[0] === "next").length, 1);
});

test("the buttons send what Spotify understands", async () => {
  const { feed, calls } = machine((cmd, args) => (cmd === "volume" ? playing({ volume: Number(args[0]) }) : playing()));
  await feed.refresh();
  await feed.seek(-4);
  await feed.volume(133.4);
  await feed.shuffle();
  await feed.repeat();
  await feed.previous();
  assert.deepEqual(commands(calls).slice(1), [["seek", "0"], ["volume", "100"], ["shuffle", "true"], ["repeat", "true"], ["previous"]]);
});

test("with Spotify closed, play opens it (and waits longer for it)", async () => {
  const { feed, calls } = machine((cmd) => (cmd === "launch" ? playing() : closed()));
  await feed.refresh();
  await feed.toggle();
  const launch = calls.find((c) => c.args[3] === "launch");
  assert.ok(launch, "launch, not playpause");
  assert.ok(launch.opts.timeout >= 20_000);
});

test("a refused press says why and forgets what it asked for", async () => {
  const { feed } = machine((cmd) => (cmd === "next" ? denied() : playing()));
  await feed.refresh();
  const r = await feed.next();
  assert.equal(r.ok, false);
  assert.equal(r.code, -1743);
  assert.equal(feed.pending, null);
});

test("the cover is fetched once per album, into Herdr's data folder", async () => {
  const { feed, calls } = machine((cmd) => (cmd === "art" ? { ok: true, path: "/x", pixels: "6a3fd8".repeat(144) } : playing()));
  await feed.refresh();
  assert.equal(feed.summary(NOW, true).art, null, "none before it is fetched");
  await Promise.all([feed.cover(), feed.cover()]);
  await feed.cover();
  const arts = calls.filter((c) => c.args[3] === "art");
  assert.equal(arts.length, 1);
  assert.match(arts[0].args[5], /^\/home\/me\/\.config\/herdr-app\/data\/spotify\/art\/[0-9a-f]{16}\.jpg$/);
  const m = feed.summary(NOW, true);
  assert.match(m.art, /^data\/spotify\/art\/[0-9a-f]{16}\.jpg$/, "image() takes it from Herdr's home");
  assert.ok(m.colors.accent.startsWith("#"));
});

test("a cover that fails is tried again with the next song, and nothing breaks meanwhile", async () => {
  let ok = false;
  let state = playing();
  const { feed } = machine((cmd) => (cmd === "art" ? (ok ? { ok: true, pixels: "" } : { ok: false, error: "couldn't download the cover" }) : state));
  await feed.refresh();
  await feed.cover();
  assert.equal(feed.summary(NOW, true).art, null);
  ok = true;
  state = playing({ track: track({ id: "spotify:track:b", art: "https://i.scdn.co/image/other" }) });
  await feed.refresh();
  await feed.cover();
  const m = feed.summary(NOW, true);
  assert.ok(m.art);
  assert.equal(m.colors, null, "no pixels, no color: the theme's accent");
});

test("copies share one heartbeat", async () => {
  const { feed, calls, clock } = machine();
  await feed.refresh();
  assert.equal(await feed.refreshIfStale(15_000), false, "just asked");
  clock.now += 16_000;
  const [a, b] = await Promise.all([feed.refreshIfStale(15_000), feed.refreshIfStale(15_000)]);
  assert.deepEqual([a, b].sort(), [false, true], "two copies at once ask once");
  assert.equal(commands(calls).filter((c) => c[0] === "state").length, 2);
});

test("a key reaches every copy, and one takes it; another key right after is its own press", () => {
  const { feed, clock } = machine();
  assert.equal(feed.claim("next"), true);
  assert.equal(feed.claim("next"), false, "the other copies hear the same press");
  assert.equal(feed.claim("panel"), true, "a different key at once is a press of its own");
  clock.now += CLAIM_FOR + 1;
  assert.equal(feed.claim("panel"), true, "the same key again, later, is a new press");
});

test("news is judged once per change, whichever copy asks first", () => {
  const { feed } = machine();
  const a = { id: "spotify:track:a", kind: "playing" };
  assert.equal(feed.changed(a), null, "the first song is no news");
  assert.equal(feed.changed({ ...a }), null);
  const b = { id: "spotify:track:b", kind: "playing" };
  assert.deepEqual(feed.changed(b).id, "spotify:track:a");
  assert.equal(feed.changed(b), null, "the second copy to ask hears nothing");
});

test("recovering to the same paused track clears the error in every view", async () => {
  let answer = paused();
  const { feed } = machine(() => answer);
  await feed.refresh();
  answer = new Error("helper unavailable");
  await feed.refresh();
  const failed = feed.version;
  answer = paused();
  await feed.refresh();
  assert.equal(feed.error, null);
  assert.equal(feed.version, failed + 1);
  await feed.refresh();
  assert.equal(feed.version, failed + 1);
});

test("an older cover cannot replace a newer album after skipping tracks", async () => {
  let song = playing();
  const gates = [];
  const { feed } = machine(cmd => cmd === "art" ? new Promise(resolve => gates.push(resolve)) : song);
  await feed.refresh();
  const old = feed.cover();
  song = playing({ track: track({ id: "spotify:track:b", art: "https://i.scdn.co/image/b" }) });
  await feed.refresh();
  const latest = feed.cover();
  const ok = { code: 0, stdout: '{"ok":true}' };
  gates[1](ok);
  await latest;
  const art = feed.summary(NOW, true).art;
  assert.ok(art);
  gates[0](ok);
  await old;
  assert.equal(feed.summary(NOW, true).art, art);
});

test("a cover request dropped with a closed window can be retried", async () => {
  let attempts = 0;
  const { clock, feed } = machine(cmd => cmd !== "art" ? paused()
    : ++attempts === 1 ? new Promise(() => {}) : { ok: true });
  await feed.refresh();
  void feed.cover();
  await feed.cover();
  assert.equal(attempts, 1);
  clock.now += 16000;
  await feed.cover();
  assert.ok(feed.summary(clock.now, true).art);
});

// The pure part: what the helper prints, turned into what the views draw.
import test from "node:test";
import assert from "node:assert/strict";
import { parse, clock, positionAt, summarize, linkOf, artKey, kindOf, coverColors, hsl, news, chord } from "../mods/spotify/model.js";
import { NOW, playing, paused, closed, line, track } from "./fixtures/player.mjs";

test("parse reads the helper's line, its failures, and nothing else", () => {
  const p = parse(line(playing()));
  assert.equal(p.ok, true);
  assert.equal(p.state, "playing");
  assert.equal(p.track.name, "Midnight City");
  assert.equal(p.track.duration, 243.9);
  assert.equal(p.installed, true);
  assert.deepEqual(parse('{"ok":false,"error":"Not authorized to send Apple events to Spotify.","code":-1743}'), { ok: false, error: "Not authorized to send Apple events to Spotify.", code: -1743 });
  assert.equal(parse(""), null);
  assert.equal(parse("execution error: boom (-2700)"), null);
  assert.equal(parse("null"), null);
  // The last line wins: osascript can print a warning before it.
  assert.equal(parse(`warning\n${line(paused())}`).state, "paused");
  // Odd values come back in range.
  const odd = parse(JSON.stringify({ ok: true, running: true, state: "weird", volume: 140, position: -3, track: { id: "spotify:track:x", art: "file:///etc/passwd" } }));
  assert.equal(odd.state, "stopped");
  assert.equal(odd.volume, 100);
  assert.equal(odd.position, 0);
  assert.equal(odd.track.art, "", "only http(s) covers");
  assert.equal(parse(JSON.stringify({ ok: true, running: false, installed: false })).installed, false);
});

test("clock writes minutes and seconds, and hours when there are some", () => {
  assert.equal(clock(0), "0:00");
  assert.equal(clock(83.9), "1:23");
  assert.equal(clock(600), "10:00");
  assert.equal(clock(3723), "1:02:03");
  assert.equal(clock(-5), "0:00");
  assert.equal(clock(NaN), "0:00");
});

test("the position moves on while playing, stands still while paused, and stops at the end", () => {
  const p = parse(line(playing({ position: 74, at: NOW })));
  assert.equal(positionAt(p, NOW + 10_000), 84);
  assert.equal(positionAt(p, NOW + 1_000_000), 243.9);
  const q = parse(line(paused({ position: 74, at: NOW })));
  assert.equal(positionAt(q, NOW + 10_000), 74);
  // A press shows at once: paused on the spot, or a seek.
  assert.equal(positionAt(p, NOW + 5000, { playing: false, at: NOW, until: NOW + 9000 }), 74);
  assert.equal(positionAt(p, NOW + 2000, { position: 200, at: NOW + 1000, until: NOW + 9000 }), 201);
  // A press that ran out is forgotten.
  assert.equal(positionAt(p, NOW + 10_000, { position: 200, at: NOW, until: NOW + 1 }), 84);
  assert.equal(positionAt(parse(line(closed())), NOW), 0);
});

test("summarize: a playing song", () => {
  const m = summarize(parse(line(playing({ position: 74, at: NOW }))), { now: NOW, art: { path: "data/spotify/art/x.jpg", colors: { accent: "#9571f4", wash: "#211641" } } });
  assert.equal(m.kind, "playing");
  assert.equal(m.playing, true);
  assert.equal(m.title, "Midnight City");
  assert.equal(m.artist, "M83");
  assert.equal(m.album, "Hurry Up, We're Dreaming");
  assert.equal(m.art, "data/spotify/art/x.jpg");
  assert.equal(m.colors.accent, "#9571f4");
  assert.ok(Math.abs(m.frac - 74 / 243.9) < 1e-9);
  assert.equal(Math.round(m.remaining), Math.round((243.9 - 74) * 1000));
  assert.equal(m.tip, "Midnight City · M83 · Hurry Up, We're Dreaming · 1:14 of 4:03");
  assert.equal(m.link, "https://open.spotify.com/track/demo1midnightcity");
  assert.equal(m.controls, true);
  assert.equal(m.volume, 70);
});

test("summarize: paused, and a press that hasn't been answered yet", () => {
  const p = parse(line(playing({ position: 74, at: NOW })));
  const m = summarize(p, { now: NOW + 500, pending: { playing: false, at: NOW, until: NOW + 2500 } });
  assert.equal(m.kind, "paused");
  assert.equal(m.remaining, 0, "a paused line doesn't run");
  const v = summarize(p, { now: NOW, pending: { volume: 30, shuffle: true, repeat: true, at: NOW, until: NOW + 2500 } });
  assert.deepEqual([v.volume, v.shuffle, v.repeat], [30, true, true]);
});

test("summarize: every state that isn't a song says what it is", () => {
  const kind = (player, opts = {}) => summarize(player, { now: NOW, ...opts });
  assert.equal(kind(null).kind, "loading");
  assert.equal(kind(null, { unsupported: true }).kind, "unsupported");
  assert.equal(kind(null, { error: "osascript: not found" }).kind, "error");
  const denied = kind(parse('{"ok":false,"error":"Not authorized to send Apple events to Spotify.","code":-1743}'));
  assert.equal(denied.kind, "denied");
  assert.match(denied.tip, /Privacy & Security › Automation/);
  assert.equal(kind(parse('{"ok":false,"error":"boom","code":-1}')).kind, "error");
  assert.equal(kind(parse('{"ok":true,"running":false,"installed":false}')).kind, "missing");
  const c = kind(parse(line(closed())));
  assert.equal(c.kind, "closed");
  assert.equal(c.controls, true, "play opens Spotify");
  assert.equal(kind(parse(JSON.stringify({ ok: true, running: true, state: "stopped", track: null }))).kind, "idle");
});

test("summarize: an ad, an episode and a local file", () => {
  const ad = summarize(parse(line(playing({ track: track({ id: "spotify:ad:000000012c603a6600000020316a17a1", name: "Spotify", artist: "", album: "" }) }))), { now: NOW });
  assert.equal(ad.title, "Advertisement");
  assert.equal(ad.link, null);
  const ep = summarize(parse(line(playing({ track: track({ id: "spotify:episode:4rOoJ6Egrf8K2IrywzwOMk", name: "Episode 12", artist: "", album: "A Show" }) }))), { now: NOW });
  assert.equal(ep.artist, "A Show", "an episode's show stands in for the artist");
  assert.equal(ep.album, "");
  assert.equal(ep.link, "https://open.spotify.com/episode/4rOoJ6Egrf8K2IrywzwOMk");
  assert.equal(kindOf("spotify:local:Artist:Album:Song:200"), "local");
  assert.equal(linkOf("spotify:local:Artist:Album:Song:200"), null);
});

test("artKey names each cover apart, with nothing but hex digits", () => {
  const spotify = artKey("https://i.scdn.co/image/ab67616d0000b273d3462d1395189dc76a326031");
  assert.match(spotify, /^[0-9a-f]{16}$/);
  assert.equal(artKey("https://i.scdn.co/image/ab67616d0000b273d3462d1395189dc76a326031"), spotify);
  // Covers whose URLs end alike (Apple's all end in 640x640bb.jpg) are still apart.
  const a = artKey("https://is1-ssl.mzstatic.com/image/thumb/Music115/v4/da/8b/cover.jpg/640x640bb.jpg");
  const b = artKey("https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/73/c6/cover.jpg/640x640bb.jpg");
  assert.notEqual(a, b);
  assert.equal(artKey("file:///etc/passwd"), null);
  assert.equal(artKey("https://example.com/a b"), null);
  assert.equal(artKey(""), null);
  assert.equal(artKey(undefined), null);
});

// 12 × 12 pixels of one color, as the helper sends them.
const solid = (hex, n = 144) => hex.repeat(n);

test("coverColors takes the cover's color and makes it readable on the theme", () => {
  const purple = coverColors(solid("6a3fd8"), true);
  const [h, s, l] = hsl([0x95, 0x71, 0xf4].map((v) => v / 255));
  const [ph, , pl] = hsl([1, 3, 5].map((i) => parseInt(purple.accent.slice(i, i + 2), 16) / 255));
  assert.ok(Math.abs(ph - 258) < 6, `the hue stays purple (${ph})`);
  assert.ok(pl >= 0.57 && pl <= 0.71, "light enough on a dark theme");
  assert.ok(h && s && l);
  const light = coverColors(solid("6a3fd8"), false);
  const [, , ll] = hsl([1, 3, 5].map((i) => parseInt(light.accent.slice(i, i + 2), 16) / 255));
  assert.ok(ll >= 0.33 && ll <= 0.45, "dark enough on a light theme");
  // The wash is a deep shade of the same color behind the player.
  const [, , wl] = hsl([1, 3, 5].map((i) => parseInt(purple.wash.slice(i, i + 2), 16) / 255));
  assert.ok(wl < 0.2);
});

test("coverColors leaves grey covers and specks of color alone", () => {
  assert.equal(coverColors(solid("808080")), null);
  assert.equal(coverColors(solid("101010")), null);
  assert.equal(coverColors(solid("808080", 141) + solid("ff0000", 3)), null, "three red pixels are a speck");
  assert.notEqual(coverColors(solid("808080", 100) + solid("ff3020", 44)), null, "a third of it is a color");
  assert.equal(coverColors(""), null);
  assert.equal(coverColors("zz"), null);
  assert.equal(coverColors(undefined), null);
});

test("coverColors picks the color that covers the most, not the brightest speck", () => {
  const pixels = solid("2a7f3a", 100) + solid("e02040", 20) + solid("101010", 24);
  const { accent } = coverColors(pixels, true);
  const [h] = hsl([1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16) / 255));
  assert.ok(h > 100 && h < 160, `green wins (${h})`);
});

test("news: a new song is news, the same one or an ad is not", () => {
  const a = { id: "spotify:track:a", kind: "playing", title: "A" };
  const b = { id: "spotify:track:b", kind: "playing", title: "B", artist: "X", album: "Y", what: "track" };
  assert.deepEqual(news(a, b), { title: "B", body: "X · Y" });
  assert.equal(news(a, { ...a }), null);
  assert.equal(news(a, { ...b, kind: "paused" }), null);
  assert.equal(news(a, { ...b, what: "ad" }), null);
  assert.equal(news(null, b), null);
});

test("chord writes a key binding the way the platform does", () => {
  assert.equal(chord("cmd-alt-p", true), "⌥⌘P");
  assert.equal(chord("alt-cmd-p", true), "⌥⌘P");
  assert.equal(chord("ctrl-shift-space", false), "Ctrl+Shift+Space");
  assert.equal(chord("", true), "");
});

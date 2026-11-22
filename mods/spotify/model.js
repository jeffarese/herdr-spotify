// What Spotify says, as the views need it: pure functions, no Herdr, so the tests run them
// under node. The helper (macos.jxa) prints a state; `summarize` turns it into one summary
// every view draws from.

/** Spotify's track pages, for "Copy link". */
const WEB = "https://open.spotify.com";

/** Reads one line of the helper's JSON, or null when it isn't one. */
export function parse(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  let raw;
  try {
    raw = JSON.parse(text.trim().split("\n").pop());
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object") return null;
  if (raw.ok === false) return { ok: false, error: String(raw.error ?? "Spotify didn't answer"), code: Number(raw.code) || 0 };
  const num = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
  const t = raw.track && typeof raw.track === "object" && raw.track.id ? raw.track : null;
  return {
    ok: true,
    installed: raw.installed !== false,
    running: Boolean(raw.running),
    state: raw.state === "playing" ? "playing" : raw.state === "paused" ? "paused" : "stopped",
    position: Math.max(0, num(raw.position)),
    at: num(raw.at, Date.now()),
    shuffle: Boolean(raw.shuffle),
    repeat: Boolean(raw.repeat),
    volume: Math.max(0, Math.min(100, Math.round(num(raw.volume, 100)))),
    track: t
      ? {
          id: String(t.id),
          name: String(t.name ?? ""),
          artist: String(t.artist ?? ""),
          album: String(t.album ?? ""),
          duration: Math.max(0, num(t.duration)),
          art: typeof t.art === "string" && /^https?:\/\//.test(t.art) ? t.art : "",
          url: String(t.url ?? t.id),
        }
      : null,
  };
}

/** 83 → "1:23", 3723 → "1:02:03". */
export function clock(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

/** Where the track is now: Spotify's position, moved on by the time since it said so. */
export function positionAt(player, now, pending = null) {
  const t = player?.track;
  if (!t) return 0;
  const seek = pending?.position !== undefined && now < pending.until ? pending : null;
  const base = seek ? seek.position : player.position;
  const from = seek ? seek.at : player.at;
  const playing = playingNow(player, now, pending);
  const pos = base + (playing ? Math.max(0, now - from) / 1000 : 0);
  return t.duration ? Math.min(pos, t.duration) : pos;
}

function playingNow(player, now, pending) {
  if (pending?.playing !== undefined && now < pending.until) return pending.playing;
  return player?.state === "playing";
}

/** The kind of thing a Spotify URI names: track, episode, ad, local. */
export function kindOf(id) {
  const m = /^spotify:([a-z]+):/.exec(String(id ?? ""));
  return m ? m[1] : "track";
}

/** The web page of a track or an episode, for sharing; null for ads and local files. */
export function linkOf(id) {
  const m = /^spotify:(track|episode):([A-Za-z0-9]+)$/.exec(String(id ?? ""));
  return m ? `${WEB}/${m[1]}/${m[2]}` : null;
}

/** The cover's file name in the cache: a hash of its whole URL (16 hex digits), or null. */
export function artKey(url) {
  const s = String(url ?? "");
  if (!/^https?:\/\/[^\s]+$/.test(s)) return null;
  // Two 32-bit FNV-style hashes side by side: no two covers a person plays share a name.
  let a = 0x811c9dc5;
  let b = 0x9747b28c;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
    b = (b ^ (b >>> 13)) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

/**
 * Everything a view draws, from the helper's state. opts: { now, pending, art: {path, colors},
 * error } where `error` is the last failure to talk to Spotify at all (an exec that failed).
 */
export function summarize(player, opts = {}) {
  const now = opts.now ?? Date.now();
  const base = { playing: false, position: 0, duration: 0, frac: 0, remaining: 0, art: null, colors: null, link: null, shuffle: false, repeat: false, volume: 100, controls: false, title: "", artist: "", album: "", tip: "" };
  if (!player) {
    if (opts.unsupported) return { ...base, kind: "unsupported", title: "Spotify", artist: "Works on macOS", tip: "The Spotify player reads the Spotify app through macOS scripting." };
    if (opts.error) return { ...base, kind: "error", title: "Spotify", artist: "Couldn't ask Spotify", tip: opts.error };
    return { ...base, kind: "loading", title: "Spotify", artist: "Asking Spotify…" };
  }
  if (!player.ok) {
    if (player.code === -1743 || /not authori[sz]ed|not allowed/i.test(player.error)) {
      return { ...base, kind: "denied", title: "Allow Herdr to control Spotify", artist: "Privacy & Security › Automation", tip: "macOS asks once whether Herdr may control Spotify. Turn on Spotify under Herdr in System Settings › Privacy & Security › Automation." };
    }
    return { ...base, kind: "error", title: "Spotify", artist: "Spotify didn't answer", tip: player.error };
  }
  if (!player.installed) return { ...base, kind: "missing", title: "Spotify", artist: "Not installed", tip: "Spotify isn't installed on this computer." };
  if (!player.running) return { ...base, kind: "closed", title: "Spotify", artist: "Not open", tip: "Spotify isn't open. Play opens it in the background.", controls: true };
  const common = { shuffle: player.shuffle, repeat: player.repeat, volume: player.volume, controls: true };
  if (opts.pending?.volume !== undefined && now < opts.pending.until) common.volume = opts.pending.volume;
  if (opts.pending?.shuffle !== undefined && now < opts.pending.until) common.shuffle = opts.pending.shuffle;
  if (opts.pending?.repeat !== undefined && now < opts.pending.until) common.repeat = opts.pending.repeat;
  const t = player.track;
  if (!t) return { ...base, ...common, kind: "idle", title: "Spotify", artist: "Nothing playing", tip: "Spotify is open with nothing loaded." };

  const playing = playingNow(player, now, opts.pending);
  const position = positionAt(player, now, opts.pending);
  const duration = t.duration;
  const what = kindOf(t.id);
  const ad = what === "ad";
  const title = ad ? "Advertisement" : t.name || "Untitled";
  const artist = ad ? "Spotify" : t.artist || t.album || "";
  const album = ad ? "" : t.album && t.album !== artist ? t.album : "";
  const at = duration ? `${clock(position)} of ${clock(duration)}` : clock(position);
  return {
    ...base,
    ...common,
    kind: playing ? "playing" : "paused",
    what,
    id: t.id,
    playing,
    title,
    artist,
    album,
    position,
    duration,
    frac: duration ? Math.min(1, position / duration) : 0,
    remaining: duration && playing ? Math.max(0, (duration - position) * 1000) : 0,
    art: opts.art?.path ?? null,
    colors: opts.art?.colors ?? null,
    link: linkOf(t.id),
    tip: [title, artist, album, at].filter(Boolean).join(" · "),
  };
}

/** What changed that is worth a notification: a new track, while nobody pressed anything. */
export function news(before, after) {
  if (!before || !after || after.kind !== "playing" || !after.id) return null;
  if (before.id === after.id) return null;
  if (after.what === "ad") return null;
  return { title: after.title, body: [after.artist, after.album].filter(Boolean).join(" · ") };
}

// ---------------------------------------------------------------------------
// Color from the cover. The helper sends 12 × 12 of it as hex; the accent is the most vivid
// color that covers a fair part of it, made light enough (or dark enough) to read on the theme.

function rgbOf(hex) {
  return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
}

export function hsl([r, g, b]) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h;
  if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return [h * 60, s, l];
}

export function hex([h, s, l]) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return `#${[f(0), f(8), f(4)].map((v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, "0")).join("")}`;
}

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * The cover's colors for a theme: { accent, wash } as `#rrggbb`, or null for a cover with no
 * color worth taking (black and white, grey). `accent` draws the progress, the play button
 * and the bars; `wash` is the deep shade behind the player window's cover.
 */
export function coverColors(pixels, dark = true) {
  if (typeof pixels !== "string" || pixels.length < 6 || !/^[0-9a-f]+$/i.test(pixels)) return null;
  const bins = new Map();
  let all = 0;
  for (let i = 0; i + 6 <= pixels.length; i += 6) {
    all++;
    const [h, s, l] = hsl(rgbOf(pixels.slice(i, i + 6)));
    // Near-grey, near-black and near-white say nothing about the cover's color.
    if (s < 0.22 || l < 0.12 || l > 0.92) continue;
    const vivid = s * (1 - Math.abs(l - 0.5) * 1.4);
    const bin = Math.floor(h / 24) % 15;
    const b = bins.get(bin) ?? { weight: 0, count: 0, h: 0, hy: 0, s: 0, l: 0 };
    b.weight += vivid;
    b.count++;
    // Hue is an angle: average it as a direction.
    b.h += Math.cos((h * Math.PI) / 180) * vivid;
    b.hy += Math.sin((h * Math.PI) / 180) * vivid;
    b.s += s * vivid;
    b.l += l * vivid;
    bins.set(bin, b);
  }
  let best = null;
  for (const b of bins.values()) if (!best || b.weight > best.weight) best = b;
  // A few colored pixels in a grey cover (a logo, a speck) are not its color.
  if (!best || best.count < Math.max(4, all * 0.04) || best.weight < 0.8) return null;
  const h = ((Math.atan2(best.hy, best.h) * 180) / Math.PI + 360) % 360;
  const s = best.s / best.weight;
  const l = best.l / best.weight;
  const accent = dark ? hex([h, clamp(s, 0.45, 0.85), clamp(l, 0.58, 0.7)]) : hex([h, clamp(s, 0.45, 0.85), clamp(l, 0.34, 0.44)]);
  const wash = dark ? hex([h, clamp(s * 0.55, 0.2, 0.5), 0.17]) : hex([h, clamp(s * 0.5, 0.2, 0.55), 0.9]);
  return { accent, wash };
}

/** "cmd-alt-p" → "⌥⌘P" on a Mac, "Ctrl+Alt+P" elsewhere. */
export function chord(keys, mac) {
  if (!keys) return "";
  const parts = keys.endsWith("--") ? [...keys.slice(0, -2).split("-"), "-"] : keys.split("-");
  const order = ["ctrl", "alt", "option", "shift", "cmd"];
  const mods = parts.slice(0, -1).sort((a, b) => order.indexOf(a.toLowerCase()) - order.indexOf(b.toLowerCase()));
  const key = parts[parts.length - 1];
  const sym = mac ? { cmd: "⌘", ctrl: "⌃", shift: "⇧", alt: "⌥", option: "⌥" } : { cmd: "Ctrl+", ctrl: "Ctrl+", shift: "Shift+", alt: "Alt+", option: "Alt+" };
  return [...mods, key].map((p) => sym[p.toLowerCase()] ?? (p.length === 1 ? p.toUpperCase() : p[0].toUpperCase() + p.slice(1))).join("");
}

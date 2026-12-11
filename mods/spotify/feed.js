// Spotify as the mod sees it: one reader shared by every copy of the mod (a status bar chip, a
// sidebar row, the player window), the buttons, and the cover.
//
// Nothing here polls Spotify. Spotify posts a notification on play, pause and every new track;
// one copy at a time (the "listener") keeps the helper waiting for it, asleep, and every copy
// redraws from what it brings. A slow heartbeat in main.js catches what Spotify doesn't post
// (a seek, the volume, shuffle) and a listener that went away.
//
// What is shared is the answer, never the asking. Herdr drops a copy's unfinished calls when
// the copy closes (the window closed, a layout switched), and a promise dropped that way never
// settles: a copy that waited on another copy's call would wait for ever. So every call is
// made and awaited by the copy that wants it, and every flag another copy might never clear is
// a time that runs out (the listener's lease, a press in flight).
//
// Host functions are passed in, which lets the tests run this under node.

import { parse, artKey, summarize, coverColors } from "./model.js";

/** How long a press shows what it asked for before what Spotify says wins again. */
export const PENDING_FOR = 2500;
/** The helper waits this long for a change before it answers anyway (and is asked again). */
export const WAIT_FOR = 50;
/** A listener that hasn't renewed its lease by then is gone: another copy takes over. */
const LEASE = (WAIT_FOR + 15) * 1000;
/** The longest a button's command takes; after it, a press is taken again whatever became of the last. */
const BUSY_FOR = 8000;
const ART_TIMEOUT = 15000;
/** Every copy hears a key within this long of the others: the same key inside it is the same press. */
export const CLAIM_FOR = 150;

/** deps: { exec, now, appHome } */
export function createFeed(deps) {
  const state = {
    player: null, // parse()d helper state, or null before the first answer
    error: null, // the last failure to run the helper at all
    raw: null,
    version: 0,
    turn: 0, // questions asked
    taken: 0, // the question whose answer is shown
    askedAt: -Infinity, // when the last answer came in
    askingSince: -Infinity, // a refresh in flight (a time, so a dropped one runs out)
    pending: null, // what a press asked for, shown until Spotify agrees or it runs out
    art: null, // { key, path, pixels } of the cover shown
    artWant: null, // { key, until } for a fetch whose copy may close
    listener: null, // { id, until }
    busyUntil: 0,
    pressedAt: -Infinity, // when the person last pressed a button here
    claimed: null, // { command, at }: the key press a copy last took
    panel: null, // the overlay id of the open player window, if any
    last: null, // the summary the last news was judged against
  };

  const helper = () => `${deps.appHome()}/mods/spotify/macos.jxa`;
  const artFile = (key) => `${deps.appHome()}/data/spotify/art/${key}.jpg`;
  /** The cover's path as `image()` takes it: from Herdr's home. */
  const artAsset = (key) => `data/spotify/art/${key}.jpg`;

  let waiters = [];
  function bump() {
    state.version++;
    const woken = waiters;
    waiters = [];
    for (const wake of woken) wake();
  }
  /** Resolves the next time anything a copy draws has changed. */
  const changes = () => new Promise((resolve) => waiters.push(resolve));

  async function helperRun(args, timeout = 8000) {
    return deps.exec("osascript", ["-l", "JavaScript", helper(), ...args], { timeout });
  }

  // An answer from the helper. Answers can come back out of order when two copies ask at
  // once: a later question's answer is never replaced by an earlier one's.
  function take(turn, r) {
    if (turn < state.taken) return;
    state.taken = turn;
    state.askedAt = deps.now();
    const player = r && r.code === 0 ? parse(r.stdout) : null;
    if (!player) {
      const why = r ? (r.stderr || r.stdout || `osascript: exit ${r.code}`).trim() : "osascript didn't answer";
      if (state.error !== why) {
        state.error = why;
        bump();
      }
      return;
    }
    const recovered = state.error !== null;
    state.error = null;
    const raw = JSON.stringify({ ...player, at: undefined, position: undefined }) + (player.state === "playing" ? "" : `@${Math.round(player.position)}`);
    // A playing track's position moves on by itself: only a jump is news.
    const jumped = state.player?.track && player.track && Math.abs(expected(player.at) - player.position) > 2.5;
    state.player = player;
    if (state.pending && agrees(state.pending, player)) state.pending = null;
    if (recovered || raw !== state.raw || jumped) {
      state.raw = raw;
      bump();
    }
  }

  // Where the last answer says the track is at `at`.
  function expected(at) {
    const p = state.player;
    if (!p?.track) return 0;
    return p.position + (p.state === "playing" ? Math.max(0, at - p.at) / 1000 : 0);
  }

  // Spotify now says what the press asked for.
  function agrees(want, p) {
    if (want.playing !== undefined && (p.state === "playing") !== want.playing) return false;
    if (want.volume !== undefined && Math.abs(p.volume - want.volume) > 1) return false;
    if (want.shuffle !== undefined && p.shuffle !== want.shuffle) return false;
    if (want.repeat !== undefined && p.repeat !== want.repeat) return false;
    if (want.track !== undefined && p.track?.id === want.track) return false;
    return true;
  }

  /** Asks Spotify what it plays, now, for the copy that calls. */
  async function refresh() {
    state.askingSince = deps.now();
    const turn = ++state.turn;
    let r = null;
    try {
      r = await helperRun(["state"], 6000);
    } catch (e) {
      r = { code: -1, stdout: "", stderr: String(e?.message ?? e) };
    }
    take(turn, r);
    state.askingSince = -Infinity;
    return state.player;
  }

  /** Asks only when nobody has (or is) in the last `every` ms: copies share one heartbeat. */
  async function refreshIfStale(every) {
    const now = deps.now();
    if (now - state.askedAt < every || now - state.askingSince < 6000) return false;
    await refresh();
    return true;
  }

  /**
   * The listener: one copy at a time waits on Spotify's notifications. A copy may listen when
   * nobody does, when the listener's lease ran out, or when it is the listener.
   */
  function lead(id) {
    const now = deps.now();
    const l = state.listener;
    if (l && l.id !== id && now < l.until) return false;
    state.listener = { id, until: now + LEASE };
    return true;
  }
  /** A closing copy lets go, so another can listen at once. */
  function release(id) {
    if (state.listener?.id === id) state.listener = null;
  }

  /** Waits (asleep, in the helper) for Spotify to change, then takes what it says. */
  async function wait() {
    let r = null;
    try {
      r = await helperRun(["wait", String(WAIT_FOR)], (WAIT_FOR + 10) * 1000);
    } catch (e) {
      r = { code: -1, stdout: "", stderr: String(e?.message ?? e) };
    }
    // Its answer is as fresh as when it came back, not as when it was asked 50 s ago.
    take(++state.turn, r);
    return r?.code === 0;
  }

  /** The cover for the track shown, fetched once per album into Herdr's data folder. */
  async function cover() {
    const url = state.player?.track?.art;
    const key = artKey(url);
    if (!key || state.art?.key === key) return state.art;
    if (state.artWant?.key === key && deps.now() < state.artWant.until) return state.art;
    const request = { key, until: deps.now() + ART_TIMEOUT };
    state.artWant = request;
    try {
      const r = await helperRun(["art", url, artFile(key)], ART_TIMEOUT);
      const out = r.code === 0 ? JSON.parse(r.stdout.trim()) : null;
      if (out?.ok && state.artWant === request && artKey(state.player?.track?.art) === key) {
        state.art = { key, path: artAsset(key), pixels: out.pixels ?? "" };
        bump();
      }
    } catch {
      // No cover this time: the views draw a note in its place, and the next track tries again.
    } finally {
      if (state.artWant === request) state.artWant = null;
    }
    return state.art;
  }

  /** The cover for the track shown, if it has been fetched. */
  function artFor(player, dark) {
    const key = artKey(player?.track?.art);
    if (!key || state.art?.key !== key) return null;
    return { path: state.art.path, colors: coverColors(state.art.pixels, dark) };
  }

  const busy = () => deps.now() < state.busyUntil;
  // One command at a time: a double click is one press.
  async function once(body) {
    if (busy()) return { ok: false, error: "Still on the last one" };
    state.busyUntil = deps.now() + BUSY_FOR;
    try {
      return await body();
    } catch (e) {
      return { ok: false, error: String(e?.message ?? e) };
    } finally {
      state.busyUntil = 0;
    }
  }

  function want(what) {
    state.pending = { ...what, at: deps.now(), until: deps.now() + PENDING_FOR };
    state.pressedAt = deps.now();
    bump();
  }

  // Runs one of the helper's buttons; it answers with the state after the press.
  async function command(args, wish = null, timeout = 8000) {
    return once(async () => {
      if (wish) want(wish);
      const turn = ++state.turn;
      let r;
      try {
        r = await helperRun(args, timeout);
      } catch (e) {
        r = { code: -1, stdout: "", stderr: String(e?.message ?? e) };
      }
      take(turn, r);
      const out = r.code === 0 ? parse(r.stdout) : null;
      if (out && !out.ok) {
        state.pending = null;
        bump();
        return { ok: false, error: out.error, code: out.code };
      }
      if (!out) {
        state.pending = null;
        bump();
        return { ok: false, error: state.error ?? "Spotify didn't answer" };
      }
      return { ok: true };
    });
  }

  const p = () => state.player;
  const playing = () => (state.pending?.playing !== undefined && deps.now() < state.pending.until ? state.pending.playing : p()?.state === "playing");

  const api = {
    get version() {
      return state.version;
    },
    get player() {
      return state.player;
    },
    get error() {
      return state.error;
    },
    get pending() {
      return state.pending && deps.now() < state.pending.until ? state.pending : null;
    },
    get askedAt() {
      return state.askedAt;
    },
    get pressedAt() {
      return state.pressedAt;
    },
    get busy() {
      return busy();
    },
    get listener() {
      return state.listener;
    },
    get panel() {
      return state.panel;
    },
    set panel(id) {
      state.panel = id;
    },
    changes,
    refresh,
    refreshIfStale,
    wait,
    lead,
    release,
    cover,
    artFor,
    bump,

    /** Play or pause; with Spotify closed, opens it in the background and plays. */
    toggle() {
      if (p()?.ok && p().installed && !p().running) return api.launch();
      return command(["playpause"], { playing: !playing() });
    },
    play: () => command(["play"], { playing: true }),
    pause: () => command(["pause"], { playing: false }),
    next: () => command(["next"], { track: p()?.track?.id ?? null }),
    previous: () => command(["previous"]),
    seek(seconds) {
      const s = Math.max(0, Number(seconds) || 0);
      return command(["seek", String(s)], { position: s });
    },
    volume(v) {
      const level = Math.max(0, Math.min(100, Math.round(v)));
      return command(["volume", String(level)], { volume: level });
    },
    shuffle: () => command(["shuffle", String(!p()?.shuffle)], { shuffle: !p()?.shuffle }),
    repeat: () => command(["repeat", String(!p()?.repeat)], { repeat: !p()?.repeat }),
    launch: () => command(["launch"], { playing: true }, 30000),
    async copy(text) {
      try {
        const r = await helperRun(["copy", text], 5000);
        return { ok: r.code === 0 };
      } catch {
        return { ok: false };
      }
    },
    /** Brings Spotify to the front (opening it if needed). */
    async open() {
      try {
        await deps.exec("open", ["-b", "com.spotify.client"], { timeout: 10000 });
      } catch {
        // nothing to say: Spotify shows, or it doesn't
      }
    },

    /**
     * A key reaches every shown copy in the same moment: the first to claim the press has it.
     * Keyed by the command, so a different key pressed right after is a press of its own.
     */
    claim(command = "") {
      const now = deps.now();
      const last = state.claimed;
      if (last && last.command === command && now - last.at < CLAIM_FOR) return false;
      state.claimed = { command, at: now };
      return true;
    },

    /** The summary to compare for news: returns the one before when the track changed. */
    changed(m) {
      const before = state.last;
      const moved = !before || before.id !== m.id || before.kind !== m.kind;
      if (moved) state.last = { id: m.id, kind: m.kind, what: m.what, title: m.title };
      return moved ? before : null;
    },

    /** For the views: the summary of what plays, with the cover's colors for this theme. */
    summary(now, dark, opts = {}) {
      return summarize(state.player, { now, pending: api.pending, art: artFor(state.player, dark), error: state.error, ...opts });
    },
  };
  return api;
}

let shared = null;

/** The one feed every copy of the mod shares (module code is shared between copies). */
export function sharedFeed(make) {
  shared ??= createFeed(make());
  return shared;
}

/** For the tests: the next sharedFeed starts from nothing. */
export function forgetSharedFeed() {
  shared = null;
}

// What the helper prints, for the tests. The song is one of the demo's (docs/demo).
export const NOW = 1_800_000_000_000;

export const track = (over = {}) => ({
  id: "spotify:track:demo1midnightcity",
  name: "Midnight City",
  artist: "M83",
  album: "Hurry Up, We're Dreaming",
  duration: 243.9,
  art: "https://is1-ssl.mzstatic.com/image/thumb/Music221/v4/73/c6/ed/73c6edb3-924c-27f0-28f8-1470906d6780/cover.jpg/640x640bb.jpg",
  url: "spotify:track:demo1midnightcity",
  ...over,
});

export const playing = (over = {}) => ({ ok: true, running: true, state: "playing", position: 74, at: NOW, shuffle: false, repeat: false, volume: 70, track: track(), ...over });
export const paused = (over = {}) => playing({ state: "paused", ...over });
export const closed = () => ({ ok: true, running: false, at: NOW });
export const denied = () => ({ ok: false, error: "Not authorized to send Apple events to Spotify.", code: -1743 });

export const line = (state) => JSON.stringify(state);

// Where the player goes in a layout, and that taking it out leaves the layout as it was.
import test from "node:test";
import assert from "node:assert/strict";
import { SPOTS, SIZES, spotsIn, blockIn, availability, addSpot, removeSpot, toggleSpot, sizeSidebars, copyName, findNode } from "../mods/spotify/placement.js";

// Herdr's own main layout, roughly: sidebar, tabs over the terminals, a status bar.
const MAIN = {
  id: "root",
  type: "row",
  children: [
    { id: "sidebar", type: "column", size: { px: 240 }, children: [{ id: "spaces", type: "block", content: { mod: "spaces" } }, { id: "agents", type: "block", content: { mod: "agents" } }] },
    {
      id: "work",
      type: "column",
      children: [
        { id: "tabs", type: "block", size: { px: 30 }, content: { mod: "tabs" }, window_drag: true },
        { id: "main", type: "block", content: { tab: "active" } },
        { id: "status", type: "block", size: { px: 28 }, content: { mod: "workspace-status" } },
      ],
    },
  ],
};

// A cockpit-like layout: a hidden tab bar, a right sidebar, and a status row another mod
// already wrapped for a chip of its own.
const COCKPIT = {
  id: "root",
  type: "row",
  children: [
    { id: "sidebar", type: "column", size: { px: 298 }, children: [{ id: "brand", type: "block", size: { px: 46 }, content: { mod: "workspace-chrome" } }, { id: "sidebar-lists", type: "column", children: [{ id: "sessions", type: "block", content: { mod: "agent-sidebar" } }] }] },
    {
      id: "work",
      type: "column",
      children: [
        { id: "tabs", type: "block", size: { px: 42 }, content: { mod: "tabs" }, hidden: true },
        { id: "main", type: "block", content: { tab: "active" } },
        {
          id: "vpn-wrap-status",
          type: "row",
          size: { px: 28 },
          resizable: false,
          children: [
            { id: "status", type: "block", size: { weight: 1 }, content: { mod: "workspace-status" } },
            { id: "vpn-status", type: "block", size: { px: 236 }, content: { mod: "vpn", props: { spot: "status" } } },
          ],
        },
      ],
    },
    { id: "sidebar-right", type: "column", size: { px: 365 }, children: [{ id: "stats", type: "block", content: { mod: "herdr-stats" } }] },
  ],
  floating: [{ id: "toasts", content: { mod: "agent-toast" }, edge: "right", align: "end" }],
};

test("every place is offered where the layout has room for it", () => {
  for (const s of SPOTS) assert.equal(availability(MAIN, s.id).ok, s.id !== "right", s.id);
  assert.match(availability(MAIN, "right").why, /no right sidebar/);
  assert.equal(availability(COCKPIT, "right").ok, true);
  assert.match(availability(COCKPIT, "tabs").why, /hidden/);
  assert.equal(availability(null, "status").ok, false);
});

test("the status bar: the bar wrapped in a row, the chip at its end; taken out, the bar is back as it was", () => {
  const added = addSpot(MAIN, "status");
  const wrap = findNode(added, (n) => n.id === "spotify-wrap-status").node;
  assert.equal(wrap.type, "row");
  assert.deepEqual(wrap.size, { px: 28 });
  assert.equal(wrap.resizable, false);
  assert.deepEqual(wrap.children.map((c) => c.id), ["status", "spotify-status"]);
  assert.deepEqual(wrap.children[1].size, { px: SIZES.status });
  assert.deepEqual(wrap.children[1].content, { mod: "spotify", props: { spot: "status" } });
  assert.deepEqual(spotsIn(added), new Set(["status"]));
  assert.equal(blockIn(added, "status"), "spotify-status");
  assert.deepEqual(removeSpot(added, "status"), MAIN);
  assert.notEqual(added, MAIN, "a new tree");
  assert.equal(findNode(MAIN, (n) => n.id === "spotify-status"), null, "the input is untouched");
});

test("a status row another mod made gets the chip at its end, and keeps its own when it goes", () => {
  const added = addSpot(COCKPIT, "status");
  const row = findNode(added, (n) => n.id === "vpn-wrap-status").node;
  assert.deepEqual(row.children.map((c) => c.id), ["status", "vpn-status", "spotify-status"]);
  assert.equal(findNode(added, (n) => n.id === "spotify-wrap-status"), null);
  assert.deepEqual(removeSpot(added, "status"), COCKPIT);
});

test("the tab bar keeps moving the window under the chip", () => {
  const added = addSpot(MAIN, "tabs");
  const wrap = findNode(added, (n) => n.id === "spotify-wrap-tabs").node;
  assert.equal(wrap.window_drag, true);
  assert.deepEqual(removeSpot(added, "tabs"), MAIN);
});

test("a sidebar gets a row at its bottom, or a card, and Herdr's lists keep their column", () => {
  const row = addSpot(MAIN, "left");
  const side = findNode(row, (n) => n.id === "sidebar").node;
  assert.deepEqual(side.children.map((c) => c.id), ["spaces", "agents", "spotify-left"]);
  assert.deepEqual(side.children[2].size, { px: SIZES.row });
  const card = addSpot(COCKPIT, "left", { card: true });
  const lists = findNode(card, (n) => n.id === "sidebar-lists").node;
  assert.deepEqual(lists.children.map((c) => c.id), ["sessions", "spotify-left"]);
  assert.deepEqual(lists.children[1].size, { px: SIZES.card });
  const right = addSpot(COCKPIT, "right");
  assert.deepEqual(findNode(right, (n) => n.id === "sidebar-right").node.children.map((c) => c.id), ["stats", "spotify-right"]);
  assert.deepEqual(removeSpot(removeSpot(right, "right"), "left"), COCKPIT);
});

test("a sidebar with a footer keeps the footer last", () => {
  const withFooter = structuredClone(MAIN);
  withFooter.children[0].children.push({ id: "sidebar-footer", type: "block", size: { px: 36 }, content: { mod: "foot" } });
  const added = addSpot(withFooter, "left");
  assert.deepEqual(findNode(added, (n) => n.id === "sidebar").node.children.map((c) => c.id), ["spaces", "agents", "spotify-left", "sidebar-footer"]);
});

test("floating: bottom left to begin with (clear of a toast stack's corner), beside the other floats", () => {
  const added = addSpot(COCKPIT, "float");
  assert.deepEqual(added.floating.map((f) => f.id), ["toasts", "spotify-float"]);
  assert.deepEqual(added.floating[1], { id: "spotify-float", content: { mod: "spotify", props: { spot: "float" } }, edge: "bottom", align: "start" });
  assert.equal(blockIn(added, "float"), "spotify-float");
  assert.deepEqual(removeSpot(added, "float"), COCKPIT);
  const alone = removeSpot(addSpot(MAIN, "float"), "float");
  assert.equal(alone.floating, undefined, "no empty list left behind");
});

test("no status bar: a line of its own under the terminals", () => {
  const bare = { id: "root", type: "column", children: [{ id: "main", type: "block", content: { tab: "active" } }] };
  const added = addSpot(bare, "status");
  assert.deepEqual(added.children.map((c) => c.id), ["main", "spotify-status"]);
  assert.deepEqual(added.children[1].size, { px: SIZES.line });
});

test("toggle adds, then removes; adding twice changes nothing", () => {
  const once = toggleSpot(MAIN, "left");
  assert.deepEqual(spotsIn(once), new Set(["left"]));
  assert.equal(addSpot(once, "left"), once);
  assert.deepEqual(toggleSpot(once, "left"), MAIN);
  assert.equal(addSpot(MAIN, "right"), null, "no room: null, not a broken tree");
  assert.equal(addSpot(MAIN, "nowhere"), null);
});

test("the window's own copies are not placed players", () => {
  const withView = structuredClone(MAIN);
  withView.children[1].children.push({ id: "x", type: "block", content: { mod: "spotify", props: { view: "player" } } });
  assert.deepEqual(spotsIn(withView), new Set());
});

test("a sidebar's player grows into a card and back", () => {
  const added = addSpot(addSpot(COCKPIT, "left"), "right");
  const card = sizeSidebars(added, SIZES.card);
  assert.deepEqual(findNode(card, (n) => n.id === "spotify-left").node.size, { px: SIZES.card });
  assert.deepEqual(findNode(card, (n) => n.id === "spotify-right").node.size, { px: SIZES.card });
  assert.deepEqual(sizeSidebars(card, SIZES.row), added);
});

test("a copy of one of Herdr's layouts gets a free name", () => {
  assert.equal(copyName("main", ["main"]), "main-spotify");
  assert.equal(copyName("main", ["main", "main-spotify"]), "main-spotify-2");
});

test("a customized status row still takes chips after its original block is gone", () => {
  const layout = { type: "column", children: [
    { type: "block", content: { tab: "active" } },
    { type: "row", id: "another-wrap-status", size: { px: 28 }, children: [
      { type: "block", id: "weather", content: { mod: "weather" } },
      { type: "block", id: "clock", content: { mod: "clock" } },
    ] },
  ] };
  const next = addSpot(layout, "status");
  assert.equal(next.children.length, 2);
  assert.equal(next.children[1].children[2].content.mod, "spotify");
  assert.ok(next.children[1].children[2].size.px > 0);
  assert.deepEqual(removeSpot(next, "status"), layout);
});

// Where the player shows: pure edits of a layout tree (layouts/<name>.json), so the menu can
// put it in a bar, a sidebar or over the window without anyone writing JSON. Every edit
// returns a new tree; the input is never changed.
//
// In a bar it is a chip at the end; in a sidebar a row (or a card, given the height); floating
// a small player the person drags where they like. It never makes a sidebar of its own: a
// column for one player costs more room than it is worth.

export const MOD = "spotify";

export const SPOTS = [
  { id: "status", label: "Status bar", about: "A chip at the end of the status bar", icon: "status" },
  { id: "tabs", label: "Tab bar", about: "A chip at the end of the tab bar (the title bar, where the layout draws its own)", icon: "tabs" },
  { id: "left", label: "Left sidebar", about: "A player at the bottom of the left sidebar", icon: "panel-left" },
  { id: "right", label: "Right sidebar", about: "A player at the bottom of the right sidebar", icon: "panel-right" },
  { id: "float", label: "Floating", about: "A small player over the window: drag it to any edge", icon: "float" },
];

// Ids of the blocks this mod adds, and of the rows it wraps around a bar to make room (taken
// apart again when the block goes).
const BLOCK_ID = { left: "spotify-left", right: "spotify-right", status: "spotify-status", tabs: "spotify-tabs", float: "spotify-float" };
const WRAP_ID = { status: "spotify-wrap-status", tabs: "spotify-wrap-tabs" };

// Sizes as designed at zoom 1: a sidebar row's and card's height, a bar chip's width, a status
// line's height.
export const SIZES = { row: 64, card: 172, status: 320, tabs: 320, line: 28 };

const clone = (v) => JSON.parse(JSON.stringify(v));
const modOf = (n) => (n?.content && typeof n.content === "object" ? n.content.mod : undefined);
// Only the blocks the menu places: the window's own copies carry a `view`.
export const ours = (n) => modOf(n) === MOD && n.content?.props?.view === undefined;
const spotOf = (n) => n?.content?.props?.spot ?? Object.keys(BLOCK_ID).find((k) => BLOCK_ID[k] === n?.id) ?? null;
const holdsWork = (n) => Boolean(n?.content?.tab || n?.content?.terminal || n?.content?.agent) || (n?.children ?? []).some(holdsWork);
const stackActive = (stack) => stack?.active ?? (stack?.children ?? []).find((c) => c && !c.hidden && c.id != null)?.id;

function* walk(node, parent = null, path = []) {
  if (!node || typeof node !== "object") return;
  const here = [...path, node];
  yield { node, parent, path: here };
  for (const child of node.children ?? []) yield* walk(child, node, here);
}

export function findNode(root, test) {
  for (const hit of walk(root)) if (test(hit.node)) return hit;
  return null;
}

// Hidden by itself, by something above it, or by a stack that shows another child.
const shown = (path) => !path.some((n, i) => n?.hidden === true || (i >= 1 && path[i - 1]?.type === "stack" && stackActive(path[i - 1]) !== n?.id));

/** Where this mod shows in a layout now: a set of spot ids. */
export function spotsIn(root) {
  const out = new Set();
  for (const { node } of walk(root)) if (ours(node)) out.add(spotOf(node) ?? "left");
  for (const f of root?.floating ?? []) if (ours(f)) out.add("float");
  return out;
}

/** The id of this mod's block for `spot` in a layout, or null when the player isn't placed there. */
export function blockIn(root, spot) {
  for (const { node } of walk(root)) if (ours(node) && (spotOf(node) ?? "left") === spot && typeof node.id === "string") return node.id;
  for (const f of root?.floating ?? []) if (spot === "float" && ours(f) && typeof f.id === "string") return f.id;
  return null;
}

const block = (spot, size) => ({ id: BLOCK_ID[spot], type: "block", size, content: { mod: MOD, props: { spot } } });

/**
 * The sidebar column on one side, or null: `sidebar` and `sidebar-right` by name (the ids
 * Herdr's layouts and the other panels use), else a column at that edge of the root row that
 * holds no terminals.
 */
function sidebar(root, side) {
  const id = side === "left" ? "sidebar" : "sidebar-right";
  const named = findNode(root, (n) => n.id === id && n.type === "column");
  if (named) return named.node;
  if (root?.type !== "row" || !root.children?.length) return null;
  const edge = side === "left" ? root.children[0] : root.children[root.children.length - 1];
  return edge && edge.type === "column" && !holdsWork(edge) ? edge : null;
}

const statusBar = (n) => n.type === "block" && !ours(n) && (modOf(n) === "workspace-status" || n.id === "status");
const tabBar = (n) => n.type === "block" && !ours(n) && (modOf(n) === "tabs" || n.id === "tabs");

/** Whether a spot can be offered for this layout: { ok, why }. */
export function availability(root, spot) {
  const no = (why) => ({ ok: false, why });
  if (!root || typeof root !== "object") return no("No layout");
  switch (spot) {
    case "left":
    case "right":
      return sidebar(root, spot) ? { ok: true } : no(`This layout has no ${spot} sidebar`);
    case "status":
      return findNode(root, statusBar) || findNode(root, (n) => n.type === "column" && holdsWork(n)) ? { ok: true } : no("This layout has no place for a status bar");
    case "tabs": {
      const bar = findNode(root, tabBar);
      if (!bar || !bar.parent) return no("This layout has no tab bar");
      return shown(bar.path) ? { ok: true } : no("The tab bar is hidden in this layout");
    }
    case "float":
      return { ok: true };
    default:
      return no("Unknown place");
  }
}
export const available = (root, spot) => availability(root, spot).ok;

// At the bottom of the sidebar, above a footer if it has one. Herdr's own sidebar keeps its
// lists in a column of their own under a header: the player joins the lists.
function insertSide(root, side, height) {
  const col = sidebar(root, side);
  if (!col) return null;
  col.children ??= [];
  const lists = col.children.find((c) => c.type === "column" && !c.hidden && (c.children ?? []).some((k) => k.type === "block"));
  const host = lists ?? col;
  const footer = host.children.findIndex((c) => c.id === "sidebar-footer" || c.content?.props?.footer);
  host.children.splice(footer >= 0 ? footer : host.children.length, 0, block(side, { px: height }));
  return root;
}

// Beside a bar block (the status line, the tab bar): wrap it in a row and add ours at its
// end. A row that another mod already made around the bar (a chip of its own) takes ours at
// its end instead of being wrapped again.
function insertBeside(root, spot, test) {
  const hit = findNode(root, test);
  if (!hit || !hit.parent) return null;
  const { node, parent } = hit;
  if (parent.type === "row" && parent.resizable === false && parent.children.length > 1 && parent !== root) {
    parent.children.push(block(spot, { px: SIZES[spot] }));
    return root;
  }
  const index = parent.children.indexOf(node);
  const { size, min, max, hidden, ...rest } = node;
  parent.children[index] = {
    id: WRAP_ID[spot],
    type: "row",
    ...(size ? { size } : {}),
    ...(min !== undefined ? { min } : {}),
    ...(max !== undefined ? { max } : {}),
    ...(hidden ? { hidden } : {}),
    // The bar under the chip still moves the window where it did.
    ...(rest.window_drag ? { window_drag: true } : {}),
    resizable: false,
    children: [{ ...rest, size: { weight: 1 } }, block(spot, { px: SIZES[spot] })],
  };
  return root;
}

function insertStatus(root) {
  // A custom status row can outlive the original workspace-status block.
  // Keep the other chips in place and avoid adding a second bar under the terminal.
  const row = findNode(root, n => n.type === "row" && /-wrap-status$/.test(n.id) && n.children?.length)?.node;
  if (row && !row.children.some(statusBar)) {
    row.children.push(block("status", { px: SIZES.status }));
    return root;
  }
  if (insertBeside(root, "status", statusBar)) return root;
  // No status bar: a line of its own under the column that holds the terminals.
  let host = null;
  for (const { node } of walk(root)) if (node.type === "column" && holdsWork(node)) host = node;
  if (!host) return null;
  host.children.push(block("status", { px: SIZES.line }));
  return root;
}

function insertFloat(root) {
  // Bottom left to begin with: the bottom right is where notification stacks sit, the top
  // centre where other floating chips go. The person drags it anywhere.
  root.floating = [...(root.floating ?? []), { id: BLOCK_ID.float, content: { mod: MOD, props: { spot: "float" } }, edge: "bottom", align: "start" }];
  return root;
}

/**
 * The layout with the player added at `spot` (already there: unchanged). Null when it can't
 * go there. `opts.card`: a sidebar gets the card (cover, progress and every button) rather
 * than the row.
 */
export function addSpot(layout, spot, opts = {}) {
  if (!layout || typeof layout !== "object" || !BLOCK_ID[spot]) return null;
  if (spotsIn(layout).has(spot)) return layout;
  if (!available(layout, spot)) return null;
  const root = clone(layout);
  switch (spot) {
    case "left":
    case "right":
      return insertSide(root, spot, opts.card ? SIZES.card : SIZES.row);
    case "status":
      return insertStatus(root);
    case "tabs":
      return insertBeside(root, "tabs", tabBar);
    default:
      return insertFloat(root);
  }
}

/** The layout without the player at `spot`, with any row made for it taken apart. */
export function removeSpot(layout, spot) {
  if (!layout || typeof layout !== "object") return null;
  const root = clone(layout);
  if (spot === "float") {
    root.floating = (root.floating ?? []).filter((f) => !ours(f));
    if (!root.floating.length) delete root.floating;
    return root;
  }
  const doomed = [...walk(root)].filter((hit) => hit.parent && ours(hit.node) && (spotOf(hit.node) ?? "left") === spot);
  for (const { node, parent } of doomed) {
    parent.children.splice(parent.children.indexOf(node), 1);
    unwrap(root, parent);
  }
  return root;
}

// A wrapper this mod made, now down to the one thing it wrapped: put that thing back as it was.
function unwrap(root, wrapper) {
  if (!Object.values(WRAP_ID).includes(wrapper.id) || wrapper.children.length !== 1) return;
  const hit = findNode(root, (n) => (n.children ?? []).includes(wrapper));
  if (!hit) return;
  const restored = { ...wrapper.children[0] };
  delete restored.size;
  for (const k of ["size", "min", "max", "hidden"]) if (wrapper[k] !== undefined) restored[k] = wrapper[k];
  const siblings = hit.node.children;
  siblings[siblings.indexOf(wrapper)] = restored;
}

/** Adds or removes, whichever it isn't. */
export const toggleSpot = (layout, spot, opts) => (spotsIn(layout).has(spot) ? removeSpot(layout, spot) : addSpot(layout, spot, opts));

/** The layout with every sidebar player of this mod at `px` tall (a row or a card). */
export function sizeSidebars(layout, px) {
  if (!layout || typeof layout !== "object") return null;
  const root = clone(layout);
  for (const { node } of walk(root)) {
    const spot = ours(node) ? spotOf(node) ?? "left" : null;
    if (spot === "left" || spot === "right") node.size = { px };
  }
  return root;
}

/** A free name for a personal copy of one of Herdr's layouts. */
export function copyName(name, taken) {
  const have = new Set(taken ?? []);
  let candidate = `${name}-spotify`;
  for (let i = 2; have.has(candidate); i++) candidate = `${name}-spotify-${i}`;
  return candidate;
}

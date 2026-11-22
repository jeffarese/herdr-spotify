// Prints a layout with the player added to or taken out of the given places, using the mod's
// own placement code (what the menu does). `right:card` adds the sidebar card instead of the row.
//
//   node place.mjs <layout.json> add status left right:card
//   node place.mjs <layout.json> remove left
import { readFileSync } from "node:fs";
import { addSpot, removeSpot } from "../../mods/spotify/placement.js";

const [file, op, ...spots] = process.argv.slice(2);
if (!file || !["add", "remove"].includes(op)) {
  console.error("usage: node place.mjs <layout.json> add|remove <place>[:card]...");
  process.exit(2);
}
let tree = JSON.parse(readFileSync(file, "utf8"));
for (const arg of spots) {
  const [spot, style] = arg.split(":");
  tree = (op === "add" ? addSpot(tree, spot, { card: style === "card" }) : removeSpot(tree, spot)) ?? tree;
}
process.stdout.write(JSON.stringify(tree));

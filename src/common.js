"use strict";
/* Shared by the manager page, the popup and the background script. */

const ROOT_ID = "root________";
const TOP_FOLDERS = new Set(["toolbar_____", "menu________", "unfiled_____", "mobile______"]);

const ICONS = {
  folder: "M3 6.5A1.5 1.5 0 0 1 4.5 5h3.6l2 2h5.4A1.5 1.5 0 0 1 17 8.5v5A1.5 1.5 0 0 1 15.500 15h-11A1.500 1.500 0 0 1 3 13.500z",
  all: "M6 3.500h8a1 1 0 0 1 1 1V17l-5-3.200L5 17V4.500a1 1 0 0 1 1-1z",
  clock: "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM10 6.500V10l2.500 1.500",
  copies: "M7.500 7.500h8v8h-8zM12.500 7.500v-3h-8v8h3",
  search: "M9 4a5 5 0 1 0 0 10A5 5 0 0 0 9 4zM12.800 12.800 16.500 16.500",
  chevron: "M8 5.500 12.500 10 8 14.500",
  plus: "M10 4.500v11M4.500 10h11",
  divider: "M3 10h14M6 5.500h8M6 14.500h8",
  more: "M5 10h.01M10 10h.01M15 10h.01",
  close: "M5.500 5.500l9 9M14.500 5.500l-9 9",
  check: "M4.500 10.500 8.500 14.500 15.500 6",
  list: "M4 6h12M4 10h12M4 14h12",
  grid: "M4 4h5v5H4zM11 4h5v5h-5zM4 11h5v5H4zM11 11h5v5h-5z",
  edit: "M4 16l.8-3.200 8.400-8.400 2.400 2.400-8.400 8.400z",
  trash: "M4.500 6h11M8 6V4h4v2M6 6l.7 10h6.600L14 6",
};

function icon(name) {
  const ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", "0 0 20 20");
  svg.setAttribute("class", `icon icon-${name}`);
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS(ns, "path");
  path.setAttribute("d", ICONS[name]);
  svg.append(path);
  return svg;
}

/** Tiny element builder: el("button", {class, onclick, "aria-label"}, ...children) */
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (key.startsWith("on")) node.addEventListener(key.slice(2), value);
    else if (key === "value") node.value = value;
    else node.setAttribute(key, value === true ? "" : value);
  }
  node.append(...children.filter((c) => c != null && c !== false));
  return node;
}

function parseUrl(url) {
  try { return new URL(url); } catch { return null; }
}

function hostOf(url) {
  const u = parseUrl(url);
  if (!u) return "";
  return u.hostname.replace(/^www\./, "") || u.protocol.replace(":", "");
}

/** A steady color for a name, so a site always gets the same binding. */
function hueOf(text) {
  let hue = 0;
  for (const ch of text) hue = (hue * 31 + ch.charCodeAt(0)) % 360;
  return hue;
}

const isWeb = (url) => /^https?:/i.test(url || "");

/** Two links are duplicates if they only differ by http/https, www, trailing slash or tracking tags. */
function urlKey(url) {
  const u = parseUrl(url);
  if (!u || !isWeb(url)) return url;
  for (const k of [...u.searchParams.keys()]) {
    if (/^utm_|^(fbclid|gclid)$/i.test(k)) u.searchParams.delete(k);
  }
  const port = u.port ? `:${u.port}` : "";
  return u.hostname.replace(/^www\./, "") + port + u.pathname.replace(/\/+$/, "") + u.search + u.hash;
}

/** Flattens the browser's bookmark tree into lookups the UI can use. */
async function loadLibrary() {
  const [[root], zen] = await Promise.all([browser.bookmarks.getTree(), loadSpaces()]);
  const spaces = zen?.spaces || [];
  const byId = new Map(spaces.map((s) => [s.id, s]));
  // Links to a space that no longer exists make Zen hide the bookmark everywhere, so surface them.
  const spacesOf = (id) => [...new Set((zen?.links[id] || []).map((s) => (byId.has(s) ? s : GONE.id)))]
    .sort((a, b) => spaces.findIndex((s) => s.id === a) - spaces.findIndex((s) => s.id === b));
  const nodes = new Map();
  const folders = [];
  const bookmarks = [];
  const walk = (node, depth, path) => {
    nodes.set(node.id, node);
    node.spaces = spacesOf(node.id);
    if (node.type === "separator") delete node.url; // the browser reports a dummy "data:" address
    if (node.type === "folder") {
      node.path = path;
      node.depth = depth;
      node.count = 0;
      node.inside = new Set();
      if (node.id !== ROOT_ID) folders.push(node);
      const childPath = node.id === ROOT_ID ? [] : [...path, node];
      for (const child of node.children || []) {
        node.count += walk(child, depth + 1, childPath);
        for (const s of child.inside || (child.url ? child.spaces : [])) node.inside.add(s);
      }
      return node.count;
    }
    // "place:" entries are Firefox's own smart folders, not real links.
    if (node.type === "bookmark" && node.url && !node.url.startsWith("place:")) {
      node.path = path;
      node.host = hostOf(node.url);
      bookmarks.push(node);
      return 1;
    }
    node.path = path;
    return 0;
  };
  walk(root, -1, []);
  if ([...nodes.values()].some((n) => n.spaces.includes(GONE.id))) byId.set(GONE.id, GONE);
  return { root, nodes, folders, bookmarks, spaces: byId, activeSpace: zen?.active, hasSpaces: !!zen };
}

/* ---------- Zen spaces ---------- */

const GONE = { id: "gone", name: "Deleted space", icon: "?", color: null };

/** Null when Zen's bridge is off or this isn't Zen; everything else keeps working without it. */
async function loadSpaces() {
  try { return (await browser.zenSpaces?.getState()) || null; } catch (err) { console.error(err); return null; }
}

function spaceIcon(space) {
  const node = el("span", { class: "space-icon", "aria-hidden": "true" });
  let color = space.color;
  if (!color) {
    color = space.id === GONE.id ? "gray" : `hsl(${hueOf(space.id)} 45% 55%)`;
  }
  node.style.setProperty("--space", color);
  if (space.icon.startsWith("data:")) {
    const mask = el("i");
    mask.style.maskImage = `url("${space.icon}")`;
    node.append(mask);
  } else {
    node.append(space.icon || [...space.name][0].toUpperCase());
  }
  return node;
}

/** Toggle buttons for spaces. `states` maps space id to "on", "off" or "mixed". */
function spacePicker(library, states) {
  const hint = el("p", { class: "space-hint" });
  const spaces = [...library.spaces.values()].filter((s) => s.id !== GONE.id);
  const describe = () => {
    const values = spaces.map((s) => states.get(s.id));
    hint.textContent = values.includes("mixed") ? "Dashed spaces apply to only some of these. Leave them to keep it that way."
      : values.includes("on") ? "" : "No space picked, so it shows in every space.";
  };
  const buttons = spaces.map((space) => {
    const button = el("button", { type: "button", class: "space-toggle" }, spaceIcon(space), el("span", {}, space.name));
    const sync = () => button.setAttribute("aria-pressed", { on: "true", mixed: "mixed" }[states.get(space.id)] || "false");
    button.addEventListener("click", () => {
      states.set(space.id, states.get(space.id) === "on" ? "off" : "on");
      sync();
      describe();
    });
    sync();
    return button;
  });
  describe();
  return el("div", { class: "space-picker", role: "group", "aria-label": "Spaces" }, el("div", {}, ...buttons), hint);
}

/** New space list for a bookmark, leaving "mixed" ones as they were. */
const applySpaces = (old, states) => [
  ...old.filter((s) => s !== GONE.id && states.get(s) !== "off"),
  ...[...states].filter(([id, v]) => v === "on" && !old.includes(id)).map(([id]) => id),
];

const folderName = (f) => f.title || "Untitled folder";
const pathText = (path) => path.map(folderName).join(" / ");

/** Site icon if we have seen one, otherwise a colored letter. Never contacts the network. */
function siteTile(url, favicons) {
  const host = hostOf(url);
  const src = favicons[`fav:${host}`];
  if (src) return el("span", { class: "tile" }, el("img", { src, alt: "" }));
  const tile = el("span", { class: "tile letter", "aria-hidden": "true" }, (host[0] || "?").toUpperCase());
  tile.style.setProperty("--hue", hueOf(host));
  return tile;
}

/** Searchable folder list, with "create folder" when the text matches nothing exactly. */
function folderPicker({ library, selected, exclude = () => false, onPick, onCreateParent = "unfiled_____" }) {
  let current = selected;
  let active = 0;
  let options = [];
  const input = el("input", { type: "text", class: "field", placeholder: "Find or create a folder", "aria-label": "Find or create a folder", autocomplete: "off", spellcheck: "false" });
  const list = el("div", { class: "picker-list", role: "listbox", "aria-label": "Folders" });

  const choose = async (option) => {
    if (!option) return;
    if (option.create) {
      const folder = await browser.bookmarks.create({ parentId: onCreateParent, title: option.create, type: "folder" });
      const fresh = await loadLibrary();
      Object.assign(library, fresh);
      current = folder.id;
      input.value = "";
    } else {
      current = option.folder.id;
    }
    draw();
    list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest" });
    onPick(current);
  };

  const draw = () => {
    const q = input.value.trim().toLowerCase();
    const allowed = library.folders.filter((f) => !exclude(f));
    options = allowed
      .filter((f) => !q || pathText([...f.path, f]).toLowerCase().includes(q))
      .map((folder) => ({ folder }));
    if (q && !allowed.some((f) => folderName(f).toLowerCase() === q)) options.push({ create: input.value.trim() });
    active = Math.min(active, Math.max(0, options.length - 1));
    list.replaceChildren(...options.map((o, i) => {
      const isSel = o.folder && o.folder.id === current;
      const row = el("button", {
        type: "button", role: "option", tabindex: "-1", "aria-selected": String(!!isSel),
        class: `picker-row${q && i === active ? " active" : ""}`,
        onclick: () => choose(o),
      }, icon(o.create ? "plus" : "folder"),
      el("span", { class: "picker-name" }, o.create ? `Create “${o.create}”` : folderName(o.folder)),
      q && o.folder?.path.length ? el("span", { class: "picker-path" }, pathText(o.folder.path)) : null,
      isSel ? icon("check") : null);
      if (!q && o.folder) row.style.paddingInlineStart = `${10 + o.folder.depth * 16}px`;
      return row;
    }));
  };

  input.addEventListener("input", () => { active = 0; draw(); });
  input.addEventListener("keydown", (e) => {
    if (!input.value.trim()) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      active = Math.max(0, Math.min(options.length - 1, active + (e.key === "ArrowDown" ? 1 : -1)));
      draw();
      list.children[active]?.scrollIntoView({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      e.stopPropagation();
      input.value = options[active]?.create ? input.value : "";
      choose(options[active]);
    }
  });
  draw();
  return { element: el("div", { class: "picker" }, input, list), input, reveal: () => list.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "center" }) };
}

async function openManager() {
  const url = browser.runtime.getURL("manager.html");
  const tabs = await browser.tabs.query({ currentWindow: true });
  const open = tabs.find((t) => t.url?.startsWith(url));
  if (open) return browser.tabs.update(open.id, { active: true });
  return browser.tabs.create({ url });
}

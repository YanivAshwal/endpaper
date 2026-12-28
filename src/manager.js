"use strict";
const $ = (id) => document.getElementById(id);
const PAGE = 150;
const RECENT_LIMIT = 100;

const saved = JSON.parse(localStorage.getItem("endpaper") || "{}");
const state = {
  view: saved.view || "all",
  sort: saved.sort || "manual",
  layout: saved.layout || "list",
  open: new Set(saved.open || ["toolbar_____", "menu________", "unfiled_____"]),
  query: "",
  lens: null, // in a folder: show it the way this space sees it
  selected: new Set(),
  anchor: null,
};
let lib = null;
let favicons = {};
let entries = [];
let shown = 0;
let renderedKey = "";
let undoStack = [];
let toastTimer = 0;
let dragging = null;
let browserInfo = null;

const persist = () => localStorage.setItem("endpaper", JSON.stringify({ view: state.view, sort: state.sort, layout: state.layout, open: [...state.open] }));
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const currentFolder = () => (state.query ? null : lib.nodes.get(state.view));
/** The space being viewed: its id, "none" for bookmarks shown in every space, or null. */
const currentSpace = () => (!state.query && state.view.startsWith("space:") ? state.view.slice(6) : null);
const inSpace = (b, id) => (id === "none" ? !b.spaces.length : b.spaces.includes(id));
const spaceNames = (ids) => ids.map((id) => lib.spaces.get(id).name).join(" + ") || "Every space";
const canReorder = () => !!currentFolder() && state.sort === "manual";

/** Whether Zen shows this node while you are in the given space. */
const shownIn = (node, space) => !space || !node.spaces.length || node.spaces.includes(space);

/* ---------- What to show ---------- */

function duplicateGroups() {
  const groups = new Map();
  for (const b of lib.bookmarks) {
    const key = urlKey(b.url);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(b);
  }
  return [...groups.values()].filter((g) => g.length > 1)
    .map((g) => g.sort((a, b) => (a.dateAdded || 0) - (b.dateAdded || 0)));
}

function sorted(items) {
  const by = {
    newest: (a, b) => (b.dateAdded || 0) - (a.dateAdded || 0),
    oldest: (a, b) => (a.dateAdded || 0) - (b.dateAdded || 0),
    name: (a, b) => (a.title || a.host).localeCompare(b.title || b.host, undefined, { numeric: true }),
  }[state.sort];
  return by ? [...items].sort(by) : items;
}

function buildEntries() {
  const asItems = (list) => list.map((node) => ({ node }));
  if (state.query) {
    const words = state.query.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = lib.bookmarks.filter((b) => {
      const text = `${b.title} ${b.url} ${pathText(b.path)} ${b.spaces.length ? spaceNames(b.spaces) : ""}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
    return withGroups(sorted(hits));
  }
  if (state.view === "dupes") {
    return duplicateGroups().flatMap((g) => [
      { group: g[0].title || g[0].host, nodes: g, dupes: true }, ...asItems(g),
    ]);
  }
  if (state.view === "recent") {
    return asItems([...lib.bookmarks].sort((a, b) => (b.dateAdded || 0) - (a.dateAdded || 0)).slice(0, RECENT_LIMIT));
  }
  const folder = currentFolder();
  const space = currentSpace();
  if (canReorder()) {
    // Exactly what Zen shows: folders, bookmarks and dividers in their real order.
    return folder.children.filter((n) => shownIn(n, state.lens) && !n.url?.startsWith("place:")).map((node) => ({ node }));
  }
  return withGroups(sorted(lib.bookmarks.filter((b) => (folder ? b.parentId === folder.id && shownIn(b, state.lens) : !space || inSpace(b, space)))));
}

function withGroups(items) {
  // A space has no order of its own; it follows each folder's. So show it folder by folder.
  const how = state.sort === "manual" && currentSpace() ? "folder" : state.sort;
  const keyOf = { site: (b) => b.host, folder: (b) => b.parentId, space: (b) => b.spaces.join() }[how];
  if (!keyOf) return items.map((node) => ({ node }));
  const groups = new Map();
  for (const b of items) {
    const key = keyOf(b);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(b);
  }
  const lists = [...groups.values()];
  if (state.sort === "site") lists.sort((a, b) => b.length - a.length);
  if (state.sort === "space") {
    // Zen's own space order, then bookmarks in several spaces, then those in every space.
    const order = [...lib.spaces.keys()];
    const rank = ([{ spaces }]) => (!spaces.length ? 2000 : spaces.length > 1 ? 1000 : 0) + order.indexOf(spaces[0]);
    lists.sort((a, b) => rank(a) - rank(b));
  }
  return lists.flatMap((nodes) => {
    const [first] = nodes;
    const entry = {
      site: { group: first.host },
      folder: { group: pathText(first.path), folder: first.path.at(-1) },
      space: { group: spaceNames(first.spaces), spaces: first.spaces },
    }[how];
    return [{ ...entry, nodes }, ...nodes.map((node) => ({ node }))];
  });
}

const visibleNodes = () => entries.filter((e) => e.node?.url).map((e) => e.node);

/* ---------- Rendering ---------- */

async function refresh() {
  lib = await loadLibrary();
  const spaceId = state.view.startsWith("space:") && lib.hasSpaces ? state.view.slice(6) : null;
  if (!["all", "recent", "dupes"].includes(state.view) && !lib.nodes.has(state.view) && spaceId !== "none" && !lib.spaces.has(spaceId)) state.view = "all";
  if (!lib.spaces.has(state.lens)) state.lens = null;
  if (!lib.hasSpaces && state.sort === "space") state.sort = "manual";
  for (const id of state.selected) if (!lib.nodes.has(id)) state.selected.delete(id);
  render();
}

function render() {
  const key = `${state.view}|${state.query}|${state.sort}|${state.layout}|${state.lens}`;
  const sameView = key === renderedKey;
  const scrollTop = sameView ? $("scroll").scrollTop : 0;
  const target = sameView ? Math.max(PAGE, shown) : PAGE;
  renderedKey = key;
  entries = buildEntries();
  renderSide();
  renderHeading();
  $("items").className = state.layout;
  $("items").replaceChildren();
  shown = 0;
  renderMore(target);
  if (!entries.length) renderEmpty();
  $("scroll").scrollTop = scrollTop;
  if (state.refocus) {
    document.querySelector(`.item[data-id="${CSS.escape(state.refocus)}"] .item-main`)?.focus();
    state.refocus = null;
  }
  renderBulk();
  persist();
}

function renderMore(count = PAGE) {
  if (shown >= entries.length) return;
  const next = entries.slice(shown, shown + count);
  $("items").append(...next.map((e) => (e.node ? nodeRow(e.node) : groupRow(e))));
  shown += next.length;
}

function renderSide() {
  const dupes = duplicateGroups().reduce((n, g) => n + g.length - 1, 0);
  const view = (id, label, iconName, count) => el("button", {
    class: "side-row", "aria-current": !state.query && state.view === id ? "page" : null, onclick: () => go(id),
  }, icon(iconName), el("span", { class: "side-name" }, label), count ? el("span", { class: "count" }, count.toLocaleString()) : null);
  $("views").replaceChildren(
    view("all", "All bookmarks", "all", lib.bookmarks.length),
    view("recent", "Recently added", "clock"),
    view("dupes", "Duplicates", "copies", dupes),
  );
  renderSpaces();
  const rows = [];
  const add = (folder) => {
    const kids = (folder.children || []).filter((c) => c.type === "folder");
    const isOpen = state.open.has(folder.id);
    // Hide the built-in mobile folder until something has synced into it.
    if (folder.id === "mobile______" && !folder.count) return;
    rows.push(folderRow(folder, kids.length > 0, isOpen));
    if (isOpen) kids.forEach(add);
  };
  lib.root.children.forEach(add);
  const top = $("tree").parentElement.scrollTop;
  $("tree").replaceChildren(...rows);
  $("tree").parentElement.scrollTop = top;
}

function renderSpaces() {
  if (!lib.hasSpaces) {
    const inZen = !!browserInfo?.zen;
    $("spaces").replaceChildren(EDITION === "store" ? (inZen ? el("p", { class: "spaces-off" }, "Using Zen? The Zen edition of Endpaper also shows your spaces.") : "") : el("details", { class: "spaces-off" }, el("summary", {}, "Spaces are off"),
      el("p", {}, "To see your Zen spaces here, open about:config, set extensions.experiments.enabled to true, then turn Endpaper off and on in about:addons.")));
    return;
  }
  const row = (id, name, mark, count) => {
    const button = el("button", { class: "side-row", "data-space": id, "aria-current": currentSpace() === id ? "page" : null, onclick: () => go(`space:${id}`) },
      mark, el("span", { class: "side-name" }, name),
      id === lib.activeSpace ? el("span", { class: "here", title: "The space you’re in now" }, "Now") : null,
      count ? el("span", { class: "count" }, count.toLocaleString()) : null);
    if (id !== GONE.id) acceptSpaceDrop(button, id);
    return button;
  };
  const count = (id) => lib.bookmarks.filter((b) => inSpace(b, id)).length;
  $("spaces").replaceChildren(el("div", { class: "side-head" }, el("span", {}, "Spaces")),
    ...[...lib.spaces.values()].map((s) => row(s.id, s.name, spaceIcon(s), count(s.id))),
    row("none", "Every space", everyIcon(), count("none")));
}

const everyIcon = () => el("span", { class: "space-icon every" }, icon("grid"));

/** Small colored marks for the spaces found inside a folder. */
const spaceDots = (folder) => (folder.inside.size
  ? el("span", { class: "dots", title: spaceNames([...folder.inside]) }, ...[...folder.inside].slice(0, 4).map((id) => spaceIcon(lib.spaces.get(id))))
  : null);

function spaceMarks(node) {
  if (!node.spaces.length) return null;
  const only = node.spaces.length === 1 && lib.spaces.get(node.spaces[0]);
  return el("button", { class: "marks", title: `In ${spaceNames(node.spaces)}. Click to change.`, "aria-label": `Spaces: ${spaceNames(node.spaces)}. Change`, onclick: () => spacesDialog([node.id]) },
    ...node.spaces.map((id) => spaceIcon(lib.spaces.get(id))), only ? el("span", { class: "mark-name" }, only.name) : null);
}

function folderRow(folder, hasKids, isOpen) {
  const toggle = () => {
    state.open.has(folder.id) ? state.open.delete(folder.id) : state.open.add(folder.id);
    persist();
    renderSide();
  };
  const row = el("div", {
    class: `tree-row${!state.query && state.view === folder.id ? " current" : ""}`,
    draggable: TOP_FOLDERS.has(folder.id) ? null : "true",
    oncontextmenu: (e) => { e.preventDefault(); folderMenu(folder, e.clientX, e.clientY); },
  },
  hasKids
    ? el("button", { class: `twisty${isOpen ? " open" : ""}`, "aria-label": `${isOpen ? "Collapse" : "Expand"} ${folderName(folder)}`, "aria-expanded": String(isOpen), onclick: toggle }, icon("chevron"))
    : el("span", { class: "twisty" }),
  el("button", { class: "tree-name", "aria-current": !state.query && state.view === folder.id ? "page" : null, onclick: () => go(folder.id) },
    icon("folder"), el("span", { class: "side-name" }, folderName(folder)), spaceDots(folder),
    folder.count ? el("span", { class: "count" }, folder.count.toLocaleString()) : null),
  el("button", { class: "icon-btn row-more", "aria-label": `Options for ${folderName(folder)}`, onclick: (e) => menuFrom(e, (x, y) => folderMenu(folder, x, y)) }, icon("more")));
  row.style.setProperty("--depth", folder.depth);
  row.addEventListener("dragstart", (e) => startDrag(e, [folder.id]));
  acceptDrop(row, folder);
  return row;
}

function renderHeading() {
  const folder = currentFolder();
  const count = visibleNodes().length;
  const space = currentSpace();
  const spaceInfo = lib.spaces.get(space || (folder && state.lens));
  const mark = spaceInfo && spaceIcon(spaceInfo);
  $("title-icon").replaceChildren(...(mark ? [mark] : []));
  document.body.classList.toggle("in-space", !!mark);
  document.body.style.setProperty("--space", mark ? mark.style.getPropertyValue("--space") : "transparent");
  $("sort").querySelector('[value="space"]').hidden = !lib.hasSpaces;
  let title = { all: "All bookmarks", recent: "Recently added", dupes: "Duplicates" }[state.view];
  let sub = plural(count, "bookmark");
  $("crumbs").replaceChildren();
  $("heading-actions").replaceChildren();
  $("subfolders").replaceChildren();
  $("lens").replaceChildren();
  if (state.query) {
    title = `“${state.query}”`;
    sub = plural(count, "result");
  } else if (state.view === "dupes") {
    const extra = entries.filter((e) => e.group).reduce((n, e) => n + e.nodes.length - 1, 0);
    sub = extra ? `${plural(extra, "extra copy").replace("copys", "copies")} of links you already have. ${VOICE.dupes()}` : "";
    if (extra) $("heading-actions").append(el("button", { class: "btn", onclick: () => removeExtras(entries.filter((e) => e.group).map((e) => e.nodes)) }, "Keep oldest of each"));
  } else if (space) {
    title = space === "none" ? "Every space" : lib.spaces.get(space).name;
    const shared = lib.bookmarks.filter((b) => !b.spaces.length).length;
    if (space === "none") sub += ", shown whichever space you’re in";
    else if (space === GONE.id) sub += ". Zen hides these everywhere. Give them a space, or drop them on Every space.";
    else if (shared) sub += `, plus ${shared.toLocaleString()} shown in every space`;
  } else if (folder) {
    title = folderName(folder);
    folder.path.forEach((f) => $("crumbs").append(el("button", { onclick: () => go(f.id, state.lens) }, folderName(f)), " / "));
    const subs = folder.children.filter((c) => c.type === "folder" && shownIn(c, state.lens));
    if (subs.length) sub += `, ${plural(subs.length, "folder")}`;
    if (lib.hasSpaces) renderLens(folder);
    if (canReorder()) {
      $("heading-actions").append(
        el("button", { class: "btn", onclick: (e) => menuFrom(e, (x, y) => tidyMenu(folder, x, y)) }, "Tidy order"),
        el("button", { class: "btn", onclick: () => addDivider(folder, null, state.lens ? [state.lens] : []) }, "Add divider"));
    } else $("subfolders").append(...subs.map((f) => {
      const card = el("button", { class: "folder-card", draggable: "true", onclick: () => go(f.id, state.lens), oncontextmenu: (e) => { e.preventDefault(); folderMenu(f, e.clientX, e.clientY); } },
        icon("folder"), el("span", { class: "side-name" }, folderName(f)), spaceDots(f), el("span", { class: "count" }, String(f.count)));
      card.addEventListener("dragstart", (e) => startDrag(e, [f.id]));
      acceptDrop(card, f);
      return card;
    }));
  }
  if (!state.query && state.view === "all" && count) sub = VOICE.greeting(plural(count, "bookmark"));
  if (!state.query && state.view === "recent" && count) sub = VOICE.recent();
  $("title").textContent = title;
  $("subtitle").textContent = sub;
  document.title = `${title} · Endpaper`;
  $("sort").value = state.sort;
  $("sort").disabled = !state.query && ["dupes", "recent"].includes(state.view);
  $("as-list").setAttribute("aria-pressed", String(state.layout === "list"));
  $("as-grid").setAttribute("aria-pressed", String(state.layout === "grid"));
}

/** Lets you look at, and arrange, a folder the way one space sees it. */
function renderLens(folder) {
  const pickLens = (id) => { state.lens = id; state.selected.clear(); render(); };
  const chip = (id, name, mark) => el("button", { class: "space-toggle", "aria-pressed": String(state.lens === id), onclick: () => pickLens(id) }, mark, el("span", {}, name));
  $("lens").append(
    chip(null, "All spaces", everyIcon()),
    ...[...lib.spaces.values()].filter((s) => s.id !== GONE.id).map((s) => chip(s.id, s.name, spaceIcon(s))));
  if (!state.lens) return;
  const hidden = folder.children.filter((n) => !shownIn(n, state.lens)).length;
  const shared = folder.children.filter((n) => !n.spaces.length).length;
  const notes = [
    hidden && `${plural(hidden, "item")} from other spaces hidden, and ${hidden === 1 ? "it keeps its" : "they keep their"} place.`,
    shared && canReorder() && "Anything marked with a grid is in every space, so moving it moves it everywhere.",
  ].filter(Boolean);
  if (notes.length) $("lens").append(el("p", { class: "space-hint" }, notes.join(" ")));
}

function renderEmpty() {
  const folder = currentFolder();
  if (folder?.children.some((c) => c.type === "folder")) return;
  const text = state.query ? VOICE.noMatch
    : state.view === "dupes" ? VOICE.noDupes
    : currentSpace() ? VOICE.emptySpace
    : folder ? VOICE.emptyFolder
    : VOICE.emptyLibrary;
  $("items").append(el("div", { class: "empty" }, el("img", { src: "cat.svg", alt: "", width: "190" }), el("strong", {}, text[0]), el("p", {}, text[1])));
}

function groupRow(entry) {
  const marks = entry.spaces ? (entry.spaces.length ? entry.spaces.map((id) => spaceIcon(lib.spaces.get(id))) : [everyIcon()])
    : [entry.folder ? icon("folder") : siteTile(entry.nodes[0].url, favicons)];
  const row = el("div", { class: "group" }, ...marks, el("h2", {}, entry.group),
    el("span", { class: "count" }, String(entry.nodes.length)),
    entry.dupes
      ? el("button", { class: "link-btn", onclick: () => removeExtras([entry.nodes]) }, "Keep oldest")
      : el("button", { class: "link-btn", onclick: () => { entry.nodes.forEach((n) => state.selected.add(n.id)); syncSelection(); } }, "Select all"));
  if (entry.folder) {
    acceptDrop(row, entry.folder);
    if (currentSpace()) {
      const lens = currentSpace() === "none" || currentSpace() === GONE.id ? null : currentSpace();
      row.append(el("button", { class: "link-btn", onclick: () => { state.sort = "manual"; go(entry.folder.id, lens); } }, "Arrange"));
    }
  }
  if (entry.spaces && entry.spaces.length < 2 && entry.spaces[0] !== GONE.id) acceptSpaceDrop(row, entry.spaces[0] || "none");
  return row;
}

const nodeRow = (node) => ({ separator: dividerRow, folder: folderItem }[node.type] || itemRow)(node);

/** Under a space filter, flags what is shared with every other space. */
const sharedMark = (node) => (state.lens && !node.spaces.length && currentFolder()
  ? el("span", { class: "marks", title: "In every space" }, everyIcon()) : null);

function dividerRow(node) {
  const where = lib.hasSpaces ? (node.spaces.length ? `in ${spaceNames(node.spaces)}` : "in every space") : "";
  const row = el("div", { class: "item divider", "data-id": node.id, draggable: "true", tabindex: "-1" },
    el("button", { class: "item-main", "aria-label": `Divider ${where}. Alt or Option with the arrow keys moves it.`, onclick: (e) => (lib.hasSpaces ? spacesDialog([node.id]) : menuFrom(e, (x, y) => dividerMenu(node, x, y))) }, el("hr")),
    spaceMarks(node) || sharedMark(node),
    el("span", { class: "item-actions" },
      el("button", { class: "icon-btn", title: "Delete", "aria-label": "Delete divider", onclick: () => removeNodes([node.id]) }, icon("trash")),
      el("button", { class: "icon-btn", title: "More", "aria-label": "More options for divider", onclick: (e) => menuFrom(e, (x, y) => dividerMenu(node, x, y)) }, icon("more"))));
  tint(row, node);
  row.addEventListener("contextmenu", (e) => { e.preventDefault(); dividerMenu(node, e.clientX, e.clientY); });
  row.addEventListener("dragstart", (e) => startDrag(e, [node.id]));
  reorderable(row, node);
  return row;
}

function folderItem(node) {
  const name = folderName(node);
  const row = el("div", { class: "item is-folder", "data-id": node.id, draggable: "true" },
    el("span", { class: "tile" }, icon("folder")),
    el("button", { class: "item-main", onclick: () => go(node.id, state.lens) }, el("span", { class: "item-title" }, name), el("span", { class: "item-host" }, plural(node.count, "bookmark"))),
    spaceMarks(node) || sharedMark(node) || spaceDots(node),
    el("span", { class: "item-actions" },
      el("button", { class: "icon-btn", title: "More", "aria-label": `More options for ${name}`, onclick: (e) => menuFrom(e, (x, y) => folderMenu(node, x, y)) }, icon("more"))));
  tint(row, node);
  row.addEventListener("contextmenu", (e) => { e.preventDefault(); folderMenu(node, e.clientX, e.clientY); });
  row.addEventListener("dragstart", (e) => startDrag(e, [node.id]));
  reorderable(row, node);
  return row;
}

/** Gives a row its space's color. */
function tint(row, node) {
  if (!node.spaces.length) return;
  row.classList.add("has-space");
  row.style.setProperty("--space", row.querySelector(".marks .space-icon").style.getPropertyValue("--space"));
}

/** Drag to reorder. The middle of a folder means "put inside"; the edges mean "put next to". */
function reorderable(row, node) {
  const zone = (e) => {
    const folder = currentFolder();
    if (!dragging || !canReorder() || dragging.some((id) => id === folder.id || folder.path.some((p) => p.id === id))) return null;
    if (node.type === "folder" && !dragging.includes(node.id)) {
      const box = row.getBoundingClientRect();
      const at = state.layout === "grid" ? (e.clientX - box.left) / box.width : (e.clientY - box.top) / box.height;
      if (at > 0.28 && at < 0.72) return "drop-into";
    }
    return isAfter(e, row) ? "drop-after" : "drop-before";
  };
  row.addEventListener("dragover", (e) => {
    const mark = zone(e);
    if (!mark) return;
    e.preventDefault();
    clearDropMarks();
    row.classList.add(mark);
  });
  row.addEventListener("drop", (e) => {
    const mark = zone(e);
    if (!mark) return;
    e.preventDefault();
    const ids = dragging;
    endDrag();
    if (mark === "drop-into") moveNodes(ids, node.id);
    else placeBeside(ids, node, mark === "drop-after");
  });
}

function itemRow(node) {
  const title = node.title || node.url;
  const showPath = !currentFolder();
  const row = el("div", { class: "item", "data-id": node.id, draggable: "true" },
    el("input", { type: "checkbox", class: "pick", "aria-label": `Select ${title}`, onclick: (e) => { pick(node.id, e.shiftKey); } }),
    siteTile(node.url, favicons),
    el("a", { class: "item-main", href: isWeb(node.url) ? node.url : "#", title: `${title}\n${node.url}`, draggable: "false" },
      el("span", { class: "item-title" }, title), el("span", { class: "item-host" }, node.host)),
    spaceMarks(node) || sharedMark(node),
    showPath ? el("button", { class: "item-path", title: pathText(node.path), onclick: () => go(node.parentId) }, folderName(node.path.at(-1))) : null,
    el("time", {}, node.dateAdded ? new Date(node.dateAdded).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : ""),
    el("span", { class: "item-actions" },
      el("button", { class: "icon-btn", title: "Edit", "aria-label": `Edit ${title}`, onclick: () => editBookmark(node) }, icon("edit")),
      el("button", { class: "icon-btn", title: "Delete", "aria-label": `Delete ${title}`, onclick: () => removeNodes([node.id]) }, icon("trash")),
      el("button", { class: "icon-btn", title: "More", "aria-label": `More options for ${title}`, onclick: (e) => menuFrom(e, (x, y) => bookmarkMenu(node, x, y)) }, icon("more"))));
  row.style.setProperty("--hue", hueOf(node.host));
  tint(row, node);
  markRow(row);
  row.addEventListener("contextmenu", (e) => { e.preventDefault(); bookmarkMenu(node, e.clientX, e.clientY); });
  row.querySelector("a").addEventListener("click", (e) => {
    e.preventDefault();
    if (e.shiftKey || state.selected.size) return pick(node.id, e.shiftKey);
    openLinks([node], !(e.metaKey || e.ctrlKey));
  });
  row.querySelector("a").addEventListener("auxclick", (e) => {
    if (e.button === 1) { e.preventDefault(); openLinks([node], false); }
  });
  row.addEventListener("dragstart", (e) => startDrag(e, state.selected.has(node.id) ? visibleNodes().filter((n) => state.selected.has(n.id)).map((n) => n.id) : [node.id]));
  reorderable(row, node);
  return row;
}

/* ---------- Selection ---------- */

function pick(id, range) {
  const ids = visibleNodes().map((n) => n.id);
  const from = ids.indexOf(state.anchor);
  if (range && from >= 0) {
    const to = ids.indexOf(id);
    ids.slice(Math.min(from, to), Math.max(from, to) + 1).forEach((i) => state.selected.add(i));
  } else {
    state.selected.has(id) ? state.selected.delete(id) : state.selected.add(id);
  }
  state.anchor = id;
  syncSelection();
}

function markRow(row) {
  const on = state.selected.has(row.dataset.id);
  row.classList.toggle("selected", on);
  const box = row.querySelector(".pick");
  if (box) box.checked = on;
}

function syncSelection() {
  document.querySelectorAll(".item").forEach(markRow);
  renderBulk();
}

function clearSelection() {
  state.selected.clear();
  state.anchor = null;
  syncSelection();
}

function renderBulk() {
  const ids = [...state.selected];
  $("bulk").hidden = !ids.length;
  document.body.classList.toggle("selecting", ids.length > 0);
  if (!ids.length) return;
  $("bulk").replaceChildren(
    el("span", {}, `${ids.length} selected`),
    el("button", { onclick: () => openLinks(ids.map((id) => lib.nodes.get(id))) }, "Open"),
    el("button", { onclick: () => moveDialog(ids) }, "Move to…"),
    lib.hasSpaces ? el("button", { onclick: () => spacesDialog(ids) }, "Spaces…") : "",
    el("button", { class: "danger", onclick: () => removeNodes(ids) }, "Delete"),
    el("button", { class: "icon-btn", "aria-label": "Clear selection", onclick: clearSelection }, icon("close")));
}

/* ---------- Actions ---------- */

function go(view, lens = null) {
  state.lens = lens;
  state.view = view;
  state.query = "";
  $("search").value = "";
  lib.nodes.get(view)?.path?.forEach((f) => state.open.add(f.id));
  state.selected.clear();
  render();
}

async function openLinks(nodes, active = false) {
  if (nodes.length > 15 && !(await confirmDialog(`Open ${nodes.length} tabs?`, "This many tabs at once can slow the browser down.", "Open tabs"))) return;
  let failed = 0;
  for (const node of nodes) {
    try { await browser.tabs.create({ url: node.url, active }); } catch { failed++; }
  }
  if (failed) toast(failed === 1 ? "Your browser doesn’t let extensions open that kind of link. Copy it and paste it in the address bar." : `${failed} links can’t be opened by an extension.`);
}

/** Moves nodes, in order, to just before `beforeId` (or to the end of the folder). */
async function placeNodes(ids, parentId, beforeId) {
  for (const id of ids) {
    if (!beforeId) { await browser.bookmarks.move(id, { parentId }); continue; }
    const [[node], [before]] = await Promise.all([browser.bookmarks.get(id), browser.bookmarks.get(beforeId)]);
    const shift = node.parentId === parentId && node.index < before.index ? 1 : 0;
    await browser.bookmarks.move(id, { parentId, index: before.index - shift });
  }
}

/** Puts nodes right next to another one in the same folder. */
function placeBeside(ids, node, after) {
  const siblings = lib.nodes.get(node.parentId).children;
  let at = siblings.findIndex((c) => c.id === node.id) + (after ? 1 : 0);
  while (siblings[at] && ids.includes(siblings[at].id)) at++;
  return moveNodes(ids, node.parentId, siblings[at]?.id || null);
}

/** Moves a row past its visible neighbour, or all the way to one end. */
function nudge(id, direction, allTheWay = false) {
  const rows = entries.map((e) => e.node);
  const from = rows.findIndex((n) => n.id === id);
  const to = allTheWay ? (direction < 0 ? 0 : rows.length - 1) : from + direction;
  if (!rows[to] || to === from) return;
  state.refocus = id;
  return placeBeside([id], rows[to], direction > 0);
}

/** Puts a folder's children in the given order, moving as few as it can. */
async function applyOrder(parentId, ids) {
  const now = (await browser.bookmarks.getChildren(parentId)).map((n) => n.id);
  const wanted = ids.filter((id) => now.includes(id));
  for (const [index, id] of wanted.entries()) {
    if (now[index] === id) continue;
    await browser.bookmarks.move(id, { parentId, index });
    now.splice(now.indexOf(id), 1);
    now.splice(index, 0, id);
  }
}

const TIDY = [
  ["A to Z", (a, b) => (a.title || a.host || "").localeCompare(b.title || b.host || "", undefined, { numeric: true })],
  ["By site", (a, b) => (a.host || "").localeCompare(b.host || "")],
  ["Newest first", (a, b) => (b.dateAdded || 0) - (a.dateAdded || 0)],
  ["Oldest first", (a, b) => (a.dateAdded || 0) - (b.dateAdded || 0)],
];

const tidyMenu = (folder, x, y) => showMenu(x, y, TIDY.map(([label, compare]) => [label, () => tidy(folder, label, compare)]));

/** Sorts each stretch between dividers. Items hidden by the space filter keep their exact spots. */
async function tidy(folder, label, compare) {
  const old = folder.children.map((n) => n.id);
  const next = [...old];
  let slots = [];
  const flush = () => {
    const items = slots.map((i) => folder.children[i]);
    const foldersFirst = (a, b) => (b.type === "folder") - (a.type === "folder");
    items.sort((a, b) => foldersFirst(a, b) || compare(a, b)).forEach((n, i) => { next[slots[i]] = n.id; });
    slots = [];
  };
  folder.children.forEach((n, i) => {
    if (!shownIn(n, state.lens) || n.url?.startsWith("place:")) return;
    if (n.type === "separator") flush(); else slots.push(i);
  });
  flush();
  if (next.join() === old.join()) return toast(VOICE.alreadyTidy());
  await attempt(async () => {
    await applyOrder(folder.id, next);
    done(VOICE.tidied(label), () => applyOrder(folder.id, old));
  });
}

/** Adds a divider before `beforeId` (or at the end), belonging to the given spaces. */
async function addDivider(folder, beforeId, spaces) {
  await attempt(async () => {
    const index = beforeId ? folder.children.findIndex((n) => n.id === beforeId) : undefined;
    const made = await browser.bookmarks.create({ parentId: folder.id, type: "separator", ...(beforeId ? { index } : {}) });
    const own = spaces.filter((s) => s !== GONE.id);
    if (own.length && lib.hasSpaces) await browser.zenSpaces.setSpaces([{ id: made.id, spaces: own }]);
    state.refocus = made.id;
    done(`Divider added${lib.hasSpaces ? ` in ${own.length ? spaceNames(own) : "every space"}` : ""}. Drag it into place.`, () => browser.bookmarks.remove(made.id));
  });
}

/** Menu entries shared by everything that has a place in a folder's order. */
function orderItems(node) {
  if (!canReorder() || node.parentId !== state.view) return [];
  return [
    ["Move to top", () => nudge(node.id, -1, true)],
    ["Move to bottom", () => nudge(node.id, 1, true)],
    node.type === "separator" ? null : ["Add divider above", () => addDivider(currentFolder(), node.id, state.lens ? [state.lens] : node.spaces)],
  ];
}

async function moveNodes(ids, parentId, beforeId = null) {
  const target = lib.nodes.get(parentId) || (await browser.bookmarks.get(parentId))[0];
  const before = ids.map((id) => lib.nodes.get(id)).map(({ id, parentId: p, index }) => ({ id, parentId: p, index }));
  const reorder = before.every((b) => b.parentId === parentId);
  if (reorder && !beforeId && !canReorder()) return;
  await attempt(async () => {
    await placeNodes(ids, parentId, beforeId);
    state.selected.clear();
    const undo = async () => {
      // Park everything at the end first so original positions are free, then restore in order.
      const items = before.sort((a, b) => a.index - b.index);
      for (const b of items) await browser.bookmarks.move(b.id, { parentId: b.parentId });
      for (const b of items) await browser.bookmarks.move(b.id, { parentId: b.parentId, index: b.index });
    };
    done(reorder ? "Order updated" : `Moved ${ids.length === 1 ? "" : `${ids.length} items `}to ${folderName(target)}`, undo);
  });
}

/** A folder stands for itself and everything in it. */
const withContents = (node) => [node, ...(node.children || []).flatMap(withContents)];

/** Sets spaces on each node to `next(currentSpaces)`, with undo. */
async function changeSpaces(ids, next, message) {
  const nodes = [...new Set(ids.map((id) => lib.nodes.get(id)).filter(Boolean).flatMap(withContents))];
  const changes = nodes.map((n) => ({ id: n.id, old: n.spaces, spaces: next(n.spaces) }))
    .filter((c) => [...c.old].sort().join() !== [...c.spaces].sort().join());
  if (!changes.length) return;
  await attempt(async () => {
    await browser.zenSpaces.setSpaces(changes.map(({ id, spaces }) => ({ id, spaces })));
    state.selected.clear();
    done(message, () => browser.zenSpaces.setSpaces(changes.map(({ id, old }) => ({ id, spaces: old }))));
  });
}

const whatMoved = (ids) => {
  const node = lib.nodes.get(ids[0]);
  if (node.type === "separator") return "the divider";
  return ids.length > 1 ? plural(ids.length, "bookmark") : `“${node.title || node.host || "Untitled"}”`;
};

function dropOnSpace(ids, space, add) {
  const name = lib.spaces.get(space)?.name;
  if (space === "none") return changeSpaces(ids, () => [], `${whatMoved(ids)} now ${ids.length > 1 ? "show" : "shows"} in every space`);
  return changeSpaces(ids, (old) => (add ? [...new Set([...old, space])] : [space]), `${add ? "Also put" : "Put"} ${whatMoved(ids)} in ${name}`);
}

function spacesDialog(ids) {
  const nodes = ids.map((id) => lib.nodes.get(id)).flatMap(withContents);
  const states = new Map([...lib.spaces.keys()].filter((id) => id !== GONE.id).map((id) => {
    const n = nodes.filter((node) => node.spaces.includes(id)).length;
    return [id, n === 0 ? "off" : n === nodes.length ? "on" : "mixed"];
  }));
  const isFolder = lib.nodes.get(ids[0]).type === "folder";
  showDialog(`Spaces for ${whatMoved(ids)}`, [isFolder ? el("p", {}, "Applies to the folder and everything in it.") : "", spacePicker(lib, states)], "Save",
    () => changeSpaces(ids, (old) => applySpaces(old, states), "Spaces updated"));
}

async function removeNodes(ids, keep = []) {
  const nodes = ids.map((id) => lib.nodes.get(id)).filter(Boolean);
  const inside = nodes.filter((n) => n.type === "folder").reduce((n, f) => n + f.count, 0);
  if (inside && !(await confirmDialog(`Delete “${folderName(nodes[0])}”?`, `The ${plural(inside, "bookmark")} inside will be deleted too.`, "Delete folder", true))) return;
  await attempt(async () => {
    const copies = nodes.map((n) => structuredClone({ node: strip(n), parentId: n.parentId, index: n.index })).sort((a, b) => a.index - b.index);
    if (keep.length) await browser.zenSpaces.setSpaces(keep.map(({ id, spaces }) => ({ id, spaces })));
    for (const n of nodes) await (n.type === "folder" ? browser.bookmarks.removeTree(n.id) : browser.bookmarks.remove(n.id));
    state.selected.clear();
    done(nodes[0].type === "separator" ? "Divider deleted" : VOICE.removed(nodes.length === 1 ? `“${nodes[0].title || nodes[0].host || "Untitled"}”` : plural(nodes.length, "bookmark")), async () => {
      const links = keep.map(({ id, old }) => ({ id, spaces: old }));
      for (const c of copies) await restore(c.node, c.parentId, c.index, links);
      if (lib.hasSpaces && links.length) await browser.zenSpaces.setSpaces(links);
    });
  });
}

const strip = (n) => ({ type: n.type, title: n.title, url: n.url, spaces: n.spaces, children: n.children?.map(strip) });

/** Recreates a deleted node. Restored bookmarks get new ids, so their spaces are collected in `links`. */
async function restore(node, parentId, index, links) {
  const made = await browser.bookmarks.create({ parentId, index, type: node.type, ...(node.type === "separator" ? {} : { title: node.title }), ...(node.url ? { url: node.url } : {}) });
  if (node.spaces.length) links.push({ id: made.id, spaces: node.spaces });
  for (const [i, child] of (node.children || []).entries()) await restore(child, made.id, i, links);
}

async function removeExtras(groups) {
  const ids = groups.flatMap((g) => g.slice(1).map((n) => n.id));
  if (groups.length > 1 && !(await confirmDialog(`Delete ${ids.length} extra copies?`, lib.hasSpaces ? "The oldest copy of each link stays, and shows in every space its copies did." : "The oldest copy of each link stays where it is.", "Delete copies", true))) return;
  // The survivor takes over its copies' spaces, so nothing vanishes from a space.
  const keep = groups.map((g) => ({
    id: g[0].id, old: g[0].spaces, spaces: g.some((n) => !n.spaces.length) ? [] : [...new Set(g.flatMap((n) => n.spaces))],
  })).filter((k) => k.old.join() !== k.spaces.join());
  await removeNodes(ids, keep);
}

async function attempt(fn) {
  try { await fn(); } catch (err) {
    console.error(err);
    toast(`That didn’t work: ${err.message}`);
    refresh();
  }
}

function done(message, undo) {
  undoStack.push(undo);
  toast(message, true);
}

async function undoLast() {
  const undo = undoStack.pop();
  if (!undo) return;
  $("toast").hidden = true;
  await attempt(undo);
}

function toast(message, withUndo = false) {
  clearTimeout(toastTimer);
  $("toast").replaceChildren(el("span", {}, message), withUndo ? el("button", { onclick: undoLast }, "Undo") : "");
  $("toast").hidden = false;
  toastTimer = setTimeout(() => { $("toast").hidden = true; }, 8000);
}

/* ---------- Dialogs ---------- */

function showDialog(title, body, submitLabel, onSubmit, danger = false) {
  const dialog = $("dialog");
  const error = el("p", { class: "error", role: "alert" });
  dialog.replaceChildren(el("form", {
    onsubmit: async (e) => {
      e.preventDefault();
      const problem = await onSubmit();
      if (problem) error.textContent = problem; else dialog.close("ok");
    },
  }, el("h2", {}, title), ...body, error,
  el("div", { class: "dialog-actions" },
    el("button", { type: "button", class: "btn", onclick: () => dialog.close() }, "Cancel"),
    el("button", { type: "submit", class: `btn ${danger ? "danger" : "primary"}` }, submitLabel))));
  dialog.returnValue = "";
  dialog.showModal();
  return dialog;
}

function confirmDialog(title, text, label, danger = false) {
  return new Promise((resolve) => {
    const dialog = showDialog(title, [el("p", {}, text)], label, () => null, danger);
    dialog.querySelector("[type=submit]").focus();
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "ok"), { once: true });
  });
}

const labelled = (text, input) => el("label", { class: "labelled" }, el("span", {}, text), input);

function editBookmark(node) {
  const title = el("input", { class: "field", type: "text", value: node.title });
  const url = el("input", { class: "field", type: "text", value: node.url, spellcheck: "false" });
  let parentId = node.parentId;
  const picker = folderPicker({ library: lib, selected: parentId, onPick: (id) => { parentId = id; } });
  const states = new Map([...lib.spaces.keys()].map((id) => [id, node.spaces.includes(id) ? "on" : "off"]));
  showDialog("Edit bookmark", [labelled("Name", title), labelled("Address", url),
    lib.hasSpaces ? el("div", { class: "labelled" }, el("span", {}, "Spaces"), spacePicker(lib, states)) : "",
    el("div", { class: "labelled" }, el("span", {}, "Folder"), picker.element)], "Save", async () => {
    if (!parseUrl(url.value.trim())) return "That address isn’t complete. It should start with https://";
    try {
      const old = { title: node.title, url: node.url };
      const next = { title: title.value.trim(), url: url.value.trim() };
      if (next.title !== old.title || next.url !== old.url) {
        await browser.bookmarks.update(node.id, next);
        done("Saved", () => browser.bookmarks.update(node.id, old));
      }
      if (lib.hasSpaces) await changeSpaces([node.id], (old) => applySpaces(old, states), "Spaces updated");
      if (parentId !== node.parentId) await moveNodes([node.id], parentId);
    } catch (err) { return `Couldn’t save: ${err.message}`; }
  });
  picker.reveal();
  title.select();
}

function moveDialog(ids) {
  const moving = new Set(ids);
  let parentId = null;
  const exclude = (f) => moving.has(f.id) || f.path.some((p) => moving.has(p.id));
  const picker = folderPicker({ library: lib, selected: null, exclude, onPick: (id) => { parentId = id; } });
  showDialog(ids.length === 1 ? "Move to" : `Move ${ids.length} bookmarks to`, [picker.element], "Move", async () => {
    if (!parentId) return "Pick a folder first.";
    await moveNodes(ids, parentId);
  });
  picker.input.focus();
}

function nameFolder(heading, value, label, save) {
  const input = el("input", { class: "field", type: "text", value, placeholder: "Folder name", "aria-label": "Folder name" });
  showDialog(heading, [input], label, async () => {
    if (!input.value.trim()) return "Give the folder a name.";
    try { await save(input.value.trim()); } catch (err) { return `Couldn’t save: ${err.message}`; }
  });
  input.select();
}

const newFolder = (parentId) => nameFolder("New folder", "", "Create", async (title) => {
  state.open.add(parentId);
  await browser.bookmarks.create({ parentId, title, type: "folder" });
});

/* ---------- Menus ---------- */

function menuFrom(e, open) {
  e.stopPropagation();
  const box = e.currentTarget.getBoundingClientRect();
  open(box.left, box.bottom + 4);
}

function showMenu(x, y, items) {
  const menu = $("menu");
  const opener = document.activeElement;
  menu.replaceChildren(...items.filter(Boolean).map(([label, action, danger]) =>
    el("button", { role: "menuitem", class: danger ? "danger" : "", onclick: () => { menu.hidden = true; action(); } }, label)));
  menu.hidden = false;
  menu.style.left = `${Math.min(x, innerWidth - menu.offsetWidth - 8)}px`;
  menu.style.top = `${Math.min(y, innerHeight - menu.offsetHeight - 8)}px`;
  menu.firstChild.focus();
  menu.onkeydown = (e) => {
    const move = { ArrowDown: "nextSibling", ArrowUp: "previousSibling" }[e.key];
    if (move) { e.preventDefault(); document.activeElement[move]?.focus(); }
    if (e.key === "Escape") { e.stopPropagation(); menu.hidden = true; opener?.focus(); }
  };
}

function bookmarkMenu(node, x, y) {
  showMenu(x, y, [
    ["Open in new tab", () => openLinks([node], true)],
    ["Open in background", () => openLinks([node])],
    ["Copy link", async () => { await navigator.clipboard.writeText(node.url); toast("Link copied"); }],
    state.view !== node.parentId || state.query ? ["Show in folder", () => go(node.parentId)] : null,
    ["Edit…", () => editBookmark(node)],
    ...orderItems(node),
    ["Move to…", () => moveDialog([node.id])],
    lib.hasSpaces ? ["Spaces…", () => spacesDialog([node.id])] : null,
    ["Delete", () => removeNodes([node.id]), true],
  ]);
}

function dividerMenu(node, x, y) {
  showMenu(x, y, [
    ...orderItems(node),
    lib.hasSpaces ? ["Spaces…", () => spacesDialog([node.id])] : null,
    ["Delete", () => removeNodes([node.id]), true],
  ]);
}

function folderMenu(folder, x, y) {
  const links = lib.bookmarks.filter((b) => b.parentId === folder.id);
  const own = !TOP_FOLDERS.has(folder.id);
  showMenu(x, y, [
    ["New folder inside…", () => newFolder(folder.id)],
    links.length ? [`Open all ${links.length} in tabs`, () => openLinks(links)] : null,
    ...orderItems(folder),
    own ? ["Rename…", () => nameFolder("Rename folder", folder.title, "Rename", async (title) => {
      const old = folder.title;
      await browser.bookmarks.update(folder.id, { title });
      done("Renamed", () => browser.bookmarks.update(folder.id, { title: old }));
    })] : null,
    lib.hasSpaces && folder.count ? ["Spaces for everything inside…", () => spacesDialog(own ? [folder.id] : folder.children.map((c) => c.id))] : null,
    own ? ["Move to…", () => moveDialog([folder.id])] : null,
    own ? ["Delete", () => removeNodes([folder.id]), true] : null,
  ]);
}

/* ---------- Drag and drop ---------- */

function startDrag(e, ids) {
  e.stopPropagation();
  dragging = ids;
  e.dataTransfer.effectAllowed = "copyMove";
  e.dataTransfer.setData("text/plain", ids.map((id) => lib.nodes.get(id)?.url || "").join("\n"));
  document.body.classList.add("dragging");
}

const isAfter = (e, row) => {
  const box = row.getBoundingClientRect();
  return state.layout === "grid" && !row.classList.contains("divider") ? e.clientX > box.left + box.width / 2 : e.clientY > box.top + box.height / 2;
};
const clearDropMarks = () => document.querySelectorAll(".drop-into, .drop-before, .drop-after").forEach((n) => n.classList.remove("drop-into", "drop-before", "drop-after"));
function endDrag() {
  dragging = null;
  clearDropMarks();
  document.body.classList.remove("dragging");
}

/** Dropping puts bookmarks in just that space; holding Option/Alt adds it to the ones they have. */
function acceptSpaceDrop(row, space) {
  row.addEventListener("dragover", (e) => {
    if (!dragging) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = e.altKey ? "copy" : "move";
    clearDropMarks();
    row.classList.add("drop-into");
  });
  row.addEventListener("dragleave", () => row.classList.remove("drop-into"));
  row.addEventListener("drop", (e) => {
    if (!dragging) return;
    e.preventDefault();
    const ids = dragging;
    endDrag();
    dropOnSpace(ids, space, e.altKey);
  });
}

function acceptDrop(row, folder) {
  const ok = () => dragging && !dragging.some((id) => id === folder.id || folder.path.some((p) => p.id === id));
  row.addEventListener("dragover", (e) => {
    if (!ok()) return;
    e.preventDefault();
    clearDropMarks();
    row.classList.add("drop-into");
  });
  row.addEventListener("dragleave", () => row.classList.remove("drop-into"));
  row.addEventListener("drop", (e) => {
    if (!ok()) return;
    e.preventDefault();
    const ids = dragging.filter((id) => lib.nodes.get(id).parentId !== folder.id);
    endDrag();
    if (ids.length) moveNodes(ids, folder.id);
  });
}

function welcome() {
  const keys = (text) => el("kbd", {}, text);
  const alt = navigator.platform.startsWith("Mac") ? "Option" : "Alt";
  $("welcome").append(el("section", { class: "welcome" },
    el("h2", {}, "Welcome to your library"),
    el("p", {}, "These are the bookmarks you already had, on nicer shelves. Changes here show up in your browser too, and nothing leaves it."),
    el("ul", {},
      el("li", {}, keys(`${alt}+Shift+S`), " shelves the page you’re on"),
      el("li", {}, keys(`${alt}+Shift+B`), " brings you back here"),
      el("li", {}, keys("/"), " searches everything")),
    el("button", { class: "btn primary", onclick: () => { localStorage.setItem("welcomed", "1"); $("welcome").replaceChildren(); } }, "Start browsing")));
}

/* ---------- Wiring ---------- */

$("search-icon").append(icon("search"));
$("new-folder").append(icon("plus"));
$("as-list").append(icon("list"));
$("as-grid").append(icon("grid"));
$("new-folder").onclick = () => newFolder(currentFolder()?.id || "toolbar_____");
$("search").oninput = (e) => { state.query = e.target.value.trim(); state.selected.clear(); render(); };
$("sort").onchange = (e) => { state.sort = e.target.value; render(); };
$("as-list").onclick = () => { state.layout = "list"; render(); };
$("as-grid").onclick = () => { state.layout = "grid"; render(); };
document.addEventListener("dragend", endDrag);
document.addEventListener("pointerdown", (e) => { if (!$("menu").contains(e.target)) $("menu").hidden = true; });
$("scroll").addEventListener("scroll", () => { $("menu").hidden = true; });
new IntersectionObserver((seen) => { if (seen[0].isIntersecting && lib) renderMore(); }, { root: $("scroll"), rootMargin: "600px" }).observe($("sentinel"));

document.addEventListener("keydown", (e) => {
  if ($("dialog").open || !$("menu").hidden) return;
  const typing = e.target.matches("input:not([type=checkbox]), select");
  const mod = e.metaKey || e.ctrlKey;
  if (e.key === "Escape") {
    if (state.selected.size) clearSelection();
    else if (state.query) { $("search").value = ""; state.query = ""; render(); }
    return;
  }
  if (e.key === "ArrowDown" && e.target === $("search")) { e.preventDefault(); document.querySelector(".item .item-main")?.focus(); return; }
  if (e.key === "Enter" && e.target === $("search")) { const first = visibleNodes()[0]; if (state.query && first) openLinks([first], true); return; }
  if (typing) return;
  const row = e.target.closest?.(".item");
  if (e.key === "/" || (mod && e.key === "f")) { e.preventDefault(); $("search").select(); $("search").focus(); }
  else if (mod && e.key === "a") { e.preventDefault(); visibleNodes().forEach((n) => state.selected.add(n.id)); syncSelection(); }
  else if (mod && e.key === "z") { e.preventDefault(); undoLast(); }
  else if (e.key === "Delete" || e.key === "Backspace") {
    const ids = state.selected.size ? [...state.selected] : row ? [row.dataset.id] : [];
    if (ids.length) { e.preventDefault(); removeNodes(ids); }
  } else if (row?.querySelector(".pick") && e.key === "x" && !mod) pick(row.dataset.id, false);
  else if (row && (e.key === "ArrowDown" || e.key === "ArrowUp")) {
    e.preventDefault();
    if (e.altKey) { if (canReorder()) nudge(row.dataset.id, e.key === "ArrowDown" ? 1 : -1); return; }
    let next = row;
    do next = e.key === "ArrowDown" ? next.nextElementSibling : next.previousElementSibling; while (next && !next.matches(".item"));
    next?.querySelector(".item-main").focus();
  }
});

let refreshTimer = 0;
const queueRefresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 60); };
for (const event of ["onCreated", "onRemoved", "onChanged", "onMoved"]) browser.bookmarks[event].addListener(queueRefresh);
browser.zenSpaces?.onChanged.addListener(queueRefresh);
// Spaces can be renamed or recolored while Endpaper is in the background.
document.addEventListener("visibilitychange", () => { if (!document.hidden) queueRefresh(); });
browser.storage.onChanged.addListener((changes) => {
  for (const [key, { newValue }] of Object.entries(changes)) if (key.startsWith("fav:")) favicons[key] = newValue;
  queueRefresh();
});

(async () => {
  [favicons, browserInfo] = await Promise.all([browser.storage.local.get(null), browser.runtime.getBrowserInfo()]);
  if (!localStorage.getItem("welcomed")) welcome();
  await refresh();
})();

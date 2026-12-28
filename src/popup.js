"use strict";
(async () => {
  const form = document.getElementById("form");
  document.getElementById("open").onclick = async () => { await openManager(); window.close(); };

  const [[tab], library, store] = await Promise.all([
    browser.tabs.query({ active: true, currentWindow: true }), loadLibrary(), browser.storage.local.get(null),
  ]);
  if (!isWeb(tab?.url)) {
    form.append(el("p", { class: "popup-note" }, "This page can’t be bookmarked. Open a website and try again."));
    return;
  }

  const existing = library.bookmarks.find((b) => urlKey(b.url) === urlKey(tab.url));
  let parentId = existing?.parentId || (library.nodes.has(store.lastFolder) ? store.lastFolder : "unfiled_____");
  const icons = tab.favIconUrl?.startsWith("data:image/") ? { [`fav:${hostOf(tab.url)}`]: tab.favIconUrl } : store;
  const title = el("input", { class: "field", type: "text", value: existing?.title || tab.title || "", "aria-label": "Name" });
  const picker = folderPicker({ library, selected: parentId, onPick: (id) => { parentId = id; } });
  const spaceStates = new Map([...library.spaces.keys()].map((id) => [id, (existing ? existing.spaces.includes(id) : id === library.activeSpace) ? "on" : "off"]));
  const error = el("p", { class: "error", role: "alert" });

  const run = async (action, word) => {
    try {
      await action();
      // A quick library stamp, so you know it worked before the popup goes.
      document.body.append(el("div", { class: "stamp", role: "status" }, el("span", {}, word, el("small", {}, new Date().toLocaleDateString(undefined, { day: "2-digit", month: "short", year: "numeric" })))));
      setTimeout(() => window.close(), 650);
    } catch (err) { error.textContent = `Couldn’t save: ${err.message}`; }
  };

  form.append(
    el("div", { class: "popup-page" }, siteTile(tab.url, icons),
      el("div", {}, el("strong", {}, existing ? "Already on your shelf" : "Shelve this page"), el("span", {}, hostOf(tab.url)))),
    title, library.hasSpaces ? spacePicker(library, spaceStates) : "", picker.element, error,
    el("div", { class: "dialog-actions" },
      existing ? el("button", { type: "button", class: "btn danger-text", onclick: () => run(() => browser.bookmarks.remove(existing.id), "Removed") }, "Remove") : null,
      el("button", { type: "submit", class: "btn primary" }, existing ? "Update" : "Save")));

  form.onsubmit = (e) => {
    e.preventDefault();
    run(async () => {
      let id = existing?.id;
      const name = title.value.trim() || tab.url;
      if (existing) {
        await browser.bookmarks.update(existing.id, { title: name });
        if (existing.parentId !== parentId) await browser.bookmarks.move(existing.id, { parentId });
      } else {
        id = (await browser.bookmarks.create({ parentId, title: name, url: tab.url })).id;
      }
      if (library.hasSpaces) await browser.zenSpaces.setSpaces([{ id, spaces: applySpaces(existing?.spaces || [], spaceStates) }]);
      await browser.storage.local.set({ lastFolder: parentId });
    }, existing ? "Updated" : "Shelved");
  };
  picker.reveal();
  // The browser drops focus while it swaps the popup into view, so claim it again once shown.
  const focusTitle = () => {
    if (document.activeElement !== document.body && document.activeElement !== title) return;
    title.focus();
    title.select();
  };
  focusTitle();
  const refocus = () => { if (document.activeElement === document.body) focusTitle(); };
  window.addEventListener("focus", refocus);
  for (const ms of [50, 150, 400]) setTimeout(refocus, ms);
})();

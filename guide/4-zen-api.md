# 4. zen/api.js: reaching inside Zen

Open `src/zen/api.js`. This is the most powerful file, and the only one that isn't ordinary extension code.

## Why it's different

Normal extensions live in a sandbox. They can use only what the browser offers under `browser.something`, and Zen doesn't offer spaces.

An **experiment API** lets an extension add its own `browser.something`. The code behind it runs inside the browser with full access, so:

- it needs a special setting turned on
- Mozilla's store won't accept it, which is why there are two editions
- a mistake here could damage real data, so it does as little as possible

`schema.json` describes the new functions. Zen checks every call against it, and it's what makes `browser.zenSpaces.getState()` exist.

## Reading: [`getState`](../src/zen/api.js#L97)

1. **Find a normal Zen window.** [`zenWindow`](../src/zen/api.js#L74) skips private ones, which have no real spaces.
2. **List the spaces** with their name, icon and color. Icons are files inside Zen that a web page can't open, so [`loadIcon`](../src/zen/api.js#L79) reads each one and passes along its contents.
3. **Read the links from the database.** Zen keeps bookmarks in a database called SQLite. `SELECT ... FROM` is **SQL**, the language for asking databases questions. This one means "give me every pair of bookmark and space".

```js
(links[id] ||= []).push(space)
```

`||=` means "if there's nothing here yet, put this in". It's the laundry piles again, in one line.

## Writing: [`setSpaces`](../src/zen/api.js#L114)

This changes Zen's real data, so it has three safety habits:

**All or nothing.** Everything happens inside `executeTransaction`. If any step fails, the database undoes the lot, so you never end up half-changed.

**Check first.** It skips bookmarks that no longer exist, and ignores spaces it doesn't recognize.

**Never glue values into SQL.**

```js
db.executeCached("DELETE ... WHERE bookmark_guid = :guid", { guid })
```

`:guid` is a slot that the database fills safely. Pasting the value into the text instead is the famous "SQL injection" hole.

At the end, `notifyObservers` announces the change. Zen's own bookmarks bar listens for that same announcement and redraws itself.

## Hiding dividers: [`DividerHider`](../src/zen/api.js#L11)

Zen's code says "Always include separators", so dividers ignore spaces. This **class** fixes that. A class is a blueprint: `new DividerHider(win)` makes one for each browser window, and `this` means "this particular one".

- `constructor` starts watching. A `MutationObserver` is a lookout that calls you when part of the page changes. Here it watches the bookmarks bar.
- `mark` goes through the dividers and asks Zen's own function, `isBookmarkInAnotherWorkspace`, whether each belongs elsewhere. If so, it hides it.
- `stop` puts everything back. Turn Endpaper off and Zen looks exactly as it did.

It never deletes or moves a divider. It only hides them on screen.

[`onStartup`](../src/zen/api.js#L48) runs when Zen starts, even if you never open Endpaper. That's why dividers behave from the first moment.

## What could break

This file relies on Zen's private parts, such as `gZenWorkspaces` and the `zen_bookmarks_workspaces` table. Zen can rename those in any update. If it does, `loadSpaces` in common.js catches the error, and Endpaper carries on without spaces.

If spaces ever vanish after an update, start here.

---

## The other files, briefly

- **`manifest.json`:** the extension's ID card, with its name, permissions, shortcuts and files. The browser reads it first.
- **`style.css`:** all the looks. The names starting with `--` at the top are variables, and `light-dark(a, b)` picks one for light or dark mode. Change `--canvas` for an instant new mood.
- **`build.py`:** packs `src/` into the two editions.
- **`marble.py`:** draws the marbled paper. Change the number in `default_rng(7)` for a different pattern.

# 1. common.js: the toolbox

Open `src/common.js` beside this. The page, the popup and the background script all load it, so it holds anything more than one of them needs.

## Building page elements: [`el`](../src/common.js#L38)

Plain JavaScript is wordy when it creates a button:

```js
const b = document.createElement("button");
b.setAttribute("class", "btn");
b.addEventListener("click", save);
b.append("Save");
```

`el` squeezes that into one line:

```js
el("button", { class: "btn", onclick: save }, "Save")
```

Inside, it loops over the properties and decides what each one is:

- **Missing or `false`:** skip it. That's why the code can say `draggable: isTop ? null : "true"`.
- **Starts with `on`:** it's an event. `key.slice(2)` turns `"onclick"` into `"click"`.
- **`value`:** set directly, because text boxes treat it specially.
- **Anything else:** an ordinary HTML attribute.

The `.filter` on the last lines drops empty children, so you can write `condition ? el(...) : null` in the middle of a list.

**Why it matters for safety.** `append("text")` always adds *text*. If a bookmark is named `<img onerror=...>`, you see those characters and nothing runs. Building pages by gluing HTML strings together is how extensions get hacked. One of the tests checks exactly this.

## Understanding addresses

**[`parseUrl`](../src/common.js#L50)** wraps `new URL(url)` in `try / catch`. `new URL` throws an error on nonsense, and this turns that into a calm `null`.

**[`hostOf`](../src/common.js#L54)** gives `github.com` from a full address. `/^www\./` is a **regular expression**, a text pattern: `^` means "at the start", and `\.` means a real dot.

**[`urlKey`](../src/common.js#L70)** decides what counts as a duplicate. It boils an address down to its essentials, so these all become `github.com`:

```
http://www.github.com
https://github.com/
https://github.com/?utm_source=newsletter
```

Two bookmarks are duplicates when their keys match. It keeps `u.hash` (the `#part`) because on some sites that's a different page.

**[`hueOf`](../src/common.js#L61)** gives each site a steady color. It mixes the letters into a number from 0 to 359, a position on the color wheel. The same text always gives the same number, so a book's cover never changes color. `% 360` means "the remainder after dividing by 360", which keeps it in range.

## The heart: [`loadLibrary`](../src/common.js#L81)

The browser hands over bookmarks as a **tree**: folders holding folders holding bookmarks. Trees are awkward to search, so this flattens it into handy shapes.

**Step 1. Ask for two things at once.**

```js
const [[root], zen] = await Promise.all([browser.bookmarks.getTree(), loadSpaces()]);
```

`Promise.all` waits for both together instead of one after the other. `getTree()` returns a list with one item, hence `[root]` inside.

**Step 2. Walk the tree.** `walk` is a function that calls *itself* on each child. That's **recursion**, the natural fit for trees:

```
walk(Toolbar)                       returns 3
 ├─ walk(GitHub)                    returns 1
 └─ walk(Recipes)                   returns 2
     ├─ walk(Dal)                   returns 1
     └─ walk(Bread)                 returns 1
```

A bookmark returns `1`. A folder adds up what its children return. So `node.count` comes out right however deep the folders go.

On the way through, it pins extra facts on each node:

| Added | Meaning |
|---|---|
| `path` | The folders above it, outermost first |
| `depth` | How far to indent it in the sidebar |
| `spaces` | Which Zen spaces it's in. Empty means all of them |
| `inside` | For folders: every space found within, for the colored dots |
| `host` | For bookmarks: the site |

Three odd cases are handled here so nothing else has to think about them:

- **Dividers** arrive with a fake address, `data:`. It's deleted. Before that fix, a divider was counted as a bookmark.
- **`place:` entries** are the browser's own smart folders, so they're left out.
- **Deleted spaces.** A bookmark can point to a space that's gone, and Zen then hides it everywhere. Those are filed under a stand-in called [`GONE`](../src/common.js#L125) so you can rescue them.

**Step 3. Return a bundle.** The page keeps it as `lib`:

```js
{ root, nodes, folders, bookmarks, spaces, activeSpace, hasSpaces }
```

`nodes` is a Map from id to node. Looking something up by id happens all the time, and a Map does it instantly.

## Spaces

**[`loadSpaces`](../src/common.js#L128)** is one line with a lot of caution in it:

```js
try { return (await browser.zenSpaces?.getState()) || null; } catch ...
```

In Firefox, or in Zen with the setting off, `browser.zenSpaces` doesn't exist. The `?.` turns that into `null` instead of a crash, and the rest of the app treats `null` as "no spaces here". This is why one codebase can make both editions.

**[`spacePicker`](../src/common.js#L150)** draws the space buttons. Each space has one of three states: `on`, `off` or `mixed`. Mixed happens when you select several bookmarks and only some are in that space.

**[`applySpaces`](../src/common.js#L174)** works out the result. Read it as two lists joined:

1. the old spaces, except any you turned **off**
2. any you turned **on** that weren't there before

A `mixed` space matches neither rule, so each bookmark keeps whatever it had.

## [`folderPicker`](../src/common.js#L193)

The searchable folder list in the popup and dialogs. It's a good example of a closure: `current`, `active` and `options` belong to that one picker.

- `draw()` rebuilds the list for whatever you've typed.
- `choose()` handles a pick, creating the folder first if needed.
- `onPick` is a function *you* pass in. The picker calls it to report the choice, without knowing who's asking.

## Check yourself

1. Why does `walk` return a number?
2. What would `urlKey` need in order to treat `m.example.com` and `example.com` as the same?
3. Why is `spaces` an empty list, rather than missing, when a bookmark has none?

<details><summary>Answers</summary>

1. So each folder can add up its children's counts, at any depth.
2. Another replacement, like the `www.` one: `.replace(/^m\./, "")`.
3. So every other line can call `.length` or `.includes` on it without first checking that it exists.
</details>

**Next:** [2. manager.js](2-manager.md)

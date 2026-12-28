# Start here

These guides sit beside the code. Put a guide on one side and its source file on the other. Links like [`render`](../src/manager.js#L132) jump to that line.

| Read | Beside | You'll learn |
|---|---|---|
| This page | nothing yet | The JavaScript you need, using lines from this project |
| [1. common.js](1-common.md) | `src/common.js` | Turning browser data into something usable |
| [2. manager.js](2-manager.md) | `src/manager.js` | How the whole page works |
| [3. popup and background](3-popup-and-background.md) | `src/popup.js`, `src/background.js` | The small pieces around the page |
| [4. zen/api.js](4-zen-api.md) | `src/zen/api.js` | Reaching inside Zen |

## The big idea

Everything on the page follows one loop:

```
   browser's bookmarks
          │  load     loadLibrary()
          ▼
         lib          plain data: every folder, bookmark and space
          │  choose   buildEntries()
          ▼
       entries        the list for the current view
          │  draw     render()
          ▼
      the page
          │  you click or drag something
          ▼
   change the browser's bookmarks ──► the browser says "something changed" ──► back to the top
```

The code **never edits the page directly after a change**. It changes the real bookmarks, then redraws from scratch. That's slightly wasteful, but the page can't drift out of step with the browser. If you remember one thing, make it this.

## JavaScript survival kit

### Names for things

```js
const PAGE = 150;   // can't be pointed at something else
let shown = 0;      // can be changed later
```

`const` doesn't freeze what's *inside* an object. `state` is a `const`, yet `state.view = "all"` is fine, because it's still the same object.

### Two ways to write a function

```js
function hostOf(url) { return ...; }

const isWeb = (url) => /^https?:/i.test(url || "");
```

The second is an **arrow function**. With no `{ }` after the arrow, whatever follows is returned automatically. So `(b) => b.host` means "given b, give me back b.host".

Functions are values, like numbers. You can store them, and you can hand them to other functions. This project does that constantly:

```js
onclick: () => go("all")    // hands over a function to run later
onclick: go("all")          // WRONG: runs go right now
```

### Text with holes

```js
`Moved to ${folderName(target)}`
```

Backticks let you drop values into text with `${ }`.

### Lists: filter, map, and friends

Instead of writing loops, you describe what you want:

```js
folder.children
  .filter((c) => c.type === "folder")   // keep only the folders
  .map((f) => folderName(f))            // turn each into its name
```

| Method | What it gives back |
|---|---|
| `filter(test)` | A shorter list of the items that pass |
| `map(fn)` | A same-length list with each item transformed |
| `find(test)` | The first item that passes, or `undefined` |
| `some(test)` / `every(test)` | `true` or `false` |
| `flatMap(fn)` | Like `map`, but `fn` returns lists and they're joined into one |
| `reduce(fn, start)` | One value built up from all of them, such as a total |

### Pulling things apart

```js
const { title, url } = node;      // same as node.title and node.url
const [first] = nodes;            // same as nodes[0]
const [[tab], library] = ...      // first item of the first list, then the second thing
```

This is **destructuring**. The shape on the left mirrors the shape of the data.

### The three dots

```js
[...a, ...b]              // a new list: everything in a, then everything in b
{ ...entry, nodes }       // a copy of entry, plus a nodes property
el(tag, props, ...kids)   // in a function: collect all remaining arguments
```

### "Only if it exists"

```js
row?.focus()              // do nothing if row is missing
zen?.spaces || []         // use an empty list if there's nothing there
test ? a : b              // a if test is true, otherwise b
```

Without `?.`, asking for something on a missing value crashes with "can't access property".

### Set and Map

A **Set** is a bag with no repeats, great for "is this one selected?". A **Map** is a lookup table from a key to a value.

```js
state.selected.has(id)    // is it in the bag?
lib.nodes.get(id)         // look up a bookmark by its id
```

### Waiting: async and await

Asking the browser for bookmarks takes a moment, so it hands back a **promise**: an IOU for a value. `await` pauses *this function* until the IOU is paid, while the rest of the page keeps working.

```js
async function refresh() {
  lib = await loadLibrary();
  render();                 // only runs once lib is ready
}
```

`await` works only inside a function marked `async`. Forgetting it is the classic bug: you end up holding the IOU instead of the value.

### Functions that remember

```js
function folderPicker(...) {
  let current = selected;
  const choose = () => { current = ...; };
  return { element, ... };
}
```

`folderPicker` finishes, but `choose` still remembers `current`. That's a **closure**. It gives each picker its own private memory.

## A way to experiment

Open Endpaper in Zen and press `Cmd+Option+K` for the console. The page's own variables are available there, so you can look around safely:

```js
lib.bookmarks.length
lib.bookmarks.map((b) => b.host)
urlKey("http://www.github.com/")
```

Those only read. Calls such as `moveNodes(...)` change your real bookmarks.

**Next:** [1. common.js](1-common.md)

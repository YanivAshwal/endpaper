# 2. manager.js: the page itself

Open `src/manager.js` beside this. It's long, but it's the loop from the first guide, in order: **remember, choose, draw, act.** Comments like `/* ---- Rendering ---- */` mark the sections.

## Part 1: What the page remembers

[`state`](../src/manager.js#L7) holds *your choices*: the view, the sorting, what's selected.

[`lib`](../src/manager.js#L17) holds *the bookmarks*, straight from `loadLibrary`.

Keeping them apart matters. `lib` can be thrown away and reloaded at any moment. Your choices survive.

[`persist`](../src/manager.js#L27) saves some choices in `localStorage`, a small notebook the browser keeps for the page. It only stores text, so `JSON.stringify` turns the object into text and `JSON.parse` turns it back.

A few tiny helpers are used everywhere:

| Helper | Answers |
|---|---|
| [`currentFolder`](../src/manager.js#L29) | Which folder am I in, if any? |
| [`currentSpace`](../src/manager.js#L31) | Which space am I viewing, if any? |
| [`canReorder`](../src/manager.js#L34) | Does dragging to reorder make sense here? |
| [`shownIn`](../src/manager.js#L37) | Would Zen show this in that space? |

`shownIn` is Zen's rule in one line: yes if there's no filter, **or** it has no spaces of its own, **or** its spaces include this one. In `a || b || c`, JavaScript stops at the first true one.

## Part 2: Choosing what to show

[`buildEntries`](../src/manager.js#L61) looks at `state` and returns a flat list. Each entry is either a thing to show or a heading:

```js
{ node: ... }                  // a bookmark, folder or divider
{ group: "Work", nodes: [...] } // a heading above some of them
```

It checks each case in turn and returns early:

1. **Searching?** Split your words, and keep bookmarks containing *every* word somewhere in the title, address, folder or space.
2. **Duplicates?** Use the groups from [`duplicateGroups`](../src/manager.js#L41).
3. **Recent?** Sort by date and take the first 100.
4. **A folder in "My order"?** Return its children exactly as the browser orders them, dividers included.
5. **Otherwise,** filter, sort and maybe group.

### Grouping: [`withGroups`](../src/manager.js#L88)

The pattern here is worth learning, because you'll meet it in every language:

```js
const groups = new Map();
for (const b of items) {
  const key = keyOf(b);
  if (!groups.has(key)) groups.set(key, []);   // first one of its kind? start a pile
  groups.get(key).push(b);                     // add it to the pile
}
```

It's sorting laundry into piles. `keyOf` decides which pile, so grouping by site, folder or space is the same code with a different `keyOf`.

### How sorting works

```js
(a, b) => b.dateAdded - a.dateAdded
```

`sort` hands you two items and asks which goes first. **Negative** means `a`, **positive** means `b`. Newer dates are bigger numbers, so `b - a` puts the newest first.

`[...items].sort(by)` copies the list first, because `sort` rearranges the original.

## Part 3: Drawing

[`refresh`](../src/manager.js#L122) reloads the data, tidies up any choices that no longer make sense (such as a folder that was deleted), then calls [`render`](../src/manager.js#L132).

`render` clears the page and rebuilds it. Two details keep that pleasant:

- **It draws 150 rows at a time.** [`renderMore`](../src/manager.js#L155) adds the next batch as you near the bottom. An `IntersectionObserver` near the end of the file watches an invisible marker and says when it's close.
- **It keeps your place.** `renderedKey` records the view, search and sorting. If they haven't changed, it restores your scroll position.

Then one function per part of the screen: [`renderSide`](../src/manager.js#L162), [`renderSpaces`](../src/manager.js#L188), [`renderHeading`](../src/manager.js#L247), [`renderLens`](../src/manager.js#L306).

Rows come from [`nodeRow`](../src/manager.js#L352), which picks the right builder:

```js
({ separator: dividerRow, folder: folderItem }[node.type] || itemRow)(node)
```

Take it slowly. It looks up `node.type` in a small table of functions, falls back to `itemRow`, then calls whichever it got.

## Part 4: Acting

Every action has the same shape. Here's [`changeSpaces`](../src/manager.js#L641):

1. **Work out the changes**, remembering the old values.
2. **Stop if nothing would change.**
3. **Do it**, inside [`attempt`](../src/manager.js#L712), which shows a message if anything goes wrong.
4. **Hand [`done`](../src/manager.js#L720) a function that reverses it.**

Notice there's no redraw. Changing a bookmark makes the browser announce it, and that triggers `refresh`.

### Undo is a stack of functions

```js
done("Renamed", () => browser.bookmarks.update(folder.id, { title: old }));
```

The second argument isn't run now. It's saved in `undoStack`. [`undoLast`](../src/manager.js#L725) takes the last one off and runs it. The closure remembers `folder.id` and `old` until then.

A deleted bookmark can't be brought back, only recreated, so it gets a new id and today's date. That's why [`restore`](../src/manager.js#L696) collects `links`: spaces are attached by id, so they have to be re-attached to the new one.

### Moving things: [`placeNodes`](../src/manager.js#L526)

The trickiest arithmetic in the project. Say you move A to just before D:

```
position   0 1 2 3
before     A B C D      D is at 3
after      B C A D      A lands at 2, not 3
```

Taking A out makes everything after it slide down one. So when an item moves *later* in the same folder, the target drops by one. That's what `shift` is.

### Tidying without disturbing others: [`tidy`](../src/manager.js#L575)

This is my favorite part. Imagine a folder, viewed as Work:

```
slot       0      1       2      3
holds      zeta   (Home)  alpha  (Home)
```

It notes which **slots** hold visible items (0 and 2), sorts just those items, then puts them back into the *same slots*:

```
slot       0      1       2      3
holds      alpha  (Home)  zeta   (Home)
```

The Home items never move. At each divider it calls `flush()`, which sorts what it has so far and starts again. That's why sections stay separate.

[`applyOrder`](../src/manager.js#L554) then makes the real order match, skipping anything already in place.

## Part 5: Drag and drop

The browser fires a series of events:

| Event | What we do |
|---|---|
| `dragstart` | Remember what's being dragged: [`startDrag`](../src/manager.js#L886) |
| `dragover` | Fires constantly. Calling `e.preventDefault()` means "yes, you may drop here" |
| `drop` | Make the change |
| `dragend` | Clean up, even if you missed |

`preventDefault` in `dragover` looks odd but is essential. Browsers refuse drops unless you say otherwise.

In [`reorderable`](../src/manager.js#L396), `zone` works out what you mean from where the pointer is. The middle of a folder means *inside it*; near an edge means *next to it*.

## Part 6: Wiring

[`Wiring`](../src/manager.js#L955) connects everything: buttons, keyboard shortcuts, and these two important lines:

```js
const queueRefresh = () => { clearTimeout(refreshTimer); refreshTimer = setTimeout(refresh, 60); };
for (const event of ["onCreated", "onRemoved", "onChanged", "onMoved"]) browser.bookmarks[event].addListener(queueRefresh);
```

Moving 50 bookmarks fires 50 announcements. Each one cancels the last timer and starts a new one, so the page redraws once, 60 milliseconds after things go quiet. This is called **debouncing**.

## Follow one click all the way

You drag GitHub onto Work:

1. `startDrag` puts GitHub's id in `dragging`.
2. [`acceptSpaceDrop`](../src/manager.js#L906) hears the drop and calls [`dropOnSpace`](../src/manager.js#L659).
3. That calls `changeSpaces` with the rule `(old) => [space]`: whatever it had, now just Work.
4. Zen saves it and announces the change.
5. `queueRefresh` waits 60 ms, then `refresh` reloads everything.
6. `render` draws GitHub with a Work tag.

If you can retell that in your own words, you understand this app.

## Small changes to try

- **Easy:** change `RECENT_LIMIT` at the top.
- **Medium:** add a "Longest name first" entry to [`TIDY`](../src/manager.js#L565). Copy a line and compare `b.title.length - a.title.length`.
- **Harder:** make search ignore folder names. Look at the `text` line in `buildEntries`.

**Next:** [3. popup and background](3-popup-and-background.md)

# 3. popup.js, background.js and voice.js

## popup.js: the little save window

Open `src/popup.js`. The whole file is wrapped like this:

```js
(async () => {
  ...
})();
```

That's a function created and called on the spot. It exists so the code inside can use `await`.

From top to bottom:

**1. Gather everything at once.** The current tab, the library, and saved settings, all through `Promise.all`.

**2. Leave early if this isn't a website.** You can't sensibly bookmark a settings page, so it shows a note and stops with `return`.

**3. Is it already saved?** `existing` is the matching bookmark, found using `urlKey` from common.js. Several later lines ask `existing ? this : that`, which is how one form handles both saving and updating.

**4. Pre-select your space.** The `spaceStates` line starts a new page in the space you're in now. For a saved page, it uses the spaces it already has.

**5. Claim the keyboard.** [`focusTitle`](../src/popup.js#L56) puts the cursor in the name box, so Enter saves right away. It tries a few times because the browser drops focus while the popup slides into view. This was a real bug: the popup looked fine, but Enter did nothing.

**6. Save.** `form.onsubmit` runs when you press Enter or click the button. `e.preventDefault()` stops the browser's old habit of reloading the page when a form is submitted.

[`run`](../src/popup.js#L22) does the work, shows the stamp, then closes after 650 milliseconds. If saving fails, you see why and the popup stays open.

## background.js: always listening

Open `src/background.js`. It has no page. It wakes up when something happens, does a small job, and goes back to sleep.

- **`onCommand`:** you pressed the shortcut, so open the page.
- **`onInstalled`:** first install, so open the welcome page.
- **`onUpdated`, `onCreated`:** a chance to remember a site's icon.

[`rememberIcon`](../src/background.js#L7) starts with a series of quick exits:

```js
if (tab.incognito || !isWeb(tab.url) || ...) return;
```

These are **guard clauses**. They deal with every "no" up front, so the rest can assume all is well. They're also a privacy promise: nothing from private windows, and nothing about sites you haven't bookmarked, since a list of every icon would be a list of everywhere you've been.

`{ [key]: value }` with square brackets means "use what's *in* `key` as the name", not the word "key".

## voice.js: the personality

Open `src/voice.js`. Every line the librarian says is here, away from the logic, so you can rewrite the character without risking a bug.

[`daily`](../src/voice.js#L6) picks one line per day. It counts days since 1970, then takes the remainder after dividing by the number of lines. Picking at random instead would change the joke every time the page redraws.

**This is the best file to edit first.** Change some words, rebuild, and see your own sentence in the app.

**Next:** [4. zen/api.js](4-zen-api.md)

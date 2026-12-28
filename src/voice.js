"use strict";
/* Everything the librarian says. Facts and button labels stay plain; the character lives here. */

const today = () => Math.floor(Date.now() / 86400000);
/** One line per day, so it feels alive without flickering between redraws. */
const daily = (lines) => lines[today() % lines.length];

const VOICE = {
  greeting(count) {
    const h = new Date().getHours();
    const hello = h < 5 ? "Up late?" : h < 12 ? "Good morning." : h < 18 ? "Good afternoon." : "Good evening.";
    return `${hello} ${count} on the shelf.`;
  },
  recent: () => "Fresh off the cart.",
  dupes: () => daily(["Even good libraries overbuy.", "You must have really liked these.", "One to read, one to lend?"]),
  noDupes: ["Not a single duplicate", "The librarian is quietly impressed."],
  noMatch: ["Nothing by that name", "Try fewer words, or part of the site’s address."],
  emptyFolder: ["An empty shelf", "Drag bookmarks here, or pick this folder when you save a page. The cat will move."],
  emptySpace: ["Nothing shelved here yet", "Drag bookmarks or whole folders onto a space in the sidebar."],
  emptyLibrary: ["A brand new library", "Click the Endpaper button in the toolbar to shelve the page you’re on."],
  removed: (what) => `Took ${what} off the shelf`,
  tidied: (how) => `Reshelved: ${how}`,
  alreadyTidy: () => daily(["Already in order. Immaculate.", "Already in order. As you were."]),
};

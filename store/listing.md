# Listing for addons.mozilla.org

**Name:** Endpaper: a cozy bookmark manager

**Categories:** Bookmarks; Appearance

**Summary** (250 characters at most)

Your bookmarks as a small, well-kept library. Search, sort, drag things into order, clear out duplicates, and shelve pages in two keystrokes. Works with the bookmarks you already have, and nothing leaves your browser.

**Description**

Your browser's bookmark window was built for filing. Endpaper is built for a pleasant afternoon among the shelves.

Open it and the bookmarks you already have are there, as books on a shelf or as a tidy list. There's nothing to import and no account. Changes you make here are made to your real bookmarks, so they sync the way they always have.

What you can do:
• Search names, addresses and folders as you type
• Drag bookmarks and folders into the order you want, with dividers between them
• Tidy a folder by name, site or date, one section at a time
• Find duplicates and keep the oldest of each
• Select many at once to move, open or delete
• Save the page you're on, and pick its folder, without leaving it
• Undo moves, edits and deletions while the page is open

There's also a cat. It sleeps on the empty shelves.

Privacy: Endpaper makes no network requests and collects nothing. Site icons are remembered only for sites you've bookmarked, and only on your computer.

**Why each permission is needed** (for the reviewer notes)

- `bookmarks`: show and organize the user's bookmarks.
- `tabs`: read the current page's title and address when saving it, open bookmarks, and read site icons already loaded in open tabs.
- `storage`: remember those icons and the last folder used, locally.

**Notes for the reviewer**

No build step, minification or third-party code. The `browser.zenSpaces` calls reported as unsupported are optional: that API exists only in a separate edition for Zen Browser. Here it is undefined, every use is guarded, and the related UI is hidden.

**Data collection:** none

**Screenshots, in order:** `store-1-bookcase`, `store-2-arrange`, `store-3-list`, `store-4-save`, `store-5-duplicates`, `store-6-night`, `store-7-cat`

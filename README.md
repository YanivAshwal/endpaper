# Endpaper

A cozy bookmark manager for Firefox and Zen. Your bookmarks, as a small, well-kept library.

![Bookmarks grouped by space, shown as books on shelves](store/screenshots/zen-6-spaces.png)

It works directly on your browser's own bookmarks. No account, no import, no network requests.

## Two editions

| | Firefox or Zen (store edition) | Zen edition |
|---|---|---|
| Search, order, dividers, duplicates, quick save | Yes | Yes |
| See and organize by Zen space | No | Yes |
| Dividers that belong to one space | No | Yes |
| Install | One click | Two settings, below |

Install one or the other, not both.

**[Get the store edition from Mozilla](https://addons.mozilla.org/firefox/addon/endpaper-cozy-bookmark-manager/)**, or follow the steps below for the Zen edition.

### Installing the Zen edition

1. Download the `.xpi` file from the [latest release](https://github.com/YanivAshwal/endpaper/releases/latest). In Zen, right-click it and choose **Save Link As**.
2. In `about:config`, set `xpinstall.signatures.required` to `false` and `extensions.experiments.enabled` to `true`.
3. In `about:addons`, click the gear, choose **Install Add-on From File**, and pick the downloaded file.

After that, new versions install by themselves.

**What those settings mean.** The first lets Zen install extensions Mozilla hasn't signed. The second lets extensions run code inside the browser itself. Endpaper needs both because Zen offers extensions no official way to see spaces. They apply to every extension, so while they're on, only install ones you trust.

The spaces features depend on Zen's internals, so a Zen update may break them. The rest of Endpaper is designed to keep working if that happens.

## Working on it

```
python3 build.py     # packs src/ into both editions, in dist/
```

New to the code? Start with [guide/0-start-here.md](guide/0-start-here.md).

## License

[MIT](LICENSE). Use it, change it and share it, as long as you keep the copyright notice.

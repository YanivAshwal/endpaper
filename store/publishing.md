# Publishing

## Store edition

1. Make a developer account at https://addons.mozilla.org/developers/
2. Choose **Submit a New Add-on**, then **On this site**.
3. Upload `dist/endpaper-1.0.0.zip`. The checker shows 8 warnings and no errors. The reviewer note explains them.
4. When asked whether you use minified or generated code, answer no.
5. Copy the text from `listing.md`, add the screenshots, and choose a license.

The ID `endpaper@bookmarks.addon` is permanent once submitted, so change it in `src/manifest.json` first if you want another.

## New versions

1. Raise `version` in `src/manifest.json` and run `python3 build.py`.
2. Store: upload `dist/endpaper-<version>.zip` at addons.mozilla.org.
3. Zen: create a GitHub release tagged `v<version>` with `dist/endpaper-zen-<version>.xpi` attached.
4. Only then push the code, including `updates.json`. That file tells everyone's Zen that an update is ready, so the download has to exist first.

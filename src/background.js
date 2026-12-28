"use strict";
browser.commands.onCommand.addListener((name) => {
  if (name === "open-manager") openManager();
});

/* Remember site icons, on this computer only, and only for sites you have bookmarked. */
async function rememberIcon(tab) {
  if (tab.incognito || !isWeb(tab.url) || !tab.favIconUrl?.startsWith("data:image/")) return;
  if (tab.favIconUrl.length > 60000) return;
  const host = hostOf(tab.url);
  const matches = await browser.bookmarks.search({ query: host });
  if (!matches.some((b) => b.url && hostOf(b.url) === host)) return;
  const key = `fav:${host}`;
  const saved = await browser.storage.local.get(key);
  if (saved[key] !== tab.favIconUrl) await browser.storage.local.set({ [key]: tab.favIconUrl });
}

browser.tabs.onUpdated.addListener((id, change, tab) => {
  if (change.favIconUrl || change.status === "complete") rememberIcon(tab);
});

browser.bookmarks.onCreated.addListener(async (id, node) => {
  if (!node.url) return;
  const host = hostOf(node.url);
  const tab = (await browser.tabs.query({})).find((t) => t.favIconUrl && hostOf(t.url) === host);
  if (tab) rememberIcon(tab);
});

browser.runtime.onInstalled.addListener(async ({ reason }) => {
  if (reason === "install") openManager();
  for (const tab of await browser.tabs.query({})) await rememberIcon(tab);
});

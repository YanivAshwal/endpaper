"use strict";
/* Runs inside Zen itself. Kept to four things: list spaces, read bookmark links, write bookmark links,
   and hide dividers that belong to another space (Zen hides bookmarks that way, but always shows dividers).
   The tables and the notification are the ones Zen's own "edit bookmark" panel uses. */
/* global ExtensionAPI, ExtensionCommon, Services, ChromeUtils */

const HIDDEN = "endpaper-other-space";
const READY = "browser-delayed-startup-finished";

/** Keeps one browser window's dividers in step with its current space. */
class DividerHider {
  constructor(win) {
    this.win = win;
    this.onPopup = (e) => this.mark(e.target);
    // Runs after Zen's own listener has filled the menu.
    win.addEventListener("popupshowing", this.onPopup);
    // Zen rebuilds the bookmarks bar whenever the space or a bookmark's spaces change.
    this.observer = new win.MutationObserver(() => this.mark(this.bar));
    this.bar = win.document.getElementById("PersonalToolbar");
    if (this.bar) {
      this.observer.observe(this.bar, { childList: true, subtree: true });
      this.mark(this.bar);
    }
  }

  mark(root) {
    for (const line of root.querySelectorAll?.("toolbarseparator, menuseparator") || []) {
      const guid = line._placesNode?.bookmarkGuid;
      if (!guid) continue;
      const hide = !!this.win.gZenWorkspaces?.isBookmarkInAnotherWorkspace?.({ bookmarkGuid: guid });
      if (hide === line.hasAttribute(HIDDEN)) continue;
      line.toggleAttribute(HIDDEN, hide);
      line.hidden = hide;
    }
  }

  stop() {
    this.observer.disconnect();
    this.win.removeEventListener("popupshowing", this.onPopup);
    for (const line of this.win.document.querySelectorAll(`[${HIDDEN}]`)) {
      line.removeAttribute(HIDDEN);
      line.hidden = false;
    }
  }
}

this.zenSpaces = class extends ExtensionAPI {
  onStartup() {
    this.hiders = new Map();
    this.watch = (win) => {
      if (!win.gZenWorkspaces || this.hiders.has(win)) return;
      this.hiders.set(win, new DividerHider(win));
      win.addEventListener("unload", () => this.hiders.delete(win), { once: true });
    };
    this.onReady = (win) => this.watch(win);
    Services.obs.addObserver(this.onReady, READY);
    for (const win of Services.wm.getEnumerator("navigator:browser")) {
      if (win.gBrowserInit?.delayedStartupFinished) this.watch(win);
    }
  }

  onShutdown() {
    if (!this.hiders) return;
    Services.obs.removeObserver(this.onReady, READY);
    for (const hider of this.hiders.values()) hider.stop();
    this.hiders.clear();
  }

  getAPI(context) {
    const { PlacesUtils } = ChromeUtils.importESModule("resource://gre/modules/PlacesUtils.sys.mjs");
    const TOPIC = "workspace-bookmarks-updated";
    const iconCache = new Map();

    const zenWindow = () => {
      const top = Services.wm.getMostRecentWindow("navigator:browser");
      return [top, ...Services.wm.getEnumerator("navigator:browser")].find((w) => w?.gZenWorkspaces?.currentWindowIsSyncing);
    };

    const loadIcon = async (win, icon) => {
      if (!icon?.startsWith("chrome://")) return icon || "";
      if (!iconCache.has(icon)) {
        const svg = await (await win.fetch(icon)).text();
        const plain = svg.replaceAll("context-fill-opacity", "1").replaceAll("context-stroke-opacity", "1").replace(/context-(fill|stroke)/g, "black");
        iconCache.set(icon, `data:image/svg+xml,${encodeURIComponent(plain)}`);
      }
      return iconCache.get(icon);
    };

    const colorOf = (theme) => {
      const dots = theme?.gradientColors || [];
      const c = (dots.find((d) => d.isPrimary) || dots[0])?.c;
      return Array.isArray(c) ? `rgb(${c.slice(0, 3).map((n) => Math.round(Number(n) || 0)).join(" ")})` : null;
    };

    return {
      zenSpaces: {
        async getState() {
          const win = zenWindow();
          if (!win) return null;
          const spaces = [];
          for (const s of win.gZenWorkspaces.getWorkspaces()) {
            let icon = "";
            try { icon = await loadIcon(win, s.icon); } catch (e) { console.error(e); }
            spaces.push({ id: s.uuid, name: s.name || "Space", icon, color: colorOf(s.theme) });
          }
          const db = await PlacesUtils.promiseDBConnection();
          const links = {};
          for (const row of await db.execute("SELECT bookmark_guid, workspace_uuid FROM zen_bookmarks_workspaces")) {
            (links[row.getResultByIndex(0)] ||= []).push(row.getResultByIndex(1));
          }
          return { active: win.gZenWorkspaces.activeWorkspace, spaces, links };
        },

        async setSpaces(changes) {
          const known = new Set(zenWindow()?.gZenWorkspaces.getWorkspaces().map((s) => s.uuid));
          await PlacesUtils.withConnectionWrapper("Endpaper: set bookmark spaces", (db) => db.executeTransaction(async () => {
            const now = Date.now();
            const record = (guid, space, type) => db.executeCached(
              `INSERT OR REPLACE INTO zen_bookmarks_workspaces_changes (bookmark_guid, workspace_uuid, change_type, timestamp)
               VALUES (:guid, :space, :type, :time)`, { guid, space, type, time: Math.floor(now / 1000) });
            for (const { id: guid, spaces } of changes) {
              const exists = await db.executeCached("SELECT 1 FROM moz_bookmarks WHERE guid = :guid", { guid });
              if (!exists.length) continue;
              const rows = await db.executeCached("SELECT workspace_uuid FROM zen_bookmarks_workspaces WHERE bookmark_guid = :guid", { guid });
              const old = rows.map((r) => r.getResultByIndex(0));
              const next = [...new Set(spaces)].filter((s) => known.has(s));
              for (const space of old.filter((s) => !next.includes(s))) {
                await db.executeCached("DELETE FROM zen_bookmarks_workspaces WHERE bookmark_guid = :guid AND workspace_uuid = :space", { guid, space });
                await record(guid, space, "removed");
              }
              for (const space of next.filter((s) => !old.includes(s))) {
                await db.executeCached(
                  `INSERT INTO zen_bookmarks_workspaces (bookmark_guid, workspace_uuid, created_at, updated_at)
                   VALUES (:guid, :space, :now, :now)`, { guid, space, now });
                await record(guid, space, "added");
              }
            }
            await db.executeCached("INSERT OR REPLACE INTO moz_meta (key, value) VALUES ('zen_bookmarks_workspaces_last_change', :now)", { now });
          }));
          Services.obs.notifyObservers(null, TOPIC, JSON.stringify({}));
        },

        onChanged: new ExtensionCommon.EventManager({
          context,
          name: "zenSpaces.onChanged",
          register: (fire) => {
            const observer = () => fire.async();
            Services.obs.addObserver(observer, TOPIC);
            return () => Services.obs.removeObserver(observer, TOPIC);
          },
        }).api(),
      },
    };
  }
};

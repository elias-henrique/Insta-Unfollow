import { StorageKey } from "../core/config.js";
import { createStore } from "../core/storage.js";
import { DEFAULT_SETTINGS } from "../manager/settings.js";

/**
 * Everything the extension keeps, one chrome.storage slot each.
 *
 * Shapes:
 *  - lists:     { followers: InstagramList|null, following: InstagramList|null }
 *               InstagramList = { ownerId, users: [InstagramUser], nextMaxId, complete, fetchedAt }
 *  - selection: { unfollow: [id, …], followBack: [id, …] }   profiles the user unchecked in each list
 *  - requested: { [id]: timestamp }                          follow requests sent to private profiles
 *  - settings:  PaceSettings
 *  - operation: Operation|null                               the current (or last) operation
 *  - history:   [HistoryEntry]                               newest first
 *  - actionLog: [timestamp, …]                               follows and unfollows of the last 24 h
 *  - guard:     { lastBlockAt, reason }                      last restriction shown by Instagram
 */
export const stores = Object.freeze({
  lists: createStore(StorageKey.LISTS, { followers: null, following: null }),
  selection: createStore(StorageKey.SELECTION, { unfollow: [], followBack: [] }),
  requested: createStore(StorageKey.REQUESTED, {}),
  settings: createStore(StorageKey.SETTINGS, DEFAULT_SETTINGS),
  operation: createStore(StorageKey.OPERATION, null),
  history: createStore(StorageKey.HISTORY, []),
  actionLog: createStore(StorageKey.ACTION_LOG, []),
  guard: createStore(StorageKey.GUARD, { lastBlockAt: null, reason: null }),
});

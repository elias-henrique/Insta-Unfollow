/** Values shared by the service worker, the popup and the content scripts. */

export const INSTAGRAM_ORIGIN = "https://www.instagram.com/";
export const HOME_URL = INSTAGRAM_ORIGIN;

/** Public profile page of a username. */
export const profileUrl = (username) => `${INSTAGRAM_ORIGIN}${encodeURIComponent(username)}/`;

/** chrome.storage.local keys (LOGS lives in the tab's sessionStorage). */
export const StorageKey = Object.freeze({
  LISTS: "igfmLists",
  SELECTION: "igfmSelection",
  REQUESTED: "igfmRequested",
  SETTINGS: "igfmSettings",
  OPERATION: "igfmOperation",
  HISTORY: "igfmHistory",
  ACTION_LOG: "igfmActionLog",
  GUARD: "igfmGuard",
  /** Set by the popup before it opens a new Instagram tab: the panel opens when the page loads. */
  OPEN_ON_LOAD: "igfmOpenOnLoad",
  /** Where the user dragged the floating launcher. */
  LAUNCHER_POSITION: "igfmLauncherPosition",
  LOGS: "igfm-logs",
});

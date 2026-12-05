/** Message types exchanged between the content script, the popup and the service worker. */
export const MessageType = Object.freeze({
  /** Content → worker: resolve after `ms` (worker timers are not throttled in background tabs). */
  SLEEP: "IGFM_SLEEP",
  /** Content → worker: which tab am I? An operation runs (and resumes) only in its own tab. */
  GET_TAB_ID: "IGFM_TABID",
  /** Content → worker: is the tab with this id still open? */
  IS_TAB_ALIVE: "IGFM_TAB_ALIVE",
  /** Content → worker → other tab: forwards a command to the tab that runs the operation. */
  RELAY_COMMAND: "IGFM_RELAY",
  /** Popup/worker → content: pause, resume, cancel or edit the operation. */
  OPERATION_COMMAND: "IGFM_COMMAND",
  /** Popup → content: open the panel. */
  OPEN_PANEL: "IGFM_OPEN",
  /** Popup → content: show or hide the panel. */
  TOGGLE_PANEL: "IGFM_TOGGLE",
});

/** Commands accepted by OPERATION_COMMAND. */
export const OperationCommand = Object.freeze({
  PAUSE: "pause",
  RESUME: "resume",
  CANCEL: "cancel",
  /** payload: { id } — takes a pending profile out of the operation. */
  REMOVE_TARGET: "remove-target",
});

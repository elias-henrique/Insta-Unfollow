import { stores } from "../content/app/stores.js";
import { Limits } from "../content/core/config.js";
import { formatNumber } from "../content/core/utils.js";
import { recentActions } from "../content/manager/rate-limiter.js";
import { normalizeSettings } from "../content/manager/settings.js";
import { activityText, STATUS_VARIANT } from "../content/ui/format.js";
import { TEXT } from "../content/ui/texts.js";
import { HOME_URL, INSTAGRAM_ORIGIN, StorageKey } from "../shared/constants.js";
import { MessageType, OperationCommand } from "../shared/messages.js";
import {
  appendLog,
  cancelOperation,
  isOperationActive,
  LogLevel,
  operationStats,
  OperationStatus,
  pauseOperation,
  stamp,
  toHistoryEntry,
  upsertHistory,
} from "../shared/operation.js";

/** "Cancelar" needs a second click within this time. */
const CONFIRM_WINDOW_MS = 4000;
const INSTAGRAM_TABS = `${INSTAGRAM_ORIGIN}*`;

const $ = (selector) => document.querySelector(selector);

let operation = null;
let settings = normalizeSettings();
let actionLog = [];
let cancelArmedUntil = 0;

// ───────────────────────────── rendering ─────────────────────────────

function render() {
  const stats = operationStats(operation);
  const active = isOperationActive(operation);
  const running = operation?.status === OperationStatus.RUNNING;
  const paused = operation?.status === OperationStatus.PAUSED;

  $("[data-name]").textContent = operation ? operation.name : TEXT.noOperation;
  const status = $("[data-status]");
  status.hidden = !operation;
  if (operation) {
    status.textContent = TEXT.status[operation.status];
    status.className = `badge badge--${STATUS_VARIANT[operation.status]}`;
  }

  $("[data-progress]").hidden = !operation;
  $("[data-progress-bar]").style.width = `${stats.percent}%`;
  $("[data-counts]").hidden = !operation;
  for (const name of ["done", "pending", "failed"]) $(`[data-count="${name}"]`).textContent = formatNumber(stats[name]);

  const activity = $("[data-activity]");
  activity.textContent = operation ? activityText(operation) : TEXT.noOperationHint;
  activity.classList.toggle("activity--warning", paused);

  $('[data-action="pause"]').hidden = !running;
  $('[data-action="resume"]').hidden = !paused;
  const cancel = $('[data-action="cancel"]');
  cancel.hidden = !active;
  cancel.textContent = Date.now() < cancelArmedUntil ? "Confirmar cancelamento" : "■ Cancelar";

  $("[data-quota]").textContent =
    `${formatNumber(recentActions(actionLog).length)} de ${settings.dailyLimit} ações nas últimas 24 h`;
}

async function load() {
  const [storedOperation, storedSettings, storedLog] = await Promise.all([
    stores.operation.load(),
    stores.settings.load(),
    stores.actionLog.load(),
  ]);
  operation = storedOperation;
  settings = normalizeSettings(storedSettings);
  actionLog = storedLog;
  render();
}

// ───────────────────────────── tabs ─────────────────────────────

/** An Instagram tab, preferring the active one in this window. */
async function findInstagramTab() {
  const tabs = await chrome.tabs.query({ url: INSTAGRAM_TABS });
  return tabs.find((tab) => tab.active && tab.highlighted) ?? tabs[0] ?? null;
}

async function message(tabId, payload) {
  try {
    return (await chrome.tabs.sendMessage(tabId, payload)) ?? null;
  } catch {
    return null; // tab closed, or no content script in it
  }
}

/** Loads the content script into a tab that does not have it yet (e.g. Brave with site access "on click"). */
async function injectPanel(tabId) {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      func: () => {
        globalThis.__igfmOpenOnLoad = true;
      },
    });
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content/loader.js"] });
  } catch (error) {
    console.error("[IGFM] Could not inject the content script:", error);
  }
}

async function focusTab(tab) {
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
}

async function openPanel() {
  const [current] = await chrome.tabs.query({ active: true, currentWindow: true });
  const tab = current?.url?.startsWith(INSTAGRAM_ORIGIN) ? current : await findInstagramTab();
  if (!tab) {
    await chrome.storage.local.set({ [StorageKey.OPEN_ON_LOAD]: Date.now() });
    await chrome.tabs.create({ url: HOME_URL });
  } else {
    await focusTab(tab);
    if (!(await message(tab.id, { type: MessageType.OPEN_PANEL }))?.handled) await injectPanel(tab.id);
  }
  window.close();
}

// ───────────────────────────── operation commands ─────────────────────────────

/** Sends the command to the tab that runs (or last ran) the operation. */
async function commandOperationTab(command) {
  const current = await stores.operation.load();
  if (!isOperationActive(current) || current.tabId === null || current.tabId === undefined) return false;
  return (await message(current.tabId, { type: MessageType.OPERATION_COMMAND, command }))?.handled === true;
}

async function pause() {
  if (await commandOperationTab(OperationCommand.PAUSE)) return;
  // No tab answered: the operation's tab is gone, so pause the stored operation directly.
  const current = await stores.operation.load();
  if (current?.status !== OperationStatus.RUNNING) return;
  const paused = pauseOperation(current, TEXT.pausedByUser);
  appendLog(paused, LogLevel.WARN, TEXT.pausedByUser);
  await stores.operation.save(stamp(paused));
}

async function cancel() {
  if (Date.now() >= cancelArmedUntil) {
    cancelArmedUntil = Date.now() + CONFIRM_WINDOW_MS;
    render();
    setTimeout(render, CONFIRM_WINDOW_MS + 50);
    return;
  }
  cancelArmedUntil = 0;
  if (await commandOperationTab(OperationCommand.CANCEL)) return;
  const current = await stores.operation.load();
  if (!isOperationActive(current)) return;
  const cancelled = cancelOperation(current);
  appendLog(cancelled, LogLevel.WARN, TEXT.logCancelled);
  const history = await stores.history.load();
  await stores.operation.save(stamp(cancelled));
  await stores.history.save(upsertHistory(history, toHistoryEntry(cancelled), Limits.HISTORY_ENTRIES));
}

/** Continues in the operation's tab, or in an Instagram tab (the operation resumes when that page loads). */
async function resume() {
  const current = await stores.operation.load();
  if (!isOperationActive(current)) return;
  const tabs = [current.tabId, (await findInstagramTab())?.id].filter((id) => id !== null && id !== undefined);
  for (const tabId of new Set(tabs)) {
    const response = await message(tabId, { type: MessageType.OPERATION_COMMAND, command: OperationCommand.RESUME });
    if (response?.handled) {
      await focusTab(await chrome.tabs.get(tabId));
      window.close();
      return;
    }
  }

  const existing = await findInstagramTab();
  const tab = existing ?? (await chrome.tabs.create({ url: "about:blank", active: true }));
  Object.assign(current, { status: OperationStatus.RUNNING, tabId: tab.id, pausedReason: null });
  await stores.operation.save(stamp(current));
  if (existing) await chrome.tabs.reload(tab.id);
  else await chrome.tabs.update(tab.id, { url: HOME_URL });
  await focusTab(tab);
  window.close();
}

// ───────────────────────────── wiring ─────────────────────────────

const ACTIONS = { "open-panel": openPanel, pause, resume, cancel };

document.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action]");
  if (button && !button.disabled) ACTIONS[button.dataset.action]?.();
});

stores.operation.subscribe((value) => {
  operation = value;
  render();
});
stores.settings.subscribe((value) => {
  settings = normalizeSettings(value);
  render();
});
stores.actionLog.subscribe((value) => {
  actionLog = value;
  render();
});

setInterval(render, 1000); // countdowns
load();

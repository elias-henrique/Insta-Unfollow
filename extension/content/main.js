import { MessageType } from "../shared/messages.js";
import { AppState } from "./app/state.js";
import { StorageKey } from "./core/config.js";
import { getLogReport, log } from "./core/logger.js";
import { ListLoader } from "./manager/list-loader.js";
import { ListKind } from "./manager/relations.js";
import { Runner } from "./manager/runner.js";
import { Panel } from "./ui/panel.js";
import { TEXT } from "./ui/texts.js";
import { CandidatesView } from "./ui/views/candidates.js";
import { DashboardView } from "./ui/views/dashboard.js";
import { ListsView } from "./ui/views/lists.js";
import { RunView } from "./ui/views/run.js";
import { SettingsView } from "./ui/views/settings.js";

/** The popup asks for the panel when it opens a new Instagram tab; the request expires after this. */
const OPEN_ON_LOAD_MAX_AGE_MS = 60_000;

/** Builds the app, wires the panel and resumes an operation interrupted by a page reload. */
export async function start() {
  const state = await AppState.load();
  const panel = await Panel.mount();
  const loader = new ListLoader(state);
  const runner = new Runner(state, panel, loader);
  const context = { state, runner, loader, panel };

  const view = (name) => panel.section(name);
  panel.registerView("dashboard", new DashboardView(view("dashboard"), context));
  panel.registerView("unfollow", new CandidatesView(view("unfollow"), context, ListKind.UNFOLLOW));
  panel.registerView("followBack", new CandidatesView(view("followBack"), context, ListKind.FOLLOW_BACK));
  panel.registerView("lists", new ListsView(view("lists"), context));
  panel.registerView("run", new RunView(view("run"), context));
  panel.registerView("settings", new SettingsView(view("settings"), context));
  panel.on({ "copy-log": () => copyLog(panel) });

  const updateIndicators = () => {
    const ready = state.readiness().ready;
    const { counts } = state.relations();
    panel.setIndicators({
      unfollow: ready ? counts.notFollowingBack : 0,
      followBack: ready ? counts.notFollowedBack : 0,
      operationStatus: state.operation?.status ?? null,
    });
  };
  state.on("change", (parts) => {
    panel.render(parts);
    updateIndicators();
  });

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    switch (message?.type) {
      case MessageType.TOGGLE_PANEL:
        panel.toggle();
        sendResponse({ handled: true });
        return false;
      case MessageType.OPEN_PANEL:
        panel.open();
        sendResponse({ handled: true });
        return false;
      case MessageType.OPERATION_COMMAND:
        runner.handleCommand(message.command, message.payload).then(
          () => sendResponse({ handled: true }),
          (error) => {
            log("comando falhou:", message.command, error.message);
            sendResponse({ handled: false });
          },
        );
        return true; // async response
      default:
        return false;
    }
  });

  panel.showView("dashboard");
  updateIndicators();
  if (globalThis.__igfmOpenOnLoad || (await consumeOpenOnLoad())) panel.open();
  log("carregado em", location.href);
  await runner.init();
}

/** True (once) when the popup asked for the panel right before opening this tab. */
async function consumeOpenOnLoad() {
  try {
    const requestedAt = (await chrome.storage.local.get(StorageKey.OPEN_ON_LOAD))[StorageKey.OPEN_ON_LOAD];
    if (!requestedAt) return false;
    await chrome.storage.local.remove(StorageKey.OPEN_ON_LOAD);
    return Date.now() - requestedAt < OPEN_ON_LOAD_MAX_AGE_MS;
  } catch {
    return false;
  }
}

async function copyLog(panel) {
  try {
    await navigator.clipboard.writeText(getLogReport());
    panel.setStatus(TEXT.logCopied);
  } catch {
    panel.setStatus(TEXT.logCopyFailed);
  }
}

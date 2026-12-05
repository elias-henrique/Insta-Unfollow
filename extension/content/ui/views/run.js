import { isOperationActive, operationStats, OperationStatus, Phase, TargetStatus } from "../../../shared/operation.js";
import { Part } from "../../app/state.js";
import { Limits } from "../../core/config.js";
import { formatNumber, formatRelative, formatTime } from "../../core/utils.js";
import { activityText, STATUS_VARIANT, TARGET_ICON, targetDetail } from "../format.js";
import { personBody, profileLink } from "../person.js";
import { BatchedList, emptyItem, h, profilePhoto } from "../render.js";
import { TEXT } from "../texts.js";

const TARGET_FILTERS = Object.freeze({
  all: () => true,
  done: (target) => target.status === TargetStatus.DONE,
  pending: (target) => target.status === TargetStatus.PENDING,
  failed: (target) => target.status === TargetStatus.FAILED,
  skipped: (target) => ![TargetStatus.DONE, TargetStatus.PENDING, TargetStatus.FAILED].includes(target.status),
});

const LOG_ICON = Object.freeze({ info: "ℹ", ok: "✓", skip: "↷", warn: "⚠", error: "✕" });

/** Execução: follow the current operation live, with its profiles and its log; past operations below. */
export class RunView {
  parts = new Set([Part.OPERATION, Part.HISTORY]);
  #state;
  #runner;
  #panel;
  #el;
  #targets;
  #filter = "all";

  /** @param {HTMLElement} section */
  constructor(section, { state, runner, panel }) {
    this.#state = state;
    this.#runner = runner;
    this.#panel = panel;
    const $ = (selector) => section.querySelector(selector);
    this.#el = {
      empty: $("[data-run-empty]"),
      monitor: $("[data-run-monitor]"),
      name: $("[data-run-name]"),
      status: $("[data-run-status]"),
      progress: $("[data-run-progress]"),
      percent: $("[data-run-percent]"),
      count: (name) => $(`[data-run-count="${name}"]`),
      activity: $("[data-run-activity]"),
      button: (action) => $(`[data-action="${action}"]`),
      filters: [...section.querySelectorAll("[data-run-filter]")],
      log: $("[data-run-log]"),
      logCount: $("[data-run-log-count]"),
      history: $("[data-run-history]"),
      historyClear: $('[data-action="history-clear"]'),
    };
    this.#targets = new BatchedList($("[data-run-list]"), $('[data-action="run-more"]'), (target) => this.#targetRow(target));

    section.addEventListener("click", (event) => {
      const remove = event.target.closest("[data-remove]");
      if (remove) {
        this.#runner.removeTarget(remove.dataset.remove);
        return;
      }
      const filter = event.target.closest("[data-run-filter]");
      if (filter) {
        this.#filter = filter.dataset.runFilter;
        this.#targets.reset();
        this.#renderTargets();
        return;
      }
      switch (event.target.closest("[data-action]")?.dataset.action) {
        case "pause-op":
          this.#runner.pause();
          break;
        case "resume-op":
          this.#runner.resume();
          break;
        case "cancel-op":
          this.#runner.cancel();
          break;
        case "retry-failed":
          this.#runner.retryFailed();
          break;
        case "dismiss-op":
          this.#runner.dismiss();
          break;
        case "history-clear":
          this.#clearHistory();
          break;
        default:
          break;
      }
    });
  }

  render(parts) {
    const operation = this.#state.operation;
    this.#el.empty.hidden = Boolean(operation);
    this.#el.monitor.hidden = !operation;
    if (operation && (!parts || parts.has(Part.OPERATION))) {
      this.#renderSummary(operation);
      this.#renderTargets();
      this.#renderLog(operation);
    }
    if (!parts || parts.has(Part.HISTORY)) this.#renderHistory();
  }

  tick() {
    const operation = this.#state.operation;
    if (operation?.status === OperationStatus.RUNNING) this.#el.activity.textContent = this.#activity(operation);
  }

  #activity(operation) {
    const text = activityText(operation);
    const elsewhere = operation.status === OperationStatus.RUNNING && operation.tabId !== this.#runner.tabId;
    return elsewhere ? `${text} ${TEXT.runningElsewhere}` : text;
  }

  #renderSummary(operation) {
    const stats = operationStats(operation);
    const active = isOperationActive(operation);
    const running = operation.status === OperationStatus.RUNNING;
    const paused = operation.status === OperationStatus.PAUSED;

    this.#el.name.textContent = operation.name;
    this.#el.status.textContent = TEXT.status[operation.status];
    this.#el.status.className = `badge badge--${STATUS_VARIANT[operation.status]}`;
    this.#el.progress.style.width = `${stats.percent}%`;
    this.#el.percent.textContent = `${stats.percent}%`;
    for (const name of ["total", "done", "pending", "failed", "skipped"]) {
      this.#el.count(name).textContent = formatNumber(stats[name]);
    }
    this.#el.activity.textContent = this.#activity(operation);
    this.#el.activity.classList.toggle("activity--warning", paused);

    this.#el.button("pause-op").hidden = !running;
    this.#el.button("resume-op").hidden = !paused;
    this.#el.button("cancel-op").hidden = !active;
    this.#el.button("retry-failed").hidden = active || !stats.failed;
    this.#el.button("dismiss-op").hidden = active;
  }

  #renderTargets() {
    const operation = this.#state.operation;
    if (!operation) return;
    for (const button of this.#el.filters) {
      button.setAttribute("aria-pressed", String(button.dataset.runFilter === this.#filter));
    }
    const filter = TARGET_FILTERS[this.#filter] ?? TARGET_FILTERS.all;
    this.#targets.render(operation.targets.filter(filter), TEXT.emptyFilter);
  }

  #targetRow(target) {
    const operation = this.#state.operation;
    const busy = operation.phase === Phase.VERIFYING || operation.phase === Phase.ACTING;
    const current = busy && operation.current === target.username;
    const removable = isOperationActive(operation) && target.status === TargetStatus.PENDING && !current;
    let className = `person person--${target.status}`;
    if (current) className += " person--current";

    return h(
      "li",
      { className, title: target.note ?? "" },
      h("span", {
        className: "person__state",
        text: current ? "➤" : TARGET_ICON[target.status],
        attrs: { "aria-label": TEXT.targetStatus[target.status] },
      }),
      profilePhoto(target),
      personBody(target, targetDetail(target)),
      profileLink(target.username),
      removable &&
        h("button", {
          className: "icon-button",
          text: "✕",
          title: TEXT.removeFromOperation,
          attrs: { type: "button", "aria-label": `${TEXT.removeFromOperation}: @${target.username}` },
          dataset: { remove: target.id },
        }),
    );
  }

  #renderLog(operation) {
    const entries = (operation.log ?? []).slice(-Limits.LOG_VISIBLE).reverse();
    this.#el.logCount.textContent = formatNumber((operation.log ?? []).length);
    this.#el.log.replaceChildren(
      ...(entries.length
        ? entries.map((entry) =>
            h(
              "li",
              { className: `log__item log__item--${entry.level}` },
              h("span", { className: "log__icon", text: LOG_ICON[entry.level] ?? "•", attrs: { "aria-hidden": "true" } }),
              h("time", { className: "log__time", text: formatTime(entry.at) }),
              h("span", { className: "log__text", text: entry.text }),
            ),
          )
        : [emptyItem(TEXT.emptyLog)]),
    );
  }

  #renderHistory() {
    const history = this.#state.history;
    this.#el.historyClear.hidden = !history.length;
    this.#el.history.replaceChildren(
      ...(history.length
        ? history.map((entry) =>
            h(
              "li",
              { className: "mini-list__item" },
              h(
                "span",
                { className: "mini-list__main" },
                h("span", { className: "mini-list__name", text: entry.name }),
                h("span", { className: "mini-list__meta", text: TEXT.historyStats(entry.kind, entry.stats) }),
              ),
              h("span", { className: "mini-list__meta", text: `${TEXT.status[entry.status]} · ${formatRelative(entry.finishedAt)}` }),
            ),
          )
        : [emptyItem(TEXT.historyEmpty)]),
    );
  }

  async #clearHistory() {
    if (await this.#panel.confirm(TEXT.confirmClearHistory)) await this.#state.clearHistory();
  }
}

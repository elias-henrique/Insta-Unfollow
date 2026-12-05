import { isOperationActive, OperationKind, operationStats, OperationStatus } from "../../../shared/operation.js";
import { Part } from "../../app/state.js";
import { formatNumber, formatRelative } from "../../core/utils.js";
import { ListKind } from "../../manager/relations.js";
import { activityText, STATUS_VARIANT } from "../format.js";
import { badge, h } from "../render.js";
import { TEXT } from "../texts.js";

/** Início: current operation, the numbers of the account and the four operations. */
export class DashboardView {
  parts = new Set(Object.values(Part));
  #state;
  #runner;
  #loader;
  #el;

  /** @param {HTMLElement} section */
  constructor(section, { state, runner, loader }) {
    this.#state = state;
    this.#runner = runner;
    this.#loader = loader;
    const $ = (selector) => section.querySelector(selector);
    this.#el = {
      operation: $("[data-dash-operation]"),
      stat: (name) => $(`[data-stat="${name}"]`),
      freshness: $("[data-dash-freshness]"),
      load: $('[data-action="dash-load"]'),
      loading: $("[data-dash-loading]"),
      detail: (name) => $(`[data-op-detail="${name}"]`),
      followAll: $('[data-action="follow-all"]'),
    };

    section.addEventListener("click", (event) => {
      switch (event.target.closest("[data-action]")?.dataset.action) {
        case "dash-pause":
          this.#runner.pause();
          break;
        case "dash-resume":
          this.#runner.resume();
          break;
        case "dash-load":
          this.#loader.load({ refresh: !this.#loader.pendingKinds().length });
          break;
        case "follow-all":
          this.#runner.start(OperationKind.FOLLOW, { quick: true });
          break;
        default:
          break;
      }
    });
  }

  render() {
    this.#renderOperation();
    this.#renderNumbers();
    this.#renderOperations();
  }

  tick() {
    const activity = this.#el.operation.querySelector("[data-activity]");
    if (activity && this.#state.operation) activity.textContent = activityText(this.#state.operation);
  }

  #renderOperation() {
    const operation = this.#state.operation;
    if (!operation) {
      this.#el.operation.replaceChildren(
        h("h3", { className: "card__title", text: TEXT.noOperation }),
        h("p", { className: "field__hint", text: TEXT.noOperationHint }),
      );
      return;
    }

    const stats = operationStats(operation);
    const bar = h("div", { className: "progress__bar" });
    bar.style.width = `${stats.percent}%`;
    const button = (text, className, dataset) =>
      h("button", { className: `btn btn--sm ${className}`, text, attrs: { type: "button" }, dataset });
    const count = (value, label, variant) =>
      h("div", { className: `count count--${variant}` }, h("strong", { text: formatNumber(value) }), h("span", { text: label }));

    this.#el.operation.replaceChildren(
      h(
        "div",
        { className: "card__head" },
        h("h3", { className: "card__title", text: operation.name }),
        badge(TEXT.status[operation.status], STATUS_VARIANT[operation.status]),
      ),
      h("div", { className: "progress" }, bar),
      h(
        "div",
        { className: "counts counts--three" },
        count(stats.done, "Concluídas", "done"),
        count(stats.pending, "Pendentes", "pending"),
        count(stats.failed, "Erros", "failed"),
      ),
      h("p", {
        className: operation.status === OperationStatus.PAUSED ? "activity activity--warning" : "activity",
        text: activityText(operation),
        dataset: { activity: "" },
      }),
      h(
        "div",
        { className: "actions" },
        operation.status === OperationStatus.RUNNING && button("❚❚ Pausar", "btn--ghost", { action: "dash-pause" }),
        operation.status === OperationStatus.PAUSED && button("▶ Continuar", "btn--success", { action: "dash-resume" }),
        button("Ver execução", "btn--ghost", { go: "run" }),
      ),
    );
  }

  #renderNumbers() {
    const state = this.#state;
    const readiness = state.readiness();
    const { counts } = state.relations();
    const show = (name, value, known) => {
      this.#el.stat(name).textContent = known ? formatNumber(value) : "—";
    };
    // Partial lists already have a size; the differences only make sense with both lists complete.
    show("followers", counts.followers, Boolean(state.lists.followers));
    show("following", counts.following, Boolean(state.lists.following));
    show("notFollowingBack", counts.notFollowingBack, readiness.ready);
    show("notFollowedBack", counts.notFollowedBack, readiness.ready);

    const running = this.#loader.running;
    const loading = state.loading;
    this.#el.freshness.textContent = readiness.ready
      ? TEXT.listsFreshness(formatRelative(readiness.fetchedAt))
      : TEXT.listsProblem[readiness.problem];
    this.#el.load.hidden = running || isOperationActive(state.operation);
    this.#el.load.textContent = this.#loader.pendingKinds().length
      ? state.lists.followers || state.lists.following
        ? TEXT.continueButton
        : TEXT.loadButton
      : TEXT.refreshButton;
    this.#el.loading.textContent = loading?.error ?? loading?.text ?? loading?.done ?? "";
    this.#el.loading.classList.toggle("activity--warning", Boolean(loading?.error));
  }

  #renderOperations() {
    const relations = this.#state.relations();
    const ready = this.#state.readiness().ready;
    const selectedIn = (list) => relations[list].filter((person) => person.checked).length;
    const unfollowSelected = selectedIn(ListKind.UNFOLLOW);
    const followSelected = selectedIn(ListKind.FOLLOW_BACK);

    this.#el.detail("unfollow").textContent = ready
      ? TEXT.opDetail.unfollow(relations[ListKind.UNFOLLOW].length, unfollowSelected)
      : TEXT.opDetail.notReady;
    this.#el.detail("followBack").textContent = ready
      ? TEXT.opDetail.followBack(relations[ListKind.FOLLOW_BACK].length, followSelected)
      : TEXT.opDetail.notReady;
    this.#el.detail("followAll").textContent = ready ? TEXT.opDetail.followAll(followSelected) : TEXT.opDetail.notReady;
    this.#el.detail("lists").textContent = ready ? TEXT.opDetail.lists(relations.counts) : TEXT.listsNotLoaded;
    // Other reasons (lists not loaded, an operation running) are explained by start() when clicked.
    this.#el.followAll.disabled = ready && followSelected === 0;
  }
}

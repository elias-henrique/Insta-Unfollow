import { isOperationActive, OperationKind } from "../../../shared/operation.js";
import { Part } from "../../app/state.js";
import { formatRelative, normalize } from "../../core/utils.js";
import { ListKind } from "../../manager/relations.js";
import { personRow } from "../person.js";
import { BatchedList } from "../render.js";
import { TEXT } from "../texts.js";

const Filter = Object.freeze({
  ALL: "all",
  CHECKED: "checked",
  UNCHECKED: "unchecked",
  PRIVATE: "private",
  VERIFIED: "verified",
});

const FILTERS = Object.freeze({
  [Filter.ALL]: () => true,
  [Filter.CHECKED]: (person) => person.checked,
  [Filter.UNCHECKED]: (person) => !person.checked,
  [Filter.PRIVATE]: (person) => person.isPrivate,
  [Filter.VERIFIED]: (person) => person.isVerified,
});

const KIND_OF_LIST = Object.freeze({
  [ListKind.UNFOLLOW]: OperationKind.UNFOLLOW,
  [ListKind.FOLLOW_BACK]: OperationKind.FOLLOW,
});

/**
 * One selectable list — "Não seguem você" or "Seguir de volta": search, filter, select all,
 * unselect all, per-profile checkboxes and the button that starts the operation.
 * Unchecked profiles are stored per list and never enter an operation.
 */
export class CandidatesView {
  parts = new Set([Part.LISTS, Part.SELECTION, Part.REQUESTED, Part.OPERATION, Part.LOADING]);
  #listKind;
  #kind;
  #state;
  #runner;
  #loader;
  #el;
  #list;

  /**
   * @param {HTMLElement} section
   * @param {{ state: object, runner: object, loader: object, panel: object }} context
   * @param {string} listKind ListKind
   */
  constructor(section, { state, runner, loader, panel }, listKind) {
    this.#listKind = listKind;
    this.#kind = KIND_OF_LIST[listKind];
    this.#state = state;
    this.#runner = runner;
    this.#loader = loader;
    section.append(panel.template("candidates").content.cloneNode(true));

    const $ = (name) => section.querySelector(`[data-c="${name}"]`);
    this.#el = {
      total: $("total"),
      freshness: $("freshness"),
      refresh: section.querySelector('[data-action="c-refresh"]'),
      loading: $("loading"),
      blocked: $("blocked"),
      blockedText: $("blocked-text"),
      load: section.querySelector('[data-action="c-load"]'),
      listCard: $("list-card"),
      search: $("search"),
      filter: $("filter"),
      count: $("count"),
      busy: $("busy"),
      busyText: $("busy-text"),
      start: section.querySelector('[data-action="c-start"]'),
      hint: $("hint"),
    };
    const copy = TEXT.candidates[listKind];
    $("title").textContent = copy.title;
    $("description").textContent = copy.description;
    this.#el.start.classList.add(this.#kind === OperationKind.UNFOLLOW ? "btn--danger" : "btn--primary");
    section.querySelector('[data-action="c-check-all"]').title = TEXT.selectionScopeHint;
    section.querySelector('[data-action="c-uncheck-all"]').title = TEXT.selectionScopeHint;

    this.#list = new BatchedList($("list"), section.querySelector('[data-action="c-more"]'), personRow);

    this.#el.search.addEventListener("input", () => this.#renderList(true));
    this.#el.filter.addEventListener("change", () => this.#renderList(true));
    section.addEventListener("change", (event) => {
      const { id, list } = event.target.dataset ?? {};
      if (id && list) this.#state.setChecked(list, [id], event.target.checked);
    });
    section.addEventListener("click", (event) => {
      switch (event.target.closest("[data-action]")?.dataset.action) {
        case "c-check-all":
          this.#checkFiltered(true);
          break;
        case "c-uncheck-all":
          this.#checkFiltered(false);
          break;
        case "c-start":
          this.#runner.start(this.#kind);
          break;
        case "c-refresh":
          this.#loader.load({ refresh: true });
          break;
        case "c-load":
          this.#loader.load();
          break;
        default:
          break;
      }
    });
  }

  render(parts) {
    this.#renderHeader();
    const listChanged =
      !parts || [Part.LISTS, Part.SELECTION, Part.REQUESTED, Part.LOADING].some((part) => parts.has(part));
    if (listChanged) this.#renderList(false);
    this.#renderStart();
  }

  #people() {
    return this.#state.relations()[this.#listKind];
  }

  #renderHeader() {
    const readiness = this.#state.readiness();
    const loading = this.#state.loading;
    const loaderRunning = this.#loader.running;
    const operationActive = isOperationActive(this.#state.operation);

    this.#el.total.hidden = !readiness.ready;
    this.#el.total.textContent = TEXT.listsCount(this.#people().length, this.#people().length);
    this.#el.freshness.textContent = readiness.ready
      ? TEXT.listsFreshness(formatRelative(readiness.fetchedAt))
      : TEXT.listsNotLoaded;
    this.#el.refresh.hidden = !readiness.ready || loaderRunning || operationActive;
    this.#el.loading.textContent = loading?.error ?? loading?.text ?? "";
    this.#el.loading.classList.toggle("activity--warning", Boolean(loading?.error));

    this.#el.blocked.hidden = readiness.ready;
    this.#el.listCard.hidden = !readiness.ready;
    if (!readiness.ready) {
      this.#el.blockedText.textContent = TEXT.listsProblem[readiness.problem];
      const partial = Boolean(this.#state.lists.followers || this.#state.lists.following);
      this.#el.load.textContent = partial ? TEXT.continueButton : TEXT.loadButton;
      this.#el.load.hidden = loaderRunning || operationActive || !readiness.problem || readiness.problem === "loggedOut";
    }
  }

  #filtered() {
    const query = normalize(this.#el.search.value).replace(/^@/, "");
    const filter = FILTERS[this.#el.filter.value] ?? FILTERS[Filter.ALL];
    return this.#people().filter(
      (person) =>
        filter(person) && (!query || person.username.includes(query) || normalize(person.fullName).includes(query)),
    );
  }

  #renderList(resetBatch) {
    if (!this.#state.readiness().ready) return;
    const people = this.#people();
    const shown = this.#filtered();
    const selected = people.filter((person) => person.checked).length;
    const filtering = shown.length !== people.length;
    this.#el.count.textContent =
      TEXT.selectionCount(selected, people.length) + (filtering ? TEXT.filteredCount(shown.length) : "");

    if (resetBatch) this.#list.reset();
    this.#list.render(shown, people.length ? TEXT.emptyFilter : TEXT.candidates[this.#listKind].empty);
  }

  #renderStart() {
    const selected = this.#runner.selected(this.#kind).length;
    const blocker = this.#runner.blocker(this.#kind);
    const operationActive = isOperationActive(this.#state.operation);
    this.#el.start.textContent = TEXT.candidates[this.#listKind].startButton(selected);
    this.#el.start.disabled = Boolean(blocker);
    this.#el.busy.hidden = !operationActive;
    this.#el.busyText.textContent = TEXT.operationBanner;
    this.#el.hint.textContent = blocker && !operationActive ? blocker : TEXT.startHint;
  }

  async #checkFiltered(checked) {
    const ids = this.#filtered().map((person) => person.id);
    if (ids.length) await this.#state.setChecked(this.#listKind, ids, checked);
  }
}

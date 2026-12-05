import { isOperationActive } from "../../../shared/operation.js";
import { Part } from "../../app/state.js";
import { formatNumber, formatRelative, normalize } from "../../core/utils.js";
import { getViewerId } from "../../instagram/api.js";
import { Relation } from "../../manager/relations.js";
import { personRow } from "../person.js";
import { BatchedList } from "../render.js";
import { TEXT } from "../texts.js";

/** Which profiles each option of the "Mostrar" select keeps. */
const FILTERS = Object.freeze({
  all: () => true,
  followers: (person) => person.follower,
  following: (person) => person.following,
  notFollowingBack: (person) => person.relation === Relation.NOT_FOLLOWING_BACK,
  notFollowedBack: (person) => person.relation === Relation.NOT_FOLLOWED_BACK,
  mutual: (person) => person.relation === Relation.MUTUAL,
  requested: (person) => person.relation === Relation.REQUESTED,
});

/** Count shown next to each filter option. */
const FILTER_COUNT = Object.freeze({
  all: (relations) => relations.people.length,
  followers: (relations) => relations.counts.followers,
  following: (relations) => relations.counts.following,
  notFollowingBack: (relations) => relations.counts.notFollowingBack,
  notFollowedBack: (relations) => relations.counts.notFollowedBack,
  mutual: (relations) => relations.counts.mutual,
  requested: (relations) => relations.counts.requested,
});

/**
 * Listas: loads and refreshes the followers and following lists, and shows every profile with
 * its relationship. Profiles that can be unfollowed or followed back have their checkbox here
 * too: it is the same selection as in their own tab.
 */
export class ListsView {
  parts = new Set([Part.LISTS, Part.SELECTION, Part.REQUESTED, Part.LOADING, Part.OPERATION]);
  #state;
  #loader;
  #el;
  #list;

  /** @param {HTMLElement} section */
  constructor(section, { state, loader }) {
    this.#state = state;
    this.#loader = loader;
    const $ = (selector) => section.querySelector(selector);
    this.#el = {
      freshness: $("[data-lists-freshness]"),
      count: (kind) => $(`[data-list-count="${kind}"]`),
      listState: (kind) => $(`[data-list-state="${kind}"]`),
      load: $('[data-action="lists-load"]'),
      refresh: $('[data-action="lists-refresh"]'),
      stop: $('[data-action="lists-stop"]'),
      status: $("[data-lists-status]"),
      summary: (name) => $(`[data-summary="${name}"]`),
      filter: $('[data-field="lists-filter"]'),
      search: $('[data-field="lists-search"]'),
      shown: $("[data-lists-count]"),
      browser: $("[data-lists-browser]"),
    };
    this.#list = new BatchedList($("[data-lists-list]"), $('[data-action="lists-more"]'), personRow);

    this.#el.search.addEventListener("input", () => this.#renderList(true));
    this.#el.filter.addEventListener("change", () => this.#renderList(true));
    section.addEventListener("change", (event) => {
      const { id, list } = event.target.dataset ?? {};
      if (id && list) this.#state.setChecked(list, [id], event.target.checked);
    });
    section.addEventListener("click", (event) => {
      const summary = event.target.closest("[data-summary]");
      if (summary) {
        this.#setFilter(summary.dataset.summary);
        return;
      }
      switch (event.target.closest("[data-action]")?.dataset.action) {
        case "lists-load":
          this.#loader.load();
          break;
        case "lists-refresh":
          this.#loader.load({ refresh: true });
          break;
        case "lists-stop":
          this.#loader.stop();
          break;
        default:
          break;
      }
    });
  }

  /** Opened from a link with data-filter (the dashboard numbers). */
  show({ filter } = {}) {
    if (filter && FILTERS[filter]) {
      this.#el.filter.value = filter;
      this.#el.search.value = "";
      this.#list.reset();
    }
  }

  render(parts) {
    this.#renderSource();
    if (!parts || [Part.LISTS, Part.SELECTION, Part.REQUESTED].some((part) => parts.has(part))) {
      this.#renderList(false);
    }
  }

  #renderSource() {
    const { lists, loading } = this.#state;
    const readiness = this.#state.readiness();
    const viewerId = getViewerId();
    const running = this.#loader.running;
    const blocked = isOperationActive(this.#state.operation);

    for (const kind of ["followers", "following"]) {
      const list = lists[kind];
      this.#el.count(kind).textContent = list ? formatNumber(list.users.length) : "—";
      let state = TEXT.listState.missing;
      if (list && list.ownerId !== viewerId) state = TEXT.listState.otherAccount;
      else if (list) state = list.complete ? TEXT.listState.complete : TEXT.listState.incomplete;
      this.#el.listState(kind).textContent = state;
    }
    this.#el.freshness.textContent = readiness.ready
      ? TEXT.listsFreshness(formatRelative(readiness.fetchedAt))
      : TEXT.listsProblem[readiness.problem];

    const pending = this.#loader.pendingKinds().length > 0;
    const partial = Boolean(lists.followers || lists.following);
    this.#el.load.hidden = running || blocked || !pending || !viewerId;
    this.#el.load.textContent = partial ? TEXT.continueButton : TEXT.loadButton;
    this.#el.refresh.hidden = running || blocked || !partial || !viewerId;
    this.#el.stop.hidden = !running;

    const message = loading?.error ?? loading?.text ?? loading?.done ?? (blocked ? TEXT.listsBlockedByOperation : "");
    this.#el.status.textContent = message;
    this.#el.status.classList.toggle("activity--warning", Boolean(loading?.error));
  }

  #setFilter(name) {
    if (!FILTERS[name]) return;
    this.#el.filter.value = name;
    this.#renderList(true);
  }

  #filtered(relations) {
    const query = normalize(this.#el.search.value).replace(/^@/, "");
    const filter = FILTERS[this.#el.filter.value] ?? FILTERS.all;
    return relations.people.filter(
      (person) =>
        filter(person) && (!query || person.username.includes(query) || normalize(person.fullName).includes(query)),
    );
  }

  #renderList(resetBatch) {
    const relations = this.#state.relations();
    // With a list missing or incomplete, the relationships would be wrong (a follower not loaded yet
    // would show as "Não segue você"), so profiles and differences only show with both lists complete.
    const ready = this.#state.readiness().ready;
    this.#el.browser.hidden = !ready;

    for (const name of ["mutual", "notFollowingBack", "notFollowedBack", "requested"]) {
      this.#el.summary(name).querySelector("strong").textContent = ready ? formatNumber(relations.counts[name]) : "—";
      this.#el.summary(name).setAttribute("aria-pressed", String(ready && this.#el.filter.value === name));
      this.#el.summary(name).disabled = !ready;
    }
    if (!ready) return;

    for (const option of this.#el.filter.options) {
      option.textContent = `${TEXT.listsFilter[option.value]} (${formatNumber(FILTER_COUNT[option.value](relations))})`;
    }

    const shown = this.#filtered(relations);
    const total = FILTER_COUNT[this.#el.filter.value]?.(relations) ?? relations.people.length;
    this.#el.shown.textContent = TEXT.listsCount(shown.length, total);
    if (resetBatch) this.#list.reset();
    this.#list.render(shown, TEXT.emptyFilter);
  }
}

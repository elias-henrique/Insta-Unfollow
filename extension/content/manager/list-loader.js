import { isOperationActive } from "../../shared/operation.js";
import { Timing } from "../core/config.js";
import { log } from "../core/logger.js";
import { sleep } from "../core/runtime.js";
import { randomBetween } from "../core/utils.js";
import { ErrorCode, fetchFriendshipPage, FriendshipKind, getViewerId, InstagramError } from "../instagram/api.js";
import { TEXT } from "../ui/texts.js";

/** Both lists are always loaded: the differences between them are what the extension shows. */
const LIST_KINDS = Object.freeze([FriendshipKind.FOLLOWERS, FriendshipKind.FOLLOWING]);

/**
 * Loads the followers and following lists of the logged-in account, page by page, with a
 * random pause between pages. Every page is saved, so an interrupted load continues where it stopped.
 */
export class ListLoader {
  /** @type {import("../app/state.js").AppState} */
  #state;
  #running = false;
  #stopRequested = false;

  constructor(state) {
    this.#state = state;
  }

  get running() {
    return this.#running;
  }

  stop() {
    this.#stopRequested = true;
  }

  /** Lists that are missing, incomplete or from another account. */
  pendingKinds() {
    const viewerId = getViewerId();
    return LIST_KINDS.filter((kind) => {
      const list = this.#state.lists[kind];
      return !list?.complete || list.ownerId !== viewerId;
    });
  }

  /**
   * @param {{ refresh?: boolean }} [options] refresh: start both lists over instead of continuing
   * @returns {Promise<boolean>} true when both lists are complete
   */
  async load({ refresh = false } = {}) {
    if (this.#running) return false;
    if (isOperationActive(this.#state.operation)) {
      this.#state.setLoading({ error: TEXT.listsBlockedByOperation });
      return false;
    }
    const viewerId = getViewerId();
    if (!viewerId) {
      this.#state.setLoading({ error: TEXT.listsProblem.loggedOut });
      return false;
    }

    this.#running = true;
    this.#stopRequested = false;
    let outcome;
    try {
      for (const kind of LIST_KINDS) {
        await this.#loadList(kind, viewerId, refresh);
        if (this.#stopRequested) break;
      }
      if (this.#stopRequested) {
        outcome = { done: TEXT.listsStopped };
      } else {
        await this.#state.pruneRequested();
        outcome = { done: TEXT.listsLoaded(this.#state.relations().counts) };
      }
    } catch (error) {
      log("erro ao carregar a lista:", error.message);
      if (error instanceof InstagramError && error.restriction) {
        if (error.code !== ErrorCode.LOGIN_REQUIRED) await this.#state.recordBlock(Date.now(), error.code);
        outcome = { error: TEXT.listsRestricted[error.code] };
      } else {
        outcome = { error: TEXT.listsFailed(error.message) };
      }
    } finally {
      this.#running = false;
    }
    this.#state.setLoading(outcome);
    return Boolean(outcome.done) && !this.#stopRequested;
  }

  async #loadList(kind, viewerId, refresh) {
    const stored = this.#state.lists[kind];
    const fresh = refresh || !stored || stored.ownerId !== viewerId;
    if (!fresh && stored.complete) return;

    const list = fresh
      ? { ownerId: viewerId, users: [], nextMaxId: null, complete: false, fetchedAt: null }
      : { ...stored, users: [...stored.users] };
    const seen = new Set(list.users.map((user) => user.id));
    const name = TEXT.listName[kind];
    log(`carregando ${name} (${list.users.length} já salvos)`);

    while (!this.#stopRequested) {
      this.#state.setLoading({ kind, count: list.users.length, text: TEXT.listsLoading(name, list.users.length) });
      const page = await fetchFriendshipPage(kind, viewerId, list.nextMaxId);
      for (const user of page.users) {
        if (seen.has(user.id)) continue;
        seen.add(user.id);
        list.users.push(user);
      }
      list.nextMaxId = page.nextMaxId;
      list.complete = !page.nextMaxId;
      list.fetchedAt = Date.now();
      await this.#state.setList(kind, { ...list, users: [...list.users] });
      if (list.complete) break;
      await sleep(randomBetween(...Timing.LIST_PAGE_DELAY_MS));
    }
    log(`${name}: ${list.users.length} perfis${list.complete ? "" : " (incompleto)"}`);
  }
}

import { stamp, toHistoryEntry, upsertHistory } from "../../shared/operation.js";
import { Limits, PaceRules } from "../core/config.js";
import { Emitter } from "../core/emitter.js";
import { getViewerId } from "../instagram/api.js";
import { recentActions } from "../manager/rate-limiter.js";
import { buildRelations, ListKind, listsReadiness } from "../manager/relations.js";
import { normalizeSettings } from "../manager/settings.js";
import { stores } from "./stores.js";

/** Names of the state parts, sent with every "change" event. */
export const Part = Object.freeze({
  LISTS: "lists",
  SELECTION: "selection",
  REQUESTED: "requested",
  SETTINGS: "settings",
  OPERATION: "operation",
  HISTORY: "history",
  ACTION_LOG: "actionLog",
  GUARD: "guard",
  /** Transient: progress of loading followers/following (never stored). */
  LOADING: "loading",
});

/** Parts that change who appears in which list. */
const RELATION_INPUTS = new Set([Part.LISTS, Part.SELECTION, Part.REQUESTED]);

const emptyLists = () => ({ followers: null, following: null });
const emptyExcluded = () => ({ [ListKind.UNFOLLOW]: new Set(), [ListKind.FOLLOW_BACK]: new Set() });

/** The profile fields kept in the lists. */
const listEntry = ({ id, username, fullName = "", picUrl = "", isPrivate = false, isVerified = false }) => ({
  id,
  username,
  fullName,
  picUrl,
  isPrivate,
  isVerified,
});

/**
 * In-memory copy of everything the extension stores, kept in sync with chrome.storage
 * (changes made by other tabs or the popup arrive through storage events).
 *
 * Emits `change` with a Set of {@link Part} names after every update.
 */
export class AppState extends Emitter {
  lists = emptyLists();
  /** Profiles the user unchecked, per list. @type {Record<string, Set<string>>} */
  excluded = emptyExcluded();
  /** @type {Record<string, number>} */
  requested = {};
  settings = normalizeSettings();
  /** @type {import("../../shared/operation.js").Operation|null} */
  operation = null;
  history = [];
  actionLog = [];
  guard = { lastBlockAt: null, reason: null };
  /** @type {{ kind?: string, count?: number, text?: string, error?: string, done?: string }|null} */
  loading = null;

  /** JSON of our own writes whose storage events have not arrived yet, with how many are in flight. @type {Map<string, Map<string, number>>} */
  #pendingEchoes = new Map();
  /** JSON of what storage holds for each part, as far as this tab knows. @type {Map<string, string>} */
  #stored = new Map();
  #relationsMemo = null;

  static async load() {
    const state = new AppState();
    const entries = await Promise.all(Object.entries(stores).map(async ([name, store]) => [name, await store.load()]));
    for (const [name, value] of entries) {
      state.#apply(name, value);
      state.#stored.set(name, JSON.stringify(value ?? null));
    }
    state.#subscribe();
    return state;
  }

  // ───────────────────────────── lists & relations ─────────────────────────────

  /** @returns {ReturnType<typeof buildRelations>} */
  relations() {
    this.#relationsMemo ??= buildRelations({ lists: this.lists, requested: this.requested, excluded: this.excluded });
    return this.#relationsMemo;
  }

  readiness() {
    return listsReadiness(this.lists, getViewerId());
  }

  /** Stores a (partial or complete) followers/following list. */
  async setList(kind, list) {
    this.lists = { ...this.lists, [kind]: list };
    this.#changed(Part.LISTS);
    await this.#write("lists", this.lists);
  }

  setLoading(loading) {
    this.loading = loading;
    this.#changed(Part.LOADING);
  }

  /** Checks or unchecks profiles in one of the selectable lists. */
  async setChecked(listKind, ids, checked) {
    const excluded = new Set(this.excluded[listKind]);
    for (const id of ids) {
      if (checked) excluded.delete(id);
      else excluded.add(id);
    }
    this.excluded = { ...this.excluded, [listKind]: excluded };
    this.#changed(Part.SELECTION);
    await this.#writeSelection();
  }

  /**
   * Applies a relationship read from (or changed on) Instagram to the stored lists, so what
   * the panel shows matches the account. Fields left undefined are not touched.
   * @param {object} user the profile (id, username, …)
   * @param {{ following?: boolean, followedBy?: boolean, requested?: boolean }} relationship
   */
  async updateRelationship(user, { following, followedBy, requested } = {}) {
    const entry = listEntry(user);
    const viewerId = getViewerId();
    let lists = this.lists;
    let listsChanged = false;
    const place = (kind, present) => {
      const list = lists[kind];
      if (present === undefined || !list || list.ownerId !== viewerId) return;
      const has = list.users.some((item) => item.id === entry.id);
      if (present === has) return;
      const users = present ? [entry, ...list.users] : list.users.filter((item) => item.id !== entry.id);
      lists = { ...lists, [kind]: { ...list, users } };
      listsChanged = true;
    };
    place("following", following);
    place("followers", followedBy);

    let requestedChanged = false;
    if (requested !== undefined && requested !== Object.hasOwn(this.requested, entry.id)) {
      const next = { ...this.requested };
      if (requested) next[entry.id] = Date.now();
      else delete next[entry.id];
      this.requested = next;
      requestedChanged = true;
    }

    const parts = [listsChanged && Part.LISTS, requestedChanged && Part.REQUESTED].filter(Boolean);
    if (!parts.length) return;
    if (listsChanged) this.lists = lists;
    this.#changed(...parts);
    await Promise.all([
      listsChanged && this.#write("lists", this.lists),
      requestedChanged && this.#write("requested", this.requested),
    ]);
  }

  /** Forgets follow requests that were accepted (now in "following") or are too old. */
  async pruneRequested(now = Date.now()) {
    const followingIds = new Set((this.lists.following?.users ?? []).map((user) => user.id));
    const kept = Object.fromEntries(
      Object.entries(this.requested).filter(
        ([id, at]) => !followingIds.has(id) && now - at < Limits.REQUEST_MAX_AGE_MS,
      ),
    );
    if (Object.keys(kept).length === Object.keys(this.requested).length) return;
    this.requested = kept;
    this.#changed(Part.REQUESTED);
    await this.#write("requested", this.requested);
  }

  /** Deletes the lists, selections, pending requests and history. Pace settings and limits stay. */
  async clearData() {
    this.lists = emptyLists();
    this.excluded = emptyExcluded();
    this.requested = {};
    this.history = [];
    this.#changed(Part.LISTS, Part.SELECTION, Part.REQUESTED, Part.HISTORY);
    await Promise.all([
      this.#write("lists", this.lists),
      this.#writeSelection(),
      this.#write("requested", this.requested),
      this.#write("history", this.history),
    ]);
  }

  // ───────────────────────────── settings & limits ─────────────────────────────

  async updateSettings(patch) {
    this.settings = normalizeSettings({ ...this.settings, ...patch });
    this.#changed(Part.SETTINGS);
    await this.#write("settings", this.settings);
  }

  async recordAction(time = Date.now()) {
    this.actionLog = [...recentActions(this.actionLog, time), time];
    this.#changed(Part.ACTION_LOG);
    await this.#write("actionLog", this.actionLog);
  }

  actionsLast24h(now = Date.now()) {
    return recentActions(this.actionLog, now).length;
  }

  async recordBlock(time = Date.now(), reason = null) {
    this.guard = { lastBlockAt: time, reason };
    this.#changed(Part.GUARD);
    await this.#write("guard", this.guard);
  }

  /** True if Instagram restricted the account recently. */
  recentlyBlocked(now = Date.now()) {
    return Boolean(this.guard.lastBlockAt) && now - this.guard.lastBlockAt < PaceRules.BLOCK_COOLDOWN_MS;
  }

  // ───────────────────────────── operation ─────────────────────────────

  async saveOperation(operation) {
    stamp(operation);
    this.operation = operation;
    this.#changed(Part.OPERATION);
    await this.#write("operation", operation);
  }

  async clearOperation() {
    this.operation = null;
    this.#changed(Part.OPERATION);
    await this.#write("operation", null);
  }

  async archiveOperation(operation) {
    this.history = upsertHistory(this.history, toHistoryEntry(operation), Limits.HISTORY_ENTRIES);
    this.#changed(Part.HISTORY);
    await this.#write("history", this.history);
  }

  async clearHistory() {
    this.history = [];
    this.#changed(Part.HISTORY);
    await this.#write("history", []);
  }

  // ───────────────────────────── sync ─────────────────────────────

  #apply(name, value) {
    switch (name) {
      case "lists":
        this.lists = { ...emptyLists(), ...value };
        return Part.LISTS;
      case "selection":
        this.excluded = {
          [ListKind.UNFOLLOW]: new Set(Array.isArray(value?.unfollow) ? value.unfollow : []),
          [ListKind.FOLLOW_BACK]: new Set(Array.isArray(value?.followBack) ? value.followBack : []),
        };
        return Part.SELECTION;
      case "requested":
        this.requested = value && typeof value === "object" && !Array.isArray(value) ? value : {};
        return Part.REQUESTED;
      case "settings":
        this.settings = normalizeSettings(value ?? {});
        return Part.SETTINGS;
      case "operation":
        this.operation = value ?? null;
        return Part.OPERATION;
      case "history":
        this.history = Array.isArray(value) ? value : [];
        return Part.HISTORY;
      case "actionLog":
        this.actionLog = Array.isArray(value) ? value : [];
        return Part.ACTION_LOG;
      case "guard":
        this.guard = { lastBlockAt: null, reason: null, ...value };
        return Part.GUARD;
      default:
        return null;
    }
  }

  #subscribe() {
    for (const [name, store] of Object.entries(stores)) {
      store.subscribe((value) => {
        const json = JSON.stringify(value ?? null);
        const pending = this.#pendingEchoes.get(name);
        const count = pending?.get(json) ?? 0;
        if (count) {
          // our own write
          if (count > 1) pending.set(json, count - 1);
          else pending.delete(json);
          return;
        }
        this.#stored.set(name, json);
        const part = this.#apply(name, value);
        if (part) this.#changed(part);
      });
    }
  }

  /**
   * Saves a part. Writing what storage already holds is skipped: Chrome sends no change event
   * for it, so its echo would never arrive. Identical writes in flight are counted one by one,
   * so a late echo of an older write is never mistaken for a change from another tab.
   */
  async #write(name, value) {
    const json = JSON.stringify(value ?? null);
    if (this.#stored.get(name) === json) return;
    this.#stored.set(name, json);
    if (!this.#pendingEchoes.has(name)) this.#pendingEchoes.set(name, new Map());
    const pending = this.#pendingEchoes.get(name);
    pending.set(json, (pending.get(json) ?? 0) + 1);
    await stores[name].save(value);
  }

  #writeSelection() {
    return this.#write("selection", {
      unfollow: [...this.excluded[ListKind.UNFOLLOW]],
      followBack: [...this.excluded[ListKind.FOLLOW_BACK]],
    });
  }

  #changed(...parts) {
    if (parts.some((part) => RELATION_INPUTS.has(part))) this.#relationsMemo = null;
    this.emit("change", new Set(parts));
  }
}

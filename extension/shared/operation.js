/**
 * The operation model: plain, serializable objects plus pure helpers.
 * Shared by the content script (which runs operations), the popup and the service worker.
 *
 * @typedef {Object} Target
 * @property {string} id            Instagram user id
 * @property {string} username
 * @property {string} fullName
 * @property {string} picUrl
 * @property {boolean} isPrivate
 * @property {boolean} isVerified
 * @property {string} status        one of TargetStatus
 * @property {string|null} result   one of TargetResult, once done
 * @property {string|null} note     why it was skipped or failed
 * @property {number} tries         failed attempts so far
 * @property {number|null} at       when it was processed
 *
 * @typedef {Object} LogEntry
 * @property {number} at
 * @property {string} level         one of LogLevel
 * @property {string} text
 *
 * @typedef {Object} Operation
 * @property {string} id
 * @property {string} kind          one of OperationKind
 * @property {string} name
 * @property {string} ownerId       account that started it; it never acts for another account
 * @property {Object} settings      pace used when it started
 * @property {Target[]} targets
 * @property {LogEntry[]} log       newest last, capped at MAX_LOG_ENTRIES
 * @property {string} status        one of OperationStatus
 * @property {number|null} tabId    tab that runs (or last ran) the operation
 * @property {string|null} phase    what the running operation is doing (Phase)
 * @property {string|null} current  username being processed
 * @property {number|null} nextAt   when the current wait ends
 * @property {string|null} pausedReason
 * @property {number} rev           incremented on every save
 */

export const OperationKind = Object.freeze({
  UNFOLLOW: "unfollow",
  FOLLOW: "follow",
});

export const OperationStatus = Object.freeze({
  RUNNING: "running",
  PAUSED: "paused",
  DONE: "done",
  CANCELLED: "cancelled",
});

export const TargetStatus = Object.freeze({
  PENDING: "pending",
  DONE: "done",
  /** The fresh check showed the action is no longer needed (e.g. the person now follows you). */
  SKIPPED: "skipped",
  FAILED: "failed",
  /** Taken out of the operation by the user. */
  REMOVED: "removed",
  /** Still pending when the operation was cancelled. */
  CANCELLED: "cancelled",
});

export const TargetResult = Object.freeze({
  UNFOLLOWED: "unfollowed",
  FOLLOWED: "followed",
  /** Private profile: a follow request was sent. */
  REQUESTED: "requested",
});

export const Phase = Object.freeze({
  STARTING: "starting",
  VERIFYING: "verifying",
  ACTING: "acting",
  INTERVAL: "interval",
  HOURLY_LIMIT: "hourly",
  DAILY_LIMIT: "daily",
});

export const LogLevel = Object.freeze({
  INFO: "info",
  OK: "ok",
  SKIP: "skip",
  WARN: "warn",
  ERROR: "error",
});

export const MAX_LOG_ENTRIES = 500;

export const isOperationActive = (operation) =>
  operation?.status === OperationStatus.RUNNING || operation?.status === OperationStatus.PAUSED;

/** Counts per status, plus overall progress. */
export function operationStats(operation) {
  const stats = { total: 0, done: 0, pending: 0, failed: 0, skipped: 0 };
  for (const target of operation?.targets ?? []) {
    stats.total++;
    if (target.status === TargetStatus.DONE) stats.done++;
    else if (target.status === TargetStatus.PENDING) stats.pending++;
    else if (target.status === TargetStatus.FAILED) stats.failed++;
    else stats.skipped++;
  }
  stats.processed = stats.total - stats.pending;
  stats.percent = stats.total ? Math.round((stats.processed / stats.total) * 100) : 0;
  return stats;
}

const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

/**
 * @param {{ kind: string, name: string, ownerId: string, targets: object[], settings: object, tabId?: number|null, now?: number }} input
 * @returns {Operation}
 */
export function createOperation({ kind, name, ownerId, targets, settings, tabId = null, now = Date.now() }) {
  const seen = new Set();
  return {
    id: newId(),
    kind,
    name,
    ownerId,
    settings: { ...settings },
    targets: targets
      .filter((person) => person?.id && !seen.has(person.id) && seen.add(person.id))
      .map(({ id, username, fullName, picUrl, isPrivate, isVerified }) => ({
        id,
        username,
        fullName: fullName ?? "",
        picUrl: picUrl ?? "",
        isPrivate: Boolean(isPrivate),
        isVerified: Boolean(isVerified),
        status: TargetStatus.PENDING,
        result: null,
        note: null,
        tries: 0,
        at: null,
      })),
    log: [],
    status: OperationStatus.RUNNING,
    tabId,
    phase: Phase.STARTING,
    current: null,
    nextAt: null,
    pausedReason: null,
    blockedAt: null,
    createdAt: now,
    startedAt: null,
    finishedAt: null,
    updatedAt: now,
    rev: 0,
  };
}

/** Marks a new revision; every save goes through here. */
export function stamp(operation) {
  operation.rev = (operation.rev ?? 0) + 1;
  operation.updatedAt = Date.now();
  return operation;
}

/** Adds a line to the operation's log (the oldest lines go when it is full). */
export function appendLog(operation, level, text, now = Date.now()) {
  operation.log = [...(operation.log ?? []), { at: now, level, text }].slice(-MAX_LOG_ENTRIES);
  return operation;
}

function clearActivity(operation) {
  operation.phase = null;
  operation.current = null;
  operation.nextAt = null;
}

export function pauseOperation(operation, reason) {
  operation.status = OperationStatus.PAUSED;
  operation.pausedReason = reason ?? null;
  clearActivity(operation);
  return operation;
}

export function cancelOperation(operation) {
  for (const target of operation.targets) {
    if (target.status === TargetStatus.PENDING) target.status = TargetStatus.CANCELLED;
  }
  operation.status = OperationStatus.CANCELLED;
  operation.finishedAt = Date.now();
  clearActivity(operation);
  return operation;
}

export function completeOperation(operation) {
  operation.status = OperationStatus.DONE;
  operation.finishedAt = Date.now();
  clearActivity(operation);
  return operation;
}

/** Takes a pending profile out of the operation. Returns false if it cannot be removed now. */
export function removeTarget(operation, id) {
  const target = operation.targets.find((entry) => entry.id === id);
  if (target?.status !== TargetStatus.PENDING) return false;
  const busy = operation.phase === Phase.VERIFYING || operation.phase === Phase.ACTING;
  if (busy && operation.current === target.username) return false;
  target.status = TargetStatus.REMOVED;
  return true;
}

/** Short summary of a finished (or cancelled) operation, for the history. */
export function toHistoryEntry(operation) {
  return {
    id: operation.id,
    kind: operation.kind,
    name: operation.name,
    status: operation.status,
    createdAt: operation.createdAt,
    startedAt: operation.startedAt,
    finishedAt: operation.finishedAt ?? Date.now(),
    blockedAt: operation.blockedAt ?? null,
    stats: operationStats(operation),
  };
}

/** Puts the entry first (replacing an older copy of the same operation) and caps the list. */
export function upsertHistory(history, entry, maxEntries) {
  return [entry, ...history.filter((item) => item.id !== entry.id)].slice(0, maxEntries);
}

import { OperationCommand } from "../../shared/messages.js";
import {
  appendLog,
  cancelOperation,
  completeOperation,
  createOperation,
  isOperationActive,
  LogLevel,
  OperationKind,
  operationStats,
  OperationStatus,
  pauseOperation,
  Phase,
  removeTarget,
  TargetResult,
  TargetStatus,
} from "../../shared/operation.js";
import { Limits, Timing } from "../core/config.js";
import { log } from "../core/logger.js";
import { getTabId, isTabAlive, relayCommand, sleep } from "../core/runtime.js";
import { formatCountdown, formatDateTime, formatDuration, formatRelative, randomBetween } from "../core/utils.js";
import { ErrorCode, follow, getFriendship, getViewerId, InstagramError, unfollow } from "../instagram/api.js";
import { TEXT } from "../ui/texts.js";
import { estimateDuration, LimitReason, limitWait } from "./rate-limiter.js";
import { isApplied, LIST_OF_KIND, skipReason } from "./relations.js";
import { RunControl } from "./run-control.js";

/** Result of processing one profile. */
const Result = Object.freeze({
  DONE: "done",
  /** The fresh check showed the action is no longer needed. */
  SKIPPED: "skipped",
  /** Instagram answered OK but the relationship did not change: a sign of a silent block. */
  NOT_APPLIED: "not-applied",
  /** The profile no longer exists: not the account's fault. */
  REJECTED: "rejected",
  ERROR: "error",
  /** Instagram is limiting the account: the operation must stop. */
  RESTRICTED: "restricted",
  /** Paused or cancelled before the action was sent: the profile stays as it was. */
  STOPPED: "stopped",
});

/** Pause reason (and guard reason) used when actions stop taking effect. */
const NOT_APPLIED_CODE = "not-applied";

const isPending = (target) => target.status === TargetStatus.PENDING;

/**
 * Runs operations (unfollow or follow), one profile at a time: a fresh check of the
 * relationship, then the action, then a random interval, within hourly and daily limits.
 * Pauses by itself on any sign of restriction, and resumes after a page reload.
 *
 * Only one tab runs an operation. Commands issued in another tab (or in the popup) are
 * forwarded to it; when that tab is gone they are applied directly to the stored operation.
 *
 * @typedef {Object} RunnerUi
 * @property {(text: string) => void} setStatus
 * @property {(options: object) => Promise<boolean>} confirm
 * @property {() => void} open
 * @property {(view: string) => void} showView
 */
export class Runner {
  /** @type {import("../app/state.js").AppState} */
  #state;
  /** @type {RunnerUi} */
  #ui;
  /** @type {import("./list-loader.js").ListLoader} */
  #loader;
  #control = new RunControl();
  #tabId = null;
  /** The operation this tab is running, while it runs. */
  #operation = null;
  #running = false;

  constructor(state, ui, loader) {
    this.#state = state;
    this.#ui = ui;
    this.#loader = loader;
  }

  get running() {
    return this.#running;
  }

  get tabId() {
    return this.#tabId;
  }

  /** Must be called once after construction: resumes an operation interrupted by a page reload. */
  async init() {
    this.#tabId = await getTabId();
    await this.#releaseOrphan();
    await this.#resumeAfterReload();
  }

  /** True when another open tab is running the operation. */
  async isRunningElsewhere(operation = this.#state.operation) {
    return (
      operation?.status === OperationStatus.RUNNING &&
      operation.tabId !== this.#tabId &&
      (await isTabAlive(operation.tabId))
    );
  }

  /** Profiles a new operation of this kind would act on: the ones checked in its list. */
  selected(kind) {
    return this.#state.relations()[LIST_OF_KIND[kind]].filter((person) => person.checked);
  }

  /** Why an operation of this kind cannot start now, or null when it can. */
  blocker(kind) {
    if (this.#running || isOperationActive(this.#state.operation)) return TEXT.operationAlreadyActive;
    if (this.#loader.running) return TEXT.waitForLists;
    const { ready, problem } = this.#state.readiness();
    if (!ready) return TEXT.listsProblem[problem];
    if (!this.selected(kind).length) return TEXT.nothingSelected;
    return null;
  }

  // ───────────────────────────── actions ─────────────────────────────

  /**
   * Starts an operation on the profiles checked in its list, after a confirmation.
   * @param {string} kind OperationKind
   * @param {{ quick?: boolean }} [options] quick: started from "Seguir todos" on the dashboard
   */
  async start(kind, { quick = false } = {}) {
    const blocker = this.blocker(kind);
    if (blocker) {
      this.#report(blocker);
      if (isOperationActive(this.#state.operation)) this.#ui.showView("run");
      else if (!this.#state.readiness().ready) this.#ui.showView("lists");
      return false;
    }

    const all = this.#state.relations()[LIST_OF_KIND[kind]];
    const targets = all.filter((person) => person.checked);
    const { fetchedAt } = this.#state.readiness();
    const settings = this.#state.settings;
    const details = {
      count: targets.length,
      ignored: all.length - targets.length,
      duration: formatDuration(estimateDuration(targets.length, settings, this.#state.actionLog)),
      freshness: formatRelative(fetchedAt),
      stale: Date.now() - fetchedAt > Timing.LISTS_STALE_MS,
      quick,
    };
    if (!(await this.#ui.confirm(TEXT.confirmStart(kind, details)))) return false;
    if (!(await this.#confirmAfterBlock())) return false;
    if (this.#running || isOperationActive(this.#state.operation) || this.#loader.running) return false; // changed meanwhile

    const operation = createOperation({
      kind,
      name: TEXT.operationName(kind, formatDateTime(Date.now())),
      ownerId: getViewerId(),
      targets,
      settings,
      tabId: this.#tabId,
    });
    appendLog(operation, LogLevel.INFO, TEXT.logStarted(kind, targets.length, details.ignored));
    log(`nova operação “${operation.name}”: ${targets.length} perfis`);
    this.#report(TEXT.started(kind, targets.length));
    this.#ui.showView("run");
    await this.#begin(operation);
    return true;
  }

  async pause(reason = TEXT.pausedByUser) {
    this.#control.stop();
    if (this.#running && this.#operation) {
      if (this.#operation.status === OperationStatus.RUNNING) {
        pauseOperation(this.#operation, reason);
        appendLog(this.#operation, LogLevel.WARN, reason);
        await this.#save();
      }
      return;
    }
    const operation = this.#state.operation;
    if (operation?.status !== OperationStatus.RUNNING) return;
    if (await this.#relayIfElsewhere(operation, OperationCommand.PAUSE)) return;
    const paused = pauseOperation(structuredClone(operation), reason);
    appendLog(paused, LogLevel.WARN, reason);
    await this.#state.saveOperation(paused);
    this.#report(TEXT.paused);
  }

  /** Continues a paused operation in this tab. */
  async resume() {
    if (this.#running) return false;
    const operation = this.#state.operation;
    if (!isOperationActive(operation)) return false;
    if (await this.isRunningElsewhere(operation)) {
      this.#report(TEXT.runningElsewhere);
      return false;
    }
    if (getViewerId() !== operation.ownerId) {
      this.#report(TEXT.accountChanged);
      return false;
    }
    if (!(await this.#confirmAfterBlock())) return false;
    const current = this.#state.operation;
    if (this.#running || !isOperationActive(current)) return false;
    const copy = structuredClone(current);
    appendLog(copy, LogLevel.INFO, TEXT.logResumed);
    this.#report(TEXT.resumed);
    log(`continuando “${copy.name}”`);
    await this.#begin(copy);
    return true;
  }

  async cancel({ ask = true } = {}) {
    const target = this.#running ? this.#operation : this.#state.operation;
    if (!isOperationActive(target)) return false;
    if (ask && !(await this.#ui.confirm(TEXT.confirmCancel))) return false;
    this.#control.stop();
    if (this.#running && this.#operation) {
      cancelOperation(this.#operation); // the run loop ends and archives it
      appendLog(this.#operation, LogLevel.WARN, TEXT.logCancelled);
      await this.#save();
      return true;
    }
    const operation = this.#state.operation;
    if (!isOperationActive(operation)) return false;
    if (await this.#relayIfElsewhere(operation, OperationCommand.CANCEL)) return true;
    const cancelled = cancelOperation(structuredClone(operation));
    appendLog(cancelled, LogLevel.WARN, TEXT.logCancelled);
    await this.#state.saveOperation(cancelled);
    await this.#state.archiveOperation(cancelled);
    this.#report(TEXT.cancelled(operationStats(cancelled)));
    return true;
  }

  /** Takes a pending profile out of the active operation. */
  async removeTarget(id) {
    if (this.#running && this.#operation) {
      if (this.#removeFrom(this.#operation, id)) await this.#save();
      return;
    }
    const operation = this.#state.operation;
    if (!isOperationActive(operation)) return;
    if (await this.#relayIfElsewhere(operation, OperationCommand.REMOVE_TARGET, { id })) return;
    const copy = structuredClone(operation);
    if (this.#removeFrom(copy, id)) await this.#state.saveOperation(copy);
  }

  /** Starts a new operation, of the same kind, with the profiles that failed in the last one. */
  async retryFailed() {
    const operation = this.#state.operation;
    if (!operation || isOperationActive(operation) || this.#running) return false;
    const failed = operation.targets.filter((target) => target.status === TargetStatus.FAILED);
    if (!failed.length) return false;
    if (getViewerId() !== operation.ownerId) {
      this.#report(TEXT.accountChanged);
      return false;
    }
    if (!(await this.#ui.confirm(TEXT.confirmRetry(operation.kind, failed.length)))) return false;
    if (!(await this.#confirmAfterBlock())) return false;
    if (this.#running || isOperationActive(this.#state.operation)) return false;

    const retry = createOperation({
      kind: operation.kind,
      name: TEXT.retryName(operation.name),
      ownerId: operation.ownerId,
      targets: failed,
      settings: this.#state.settings,
      tabId: this.#tabId,
    });
    appendLog(retry, LogLevel.INFO, TEXT.logStarted(retry.kind, failed.length, 0));
    this.#report(TEXT.started(retry.kind, failed.length));
    await this.#begin(retry);
    return true;
  }

  /** Clears a finished operation from the "Execução" tab (it stays in the history). */
  async dismiss() {
    if (!this.#running && !isOperationActive(this.#state.operation)) await this.#state.clearOperation();
  }

  /** Commands from the popup or from another tab. */
  async handleCommand(command, payload) {
    switch (command) {
      case OperationCommand.PAUSE:
        await this.pause();
        break;
      case OperationCommand.RESUME:
        this.#ui.open();
        this.#ui.showView("run");
        void this.resume(); // runs for as long as the operation lasts: do not hold the reply
        break;
      case OperationCommand.CANCEL:
        await this.cancel({ ask: false });
        break;
      case OperationCommand.REMOVE_TARGET:
        if (payload?.id) await this.removeTarget(String(payload.id));
        break;
      default:
        break;
    }
  }

  // ───────────────────────────── the run loop ─────────────────────────────

  async #begin(operation) {
    Object.assign(operation, { status: OperationStatus.RUNNING, tabId: this.#tabId, pausedReason: null });
    this.#operation = operation;
    await this.#run();
  }

  async #run() {
    const operation = this.#operation;
    const control = this.#control;
    control.reset();
    this.#running = true;
    operation.startedAt ??= Date.now();
    this.#setPhase(Phase.STARTING);
    await this.#save();
    const { done, pending } = operationStats(operation);
    log(`executando “${operation.name}”: ${done} concluídas, ${pending} pendentes`);

    let consecutiveErrors = 0;
    let notApplied = 0;
    let stopReason = null;
    try {
      while (!control.stopped) {
        const target = operation.targets.find(isPending);
        if (!target) break;
        if (!(await this.#waitForLimits())) break;

        if (getViewerId() !== operation.ownerId) {
          this.#stopWith(TEXT.accountChanged);
          await this.#save();
          break;
        }

        const { result, code, sent = false } = await this.#process(target);
        if (result === Result.STOPPED) break;
        if (result === Result.RESTRICTED) {
          await this.#restrict(code);
          break;
        }
        notApplied = result === Result.NOT_APPLIED ? notApplied + 1 : 0;
        if (notApplied >= Limits.NOT_APPLIED_BEFORE_PAUSE) {
          await this.#restrict(NOT_APPLIED_CODE);
          break;
        }
        consecutiveErrors = result === Result.ERROR ? consecutiveErrors + 1 : 0;
        await this.#save();

        if (consecutiveErrors >= Limits.CONSECUTIVE_ERRORS_BEFORE_PAUSE) {
          stopReason = TEXT.tooManyErrors;
          break;
        }
        if (control.stopped || !operation.targets.some(isPending)) break;
        await this.#waitAfter(result, sent);
      }
    } catch (error) {
      log("erro inesperado:", error.stack || error.message);
      stopReason = TEXT.unexpectedError(error.message);
    }
    await this.#finish(stopReason);
  }

  /**
   * One profile: fresh check, then the action. Never throws: failures become a {@link Result}.
   * @returns {Promise<{ result: string, code?: string, sent?: boolean }>} sent: the action reached Instagram
   */
  async #process(target) {
    const kind = this.#operation.kind;
    const username = target.username;
    let sent = false;
    try {
      this.#setPhase(Phase.VERIFYING, username);
      await this.#save();
      this.#report(TEXT.phase.verifying(username), { quiet: true });

      const before = this.#withKnownRequest(target, await getFriendship(target.id, target.username));
      await this.#state.updateRelationship(target, {
        following: before.following,
        followedBy: before.followedBy,
        requested: before.outgoingRequest && !before.following,
      });
      const skip = skipReason(kind, before);
      if (skip) {
        this.#settle(target, TargetStatus.SKIPPED, { note: TEXT.skipReason[skip] });
        this.#log(LogLevel.SKIP, TEXT.logSkipped(username, TEXT.skipReason[skip]));
        return { result: Result.SKIPPED };
      }
      if (this.#control.stopped) return { result: Result.STOPPED }; // paused while checking: nothing was sent

      this.#setPhase(Phase.ACTING, username);
      await this.#save();
      this.#report(TEXT.phase.acting[kind](username), { quiet: true });
      const now = Date.now();
      sent = true;
      let answer;
      try {
        answer = kind === OperationKind.UNFOLLOW ? await unfollow(target.id) : await follow(target.id);
      } finally {
        await this.#state.recordAction(now); // sent: it counts toward the limits whatever Instagram answered
      }
      const after = answer ?? this.#withKnownRequest(target, await getFriendship(target.id, target.username));
      await this.#state.updateRelationship(
        target,
        kind === OperationKind.UNFOLLOW
          ? { following: after.following }
          : { following: after.following, requested: after.outgoingRequest && !after.following },
      );

      if (!isApplied(kind, after)) {
        this.#settle(target, TargetStatus.FAILED, { note: TEXT.notApplied, at: now });
        this.#log(LogLevel.ERROR, TEXT.logFailed(username, TEXT.notApplied));
        return { result: Result.NOT_APPLIED };
      }
      let result = TargetResult.UNFOLLOWED;
      if (kind === OperationKind.FOLLOW) result = after.following ? TargetResult.FOLLOWED : TargetResult.REQUESTED;
      this.#settle(target, TargetStatus.DONE, { result, note: null, at: now });
      this.#log(LogLevel.OK, TEXT.logDone[result](username));
      this.#report(TEXT.logDone[result](username), { quiet: true });
      return { result: Result.DONE };
    } catch (caught) {
      if (!(caught instanceof InstagramError)) log("erro inesperado em", username, caught.stack || caught.message);
      const error = caught instanceof InstagramError ? caught : new InstagramError(ErrorCode.FAILED, caught.message);
      const reason = TEXT.errorText(error);

      if (error.restriction) {
        // The profile stays pending: it is checked again before any action when the operation continues.
        this.#log(LogLevel.WARN, TEXT.logRestricted(username, reason));
        return { result: Result.RESTRICTED, code: error.code };
      }
      if (error.code === ErrorCode.NOT_FOUND) {
        this.#settle(target, TargetStatus.FAILED, { note: reason });
        this.#log(LogLevel.ERROR, TEXT.logFailed(username, reason));
        return { result: Result.REJECTED, sent };
      }
      target.tries = (target.tries ?? 0) + 1;
      target.note = reason;
      if (target.tries >= Limits.TRIES_PER_TARGET) this.#settle(target, TargetStatus.FAILED, { note: reason });
      this.#log(LogLevel.ERROR, TEXT.logFailed(username, reason));
      return { result: Result.ERROR, sent };
    }
  }

  /** Pauses because Instagram is limiting the account, and remembers it for the next 24 hours. */
  async #restrict(code) {
    const operation = this.#operation;
    operation.blockedAt = Date.now();
    await this.#state.recordBlock(operation.blockedAt, code);
    if (operation.status === OperationStatus.RUNNING) this.#stopWith(TEXT.restrictionPause[code]);
    await this.#save();
    this.#report(TEXT.restrictionPause[code]);
  }

  /** Pauses the running operation with a reason (the loop ends right after). */
  #stopWith(reason) {
    pauseOperation(this.#operation, reason);
    appendLog(this.#operation, LogLevel.WARN, reason);
    this.#control.stop();
  }

  /** Waits while the hourly or daily limit is reached. Returns false if stopped. */
  async #waitForLimits() {
    for (;;) {
      if (this.#control.stopped) return false;
      const { waitMs, reason } = limitWait(this.#state.actionLog, this.#state.settings);
      if (!waitMs) return true;
      const phase = reason === LimitReason.DAILY ? Phase.DAILY_LIMIT : Phase.HOURLY_LIMIT;
      this.#setPhase(phase, null, Date.now() + waitMs);
      await this.#save();
      log(`limite (${reason}) atingido; esperando ${formatDuration(waitMs)}`);
      await this.#control.countdown(waitMs, (seconds) =>
        this.#report(TEXT.phase[phase](formatCountdown(seconds)), { quiet: true }),
      );
    }
  }

  /**
   * Random interval after an action; shorter after a skip (only a read was made) or a failure
   * before the action was sent. An action that reached Instagram always gets the full interval.
   */
  async #waitAfter(result, sent) {
    const { minDelayS, maxDelayS } = this.#state.settings;
    let ms = randomBetween(minDelayS, maxDelayS) * 1000;
    if (result === Result.SKIPPED) ms = randomBetween(...Timing.AFTER_SKIP_MS);
    else if ((result === Result.ERROR || result === Result.REJECTED) && !sent) ms = Timing.AFTER_FAILURE_MS;
    this.#setPhase(Phase.INTERVAL, null, Date.now() + ms);
    await this.#save();
    await this.#control.countdown(ms, (seconds) =>
      this.#report(TEXT.phase.interval(formatCountdown(seconds)), { quiet: true }),
    );
  }

  async #finish(stopReason) {
    const operation = this.#operation;
    if (operation.status === OperationStatus.RUNNING) {
      if (operation.targets.some(isPending)) {
        pauseOperation(operation, stopReason ?? TEXT.pausedByUser);
        appendLog(operation, LogLevel.WARN, operation.pausedReason);
      } else {
        completeOperation(operation);
        appendLog(operation, LogLevel.INFO, TEXT.finished(operation.kind, operationStats(operation)));
      }
      await this.#save();
    }
    if (operation.status === OperationStatus.DONE || operation.status === OperationStatus.CANCELLED) {
      await this.#state.archiveOperation(operation);
    }

    const stats = operationStats(operation);
    if (operation.status === OperationStatus.DONE) this.#report(TEXT.finished(operation.kind, stats));
    else if (operation.status === OperationStatus.CANCELLED) this.#report(TEXT.cancelled(stats));
    else this.#report(operation.pausedReason ?? TEXT.paused);
    this.#running = false;
    this.#operation = null;
  }

  // ───────────────────────────── page reloads ─────────────────────────────

  /** An operation left "running" by a tab that no longer exists is paused. */
  async #releaseOrphan() {
    const operation = this.#state.operation;
    if (operation?.status !== OperationStatus.RUNNING || operation.tabId === this.#tabId) return;
    if (await isTabAlive(operation.tabId)) return;
    log("a aba que executava a operação foi fechada; operação pausada");
    const paused = pauseOperation(structuredClone(operation), TEXT.tabClosedPause);
    appendLog(paused, LogLevel.WARN, TEXT.tabClosedPause);
    await this.#state.saveOperation(paused);
  }

  async #resumeAfterReload() {
    const saved = this.#state.operation;
    if (saved?.status !== OperationStatus.RUNNING || saved.tabId !== this.#tabId) return;
    const pauseSaved = async (reason) => {
      const paused = pauseOperation(structuredClone(saved), reason);
      appendLog(paused, LogLevel.WARN, reason);
      await this.#state.saveOperation(paused);
    };
    if (Date.now() - (saved.updatedAt ?? 0) > Limits.RUN_MAX_AGE_MS) {
      await pauseSaved(TEXT.stalePause);
      return;
    }
    if (getViewerId() !== saved.ownerId) {
      await pauseSaved(TEXT.accountChanged);
      return;
    }

    const control = this.#control;
    control.reset();
    this.#ui.open();
    this.#ui.showView("run");
    const { done } = operationStats(saved);
    log(`página carregou de novo; retomando “${saved.name}” (${done} concluídas até agora)`);
    for (let seconds = Timing.RESUME_COUNTDOWN_S; seconds > 0 && !control.stopped; seconds--) {
      this.#report(TEXT.resumeCountdown(seconds, done), { quiet: true });
      await sleep(1000);
    }
    const current = this.#state.operation;
    if (control.stopped || current?.status !== OperationStatus.RUNNING || current.tabId !== this.#tabId) return;
    this.#operation = structuredClone(current);
    await this.#run();
  }

  // ───────────────────────────── helpers ─────────────────────────────

  /** After a restriction in the last 24 hours, starting or continuing needs an explicit yes. */
  async #confirmAfterBlock() {
    if (!this.#state.recentlyBlocked()) return true;
    const { lastBlockAt, reason } = this.#state.guard;
    return this.#ui.confirm(TEXT.confirmAfterBlock(formatRelative(lastBlockAt), reason));
  }

  #removeFrom(operation, id) {
    const target = operation.targets.find((entry) => entry.id === id);
    if (!removeTarget(operation, id)) return false;
    appendLog(operation, LogLevel.INFO, TEXT.logRemoved(target.username));
    return true;
  }

  async #relayIfElsewhere(operation, command, payload = null) {
    if (operation.status !== OperationStatus.RUNNING || operation.tabId === this.#tabId || operation.tabId === null) {
      return false;
    }
    const response = await relayCommand(operation.tabId, command, payload);
    return response?.handled === true;
  }

  /**
   * A status read from the lists cannot tell a pending follow request (outgoingRequest is null):
   * the request this extension remembers sending stands in for it.
   */
  #withKnownRequest(target, friendship) {
    if (friendship.outgoingRequest !== null) return friendship;
    const remembered = Object.hasOwn(this.#state.requested ?? {}, target.id);
    return { ...friendship, outgoingRequest: remembered && !friendship.following };
  }

  #settle(target, status, patch = {}) {
    Object.assign(target, { status, at: Date.now(), ...patch });
  }

  #setPhase(phase, current = null, nextAt = null) {
    if (this.#operation.status !== OperationStatus.RUNNING) return;
    Object.assign(this.#operation, { phase, current, nextAt });
  }

  #log(level, text) {
    appendLog(this.#operation, level, text);
    log(text);
  }

  #save() {
    return this.#state.saveOperation(this.#operation);
  }

  #report(text, { quiet = false } = {}) {
    this.#ui.setStatus(text);
    if (!quiet) log(text);
  }
}

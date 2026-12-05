import { OperationStatus, operationStats, Phase, TargetStatus } from "../../shared/operation.js";
import { formatCountdown, formatTime } from "../core/utils.js";
import { TEXT } from "./texts.js";

/** Badge variant (components.css) of each operation status. */
export const STATUS_VARIANT = Object.freeze({
  [OperationStatus.RUNNING]: "running",
  [OperationStatus.PAUSED]: "paused",
  [OperationStatus.DONE]: "done",
  [OperationStatus.CANCELLED]: "cancelled",
});

export const TARGET_ICON = Object.freeze({
  [TargetStatus.PENDING]: "•",
  [TargetStatus.DONE]: "✓",
  [TargetStatus.SKIPPED]: "↷",
  [TargetStatus.FAILED]: "✕",
  [TargetStatus.REMOVED]: "–",
  [TargetStatus.CANCELLED]: "–",
});

/** One line saying what the operation is doing now (with a live countdown). */
export function activityText(operation, now = Date.now()) {
  if (!operation) return "";
  if (operation.status === OperationStatus.PAUSED) return operation.pausedReason ?? TEXT.paused;
  if (operation.status === OperationStatus.DONE) return TEXT.finished(operation.kind, operationStats(operation));
  if (operation.status === OperationStatus.CANCELLED) return TEXT.cancelled(operationStats(operation));

  const clock = formatCountdown(operation.nextAt ? Math.max(0, Math.ceil((operation.nextAt - now) / 1000)) : 0);
  switch (operation.phase) {
    case Phase.VERIFYING:
      return TEXT.phase.verifying(operation.current);
    case Phase.ACTING:
      return TEXT.phase.acting[operation.kind](operation.current);
    case Phase.INTERVAL:
      return TEXT.phase.interval(clock);
    case Phase.HOURLY_LIMIT:
      return TEXT.phase.hourly(clock);
    case Phase.DAILY_LIMIT:
      return TEXT.phase.daily(clock);
    default:
      return TEXT.phase.starting;
  }
}

/** What happened to one profile of the operation. */
export function targetDetail(target) {
  switch (target.status) {
    case TargetStatus.DONE:
      return `${TEXT.result[target.result] ?? TEXT.targetStatus.done} às ${formatTime(target.at)}`;
    case TargetStatus.SKIPPED:
    case TargetStatus.FAILED:
      return target.note ? `${TEXT.targetStatus[target.status]}: ${target.note}` : TEXT.targetStatus[target.status];
    case TargetStatus.PENDING:
      return target.note ? `${TEXT.targetStatus.pending} (última tentativa: ${target.note})` : TEXT.targetStatus.pending;
    default:
      return TEXT.targetStatus[target.status] ?? target.status;
  }
}

import { PaceRules } from "../core/config.js";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

export const LimitReason = Object.freeze({ HOURLY: "hourly", DAILY: "daily" });

/** Action timestamps of the last 24 hours, oldest first. Follows and unfollows count together. */
export const recentActions = (actionLog, now = Date.now()) =>
  (actionLog ?? []).filter((time) => time > now - DAY).sort((a, b) => a - b);

/**
 * How long to wait before the next action so that neither the hourly nor the daily limit is passed.
 * @param {number[]} actionLog timestamps of actions
 * @param {{ hourlyLimit: number, dailyLimit: number }} settings
 * @returns {{ waitMs: number, reason: string|null }}
 */
export function limitWait(actionLog, { hourlyLimit, dailyLimit }, now = Date.now()) {
  const lastDay = recentActions(actionLog, now);
  const lastHour = lastDay.filter((time) => time > now - HOUR);
  let waitMs = 0;
  let reason = null;
  if (lastDay.length >= dailyLimit) {
    waitMs = lastDay[lastDay.length - dailyLimit] + DAY - now;
    reason = LimitReason.DAILY;
  }
  if (lastHour.length >= hourlyLimit) {
    const hourlyWait = lastHour[lastHour.length - hourlyLimit] + HOUR - now;
    if (hourlyWait > waitMs) {
      waitMs = hourlyWait;
      reason = LimitReason.HOURLY;
    }
  }
  return waitMs > 0 ? { waitMs, reason } : { waitMs: 0, reason: null };
}

/**
 * Estimated time to act on `count` profiles with these settings, limits included.
 * @returns {number} milliseconds
 */
export function estimateDuration(count, settings, actionLog, now = Date.now()) {
  const averageDelay = ((settings.minDelayS + settings.maxDelayS) / 2) * 1000;
  let actions = recentActions(actionLog, now);
  let time = now;
  for (let i = 0; i < count; i++) {
    actions = actions.filter((at) => at > time - DAY);
    time += limitWait(actions, settings, time).waitMs + PaceRules.ESTIMATED_ACTION_MS;
    actions.push(time);
    if (i < count - 1) time += averageDelay;
  }
  return time - now;
}

/** Most actions per hour the settings allow (the interval or the hourly limit, whichever is lower). */
export function actionsPerHour({ minDelayS, maxDelayS, hourlyLimit }) {
  const average = (minDelayS + maxDelayS) / 2 + PaceRules.ESTIMATED_ACTION_MS / 1000;
  return Math.min(hourlyLimit, Math.floor(3600 / average));
}

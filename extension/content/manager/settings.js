import { PaceRules } from "../core/config.js";
import { clamp } from "../core/utils.js";

/**
 * @typedef {Object} PaceSettings
 * @property {number} minDelayS   shortest wait between two actions
 * @property {number} maxDelayS   longest wait (each wait is random between the two)
 * @property {number} hourlyLimit actions in any 60-minute window
 * @property {number} dailyLimit  actions in any 24-hour window
 */

/** Conservative defaults: Instagram does not publish its limits. */
export const DEFAULT_SETTINGS = Object.freeze({
  minDelayS: 30,
  maxDelayS: 60,
  hourlyLimit: 25,
  dailyLimit: 120,
});

const integer = (value, fallback) => {
  if (value === null || value === undefined || value === "") return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? Math.round(number) : fallback;
};

/** Fills gaps with defaults and keeps every value inside {@link PaceRules}. @returns {PaceSettings} */
export function normalizeSettings(raw = {}) {
  const minDelayS = clamp(integer(raw.minDelayS, DEFAULT_SETTINGS.minDelayS), PaceRules.MIN_DELAY_S, PaceRules.MAX_DELAY_S);
  return {
    minDelayS,
    maxDelayS: clamp(integer(raw.maxDelayS, DEFAULT_SETTINGS.maxDelayS), minDelayS, PaceRules.MAX_DELAY_S),
    hourlyLimit: clamp(
      integer(raw.hourlyLimit, DEFAULT_SETTINGS.hourlyLimit),
      PaceRules.MIN_HOURLY_LIMIT,
      PaceRules.MAX_HOURLY_LIMIT,
    ),
    dailyLimit: clamp(
      integer(raw.dailyLimit, DEFAULT_SETTINGS.dailyLimit),
      PaceRules.MIN_DAILY_LIMIT,
      PaceRules.MAX_DAILY_LIMIT,
    ),
  };
}

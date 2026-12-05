/** Central configuration: element ids, limits, pace rules and timings. */

export { HOME_URL, StorageKey } from "../../shared/constants.js";

export const ROOT_ELEMENT_ID = "igfm-root";

export const Limits = Object.freeze({
  LOG_ENTRIES: 400,
  /** Attempts per profile before it is marked as failed (only for errors that may be temporary). */
  TRIES_PER_TARGET: 2,
  /** Errors in a row (connection, unexpected answers) before the operation pauses. */
  CONSECUTIVE_ERRORS_BEFORE_PAUSE: 3,
  /** Actions in a row that Instagram accepted but did not apply (a silent block) before the operation pauses. */
  NOT_APPLIED_BEFORE_PAUSE: 2,
  /** A running operation older than this is not resumed automatically after a reload. */
  RUN_MAX_AGE_MS: 48 * 60 * 60 * 1000,
  HISTORY_ENTRIES: 20,
  /** Rows rendered at once in long lists ("Mostrar mais" renders the next batch). */
  LIST_BATCH: 150,
  /** Log lines shown in the "Registro" card. */
  LOG_VISIBLE: 200,
  /** Follow requests sent to private profiles are remembered for this long. */
  REQUEST_MAX_AGE_MS: 30 * 24 * 60 * 60 * 1000,
});

/**
 * Bounds for the pace of actions. Instagram does not publish its limits; these bounds keep
 * the pace close to what a person clicking by hand could do.
 */
export const PaceRules = Object.freeze({
  MIN_DELAY_S: 15,
  MAX_DELAY_S: 900,
  MIN_HOURLY_LIMIT: 1,
  MAX_HOURLY_LIMIT: 60,
  MIN_DAILY_LIMIT: 1,
  MAX_DAILY_LIMIT: 200,
  /** After a restriction from Instagram, starting again within this period asks for confirmation. */
  BLOCK_COOLDOWN_MS: 24 * 60 * 60 * 1000,
  /** Rough time of the fresh check plus the action, used for estimates. */
  ESTIMATED_ACTION_MS: 3_000,
});

export const Timing = Object.freeze({
  RESUME_COUNTDOWN_S: 5,
  /** Wait after a failed attempt before the next profile. */
  AFTER_FAILURE_MS: 15_000,
  /** Random wait after a profile skipped by the fresh check (only a read was made). */
  AFTER_SKIP_MS: Object.freeze([3_000, 6_000]),
  /** Random pause between pages when loading followers/following. */
  LIST_PAGE_DELAY_MS: Object.freeze([1_500, 3_500]),
  /** Lists older than this get a warning before an operation starts. */
  LISTS_STALE_MS: 6 * 60 * 60 * 1000,
});

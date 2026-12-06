/**
 * Calls to the endpoints instagram.com itself uses for the followers and following lists,
 * the relationship with a profile, and the Follow / Following buttons.
 *
 * There is no official API for any of this: Meta's Instagram Platform only exposes follower
 * counts and has no way to list followers or to follow and unfollow. So, like the Instagram
 * website, these requests run inside the Instagram tab with the user's own session, one at a
 * time. They are internal endpoints and may change without notice: everything that depends
 * on them lives in this file.
 */
import { log } from "../core/logger.js";

/** Public id of the Instagram web app, sent by instagram.com in the same header. */
const WEB_APP_ID = "936619743392459";
/**
 * Sent by instagram.com in X-ASBD-ID. Without the current value some friendships endpoints
 * answer with an HTML page (HTTP 200) instead of JSON.
 */
const ASBD_ID = "359341";
/** Where the Following button sits, sent with follow and unfollow like the profile page does. */
const NAV_CHAIN = "PolarisProfilePostsTabRoot:profilePage:1:via_cold_start";
const WWW_CLAIM_KEY = "www-claim-v2";
/** Random id for this page load, in the shape the web app sends in X-Web-Session-ID. */
const WEB_SESSION_ID = Array.from({ length: 3 }, () => Math.random().toString(36).slice(2, 8).padEnd(6, "0")).join(":");
const PAGE_SIZE = 50;
/** Page size of the web app itself, used if the larger page is refused. */
const FALLBACK_PAGE_SIZE = 12;

let pageSize = PAGE_SIZE;

export const FriendshipKind = Object.freeze({ FOLLOWERS: "followers", FOLLOWING: "following" });

export const ErrorCode = Object.freeze({
  /** "Please wait a few minutes before you try again" / HTTP 429. */
  RATE_LIMITED: "rate-limited",
  /** "Try Again Later" (feedback_required): Instagram blocked this kind of action for a while. */
  ACTION_BLOCKED: "action-blocked",
  /** Instagram wants the user to confirm their identity (checkpoint / challenge). Never automated. */
  CHECKPOINT: "checkpoint",
  LOGIN_REQUIRED: "login-required",
  /** The profile no longer exists (or is not visible to this account). */
  NOT_FOUND: "not-found",
  NETWORK: "network",
  /** Any other unexpected answer. */
  FAILED: "failed",
});

/** Codes that mean Instagram is limiting the account (or the session ended): the next calls would fail too. */
const RESTRICTIONS = new Set([
  ErrorCode.RATE_LIMITED,
  ErrorCode.ACTION_BLOCKED,
  ErrorCode.CHECKPOINT,
  ErrorCode.LOGIN_REQUIRED,
]);

export class InstagramError extends Error {
  /**
   * @param {string} code one of ErrorCode @param {string} message
   * @param {{ status?: number, notJson?: boolean }} [details] notJson: Instagram answered with something else (a web page)
   */
  constructor(code, message, { status = 0, notJson = false } = {}) {
    super(message);
    this.name = "InstagramError";
    this.code = code;
    this.status = status;
    this.notJson = notJson;
  }

  get restriction() {
    return RESTRICTIONS.has(this.code);
  }
}

/**
 * Turns an answer from Instagram into an ErrorCode, or null when it is a success. Pure, so it is unit tested.
 * The order matters: Instagram sends "please wait" with HTTP 401 and require_login, and "Try Again Later" with 400.
 *
 * @param {{ status: number, url?: string, redirected?: boolean }} response
 * @param {object|null} body the parsed JSON, or null when the answer was not JSON
 * @returns {string|null}
 */
export function classifyResponse({ status, url = "", redirected = false }, body) {
  const message = String(body?.message ?? "");
  const text = [message, body?.feedback_title, body?.feedback_message, body?.errorSummary, body?.errorDescription]
    .filter(Boolean)
    .join(" ");

  if (/checkpoint|challenge/i.test(message) || body?.checkpoint_url || body?.challenge || (redirected && /\/challenge\//.test(url))) {
    return ErrorCode.CHECKPOINT;
  }
  if (body?.spam === true || /feedback_required|action blocked|try again later|tente novamente mais tarde/i.test(text)) {
    return ErrorCode.ACTION_BLOCKED;
  }
  if (status === 429 || /wait a few minutes|aguarde alguns minutos|rate.?limit/i.test(text)) return ErrorCode.RATE_LIMITED;
  if (status === 401 || body?.require_login || /login_required/i.test(message) || (redirected && /\/accounts\/login/.test(url))) {
    return ErrorCode.LOGIN_REQUIRED;
  }
  if (status === 404 || /user not found|usu[aá]rio n[aã]o encontrado/i.test(message)) return ErrorCode.NOT_FOUND;
  // Facebook-style refusals ({ error: 1357004, errorSummary: "…" }) come with HTTP 200.
  const refused = Boolean(body?.error) || (Array.isArray(body?.errors) && body.errors.length > 0);
  if (status >= 200 && status < 300 && body && body.status !== "fail" && !refused) return null;
  return ErrorCode.FAILED;
}

/**
 * Reads an answer from Instagram as JSON. Some answers start with Facebook's "for (;;);" guard.
 * Pure, so it is unit tested.
 * @param {string} text
 * @returns {object|null} null when the text is not a JSON object
 */
export function parseJson(text) {
  const json = String(text ?? "").replace(/^\s*for\s*\(\s*;\s*;\s*\)\s*;/, "");
  try {
    const value = JSON.parse(json);
    return value && typeof value === "object" ? value : null;
  } catch {
    return null;
  }
}

/**
 * The fb_dtsg token and the client revision written in an instagram.com page. Pure, so it is unit tested.
 * @param {string} html
 * @returns {{ dtsg: string|null, revision: string|null }}
 */
export function findWebTokens(html) {
  const text = String(html ?? "");
  const dtsg =
    text.match(/"DTSGInitialData",\[\],\{"token":"([^"]+)"/)?.[1] ??
    text.match(/"DTSGInitData",\[\],\{"token":"([^"]+)"/)?.[1] ??
    text.match(/"dtsg":\{"token":"([^"]+)"/)?.[1] ??
    null;
  const revision = text.match(/"client_revision":(\d+)/)?.[1] ?? null;
  return { dtsg, revision };
}

/** "2" and the sum of the character codes of fb_dtsg, as the web app computes it. */
export function jazoest(token) {
  let sum = 0;
  for (let index = 0; index < token.length; index++) sum += token.charCodeAt(index);
  return `2${sum}`;
}

/** @type {{ dtsg: string|null, revision: string|null }|null} */
let webTokens = null;
/** Set after Instagram refuses an action: the tokens written in the page may be stale. */
let pageTokensStale = false;

/**
 * The tokens the web app sends with follow and unfollow: read from this page's inline scripts
 * (a content script cannot reach the page's own modules), or from a fresh copy of the home page.
 */
async function getWebTokens() {
  if (webTokens) return webTokens;
  if (!pageTokensStale) {
    const fromPage = findWebTokens(Array.from(document.scripts, (script) => script.textContent).join("\n"));
    if (fromPage.dtsg) return (webTokens = fromPage);
  }
  let fromServer = { dtsg: null, revision: null };
  try {
    const response = await fetch("/", { credentials: "include" });
    fromServer = findWebTokens(await response.text());
  } catch {
    // offline: the action itself will report it
  }
  if (!fromServer.dtsg) log("token fb_dtsg não encontrado na página; a ação vai sem ele");
  return (webTokens = fromServer);
}

function forgetWebTokens() {
  webTokens = null;
  pageTokensStale = true;
}

function readCookie(name) {
  const entry = document.cookie.split("; ").find((part) => part.startsWith(`${name}=`));
  return entry ? decodeURIComponent(entry.slice(name.length + 1)) : null;
}

/** Numeric id of the logged-in account, or null when logged out. */
export const getViewerId = () => readCookie("ds_user_id");

function headers() {
  let claim = "0";
  try {
    claim = sessionStorage.getItem(WWW_CLAIM_KEY) ?? "0";
  } catch {
    // storage blocked: "0" is accepted
  }
  return {
    Accept: "*/*",
    "X-IG-App-ID": WEB_APP_ID,
    "X-ASBD-ID": ASBD_ID,
    "X-Web-Session-ID": WEB_SESSION_ID,
    "X-Requested-With": "XMLHttpRequest",
    "X-CSRFToken": readCookie("csrftoken") ?? "",
    "X-IG-WWW-Claim": claim,
  };
}

/** Keeps the claim Instagram hands out, as the web app does, for the next requests. */
function rememberWwwClaim(response) {
  const claim = response.headers?.get?.("x-ig-set-www-claim");
  if (!claim) return;
  try {
    sessionStorage.setItem(WWW_CLAIM_KEY, claim);
  } catch {
    // storage blocked: the old claim still works for a while
  }
}

const STEP_NAMES = Object.freeze({
  show: "conferência",
  create: "seguir",
  destroy: "deixar de seguir",
  followers: "lista de seguidores",
  following: "lista de seguindo",
});

/** Which call failed and what came back, short enough for the log. */
function describeFailure(path, response, body) {
  const endpoint = path.match(/\/friendships\/(?:\d+\/)?([a-z_]+)/)?.[1] ?? path;
  const type = (response.headers?.get?.("content-type") ?? "").split(";")[0].trim();
  const detail =
    body?.message ||
    body?.errorSummary ||
    body?.errorDescription ||
    (body ? `HTTP ${response.status}` : `HTTP ${response.status}, não veio JSON${type ? ` — ${type}` : ""}`);
  return `${STEP_NAMES[endpoint] ?? endpoint}: ${detail}`;
}

/**
 * One request to Instagram, with the session of the tab.
 * @param {string} path
 * @param {{ method?: string, form?: Record<string, string>|null, extraHeaders?: Record<string, string> }} [options]
 *   form: sent url-encoded (POST)
 */
async function request(path, { method = "GET", form = null, extraHeaders = {} } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: "include",
      headers: {
        ...headers(),
        ...(form ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
        ...extraHeaders,
      },
      body: form ? new URLSearchParams(form).toString() : undefined,
    });
  } catch {
    throw new InstagramError(ErrorCode.NETWORK, "sem conexão com o Instagram");
  }
  rememberWwwClaim(response);
  const text = await response.text().catch(() => "");
  const body = parseJson(text);
  const code = classifyResponse(response, body);
  if (code) {
    const message = describeFailure(path, response, body);
    if (!body) log(`${message}; início da resposta: “${text.replace(/\s+/g, " ").trim().slice(0, 160)}”`);
    throw new InstagramError(code, message, { status: response.status, notJson: !body });
  }
  return body;
}

/**
 * @typedef {Object} InstagramUser
 * @property {string} id
 * @property {string} username
 * @property {string} fullName
 * @property {string} picUrl
 * @property {boolean} isPrivate
 * @property {boolean} isVerified
 */

/** @returns {InstagramUser|null} */
export function toUser(raw) {
  const id = String(raw?.pk ?? raw?.pk_id ?? raw?.id ?? "");
  const username = String(raw?.username ?? "").toLowerCase();
  if (!id || !username) return null;
  return {
    id,
    username,
    fullName: String(raw.full_name ?? "").trim(),
    picUrl: typeof raw.profile_pic_url === "string" ? raw.profile_pic_url : "",
    isPrivate: Boolean(raw.is_private),
    isVerified: Boolean(raw.is_verified),
  };
}

/**
 * @typedef {Object} Friendship
 * @property {boolean} following        you follow them
 * @property {boolean} followedBy       they follow you
 * @property {boolean|null} outgoingRequest  you asked to follow a private profile and they have not answered
 *   (null: unknown, when the status was read from the lists)
 * @property {boolean} blocking         you blocked them
 */

/**
 * Reads a friendship status. A status without the fields an action depends on is refused:
 * acting on a guess could unfollow someone who follows you.
 * @param {object} raw
 * @param {string[]} required fields that must be present (Instagram's names)
 * @returns {Friendship}
 */
export function toFriendship(raw, required = ["following", "followed_by"]) {
  const missing = required.filter((field) => typeof raw?.[field] !== "boolean");
  if (missing.length) {
    throw new InstagramError(ErrorCode.FAILED, `resposta sem o status de amizade (${missing.join(", ")})`);
  }
  return {
    following: raw.following,
    followedBy: Boolean(raw.followed_by),
    outgoingRequest: Boolean(raw.outgoing_request),
    blocking: Boolean(raw.blocking),
  };
}

/**
 * One page of the followers or following list.
 * @param {"followers"|"following"} kind
 * @param {string} userId
 * @param {string|null} maxId cursor returned by the previous page
 * @returns {Promise<{ users: InstagramUser[], nextMaxId: string|null }>}
 */
export async function fetchFriendshipPage(kind, userId, maxId = null) {
  const load = (count) => {
    const params = new URLSearchParams({ count: String(count) });
    if (maxId) params.set("max_id", maxId);
    if (kind === FriendshipKind.FOLLOWERS) params.set("search_surface", "follow_list_page");
    return request(`/api/v1/friendships/${encodeURIComponent(userId)}/${kind}/?${params}`);
  };

  let data;
  try {
    data = await load(pageSize);
  } catch (error) {
    if (error.code !== ErrorCode.FAILED || error.status !== 400 || pageSize === FALLBACK_PAGE_SIZE) throw error;
    pageSize = FALLBACK_PAGE_SIZE;
    data = await load(pageSize);
  }

  if (!Array.isArray(data.users)) throw new InstagramError(ErrorCode.FAILED, "resposta sem a lista de perfis");
  return {
    users: data.users.map(toUser).filter(Boolean),
    nextMaxId: data.next_max_id ? String(data.next_max_id) : null,
  };
}

/** Set when friendships/show answers with a web page instead of JSON: this tab checks through the lists. */
let showUnavailable = false;

/**
 * Whether a profile is in one of the viewer's lists, through the list's search box (the endpoint
 * that loads the lists). Matched by id, never by name.
 * @param {"followers"|"following"} kind
 */
async function isInList(kind, viewerId, userId, username) {
  const params = new URLSearchParams({ count: "12", query: username, search_surface: "follow_list_page" });
  const data = await request(`/api/v1/friendships/${encodeURIComponent(viewerId)}/${kind}/?${params}`);
  if (!Array.isArray(data.users)) throw new InstagramError(ErrorCode.FAILED, "resposta sem a lista de perfis");
  return data.users.some((raw) => toUser(raw)?.id === String(userId));
}

/**
 * The relationship read from the viewer's following and followers lists. It cannot tell a pending
 * follow request (outgoingRequest is null) nor a block.
 * @returns {Promise<Friendship>}
 */
async function friendshipFromLists(userId, username) {
  const viewerId = getViewerId();
  if (!viewerId) throw new InstagramError(ErrorCode.LOGIN_REQUIRED, "sem sessão do Instagram");
  if (!username) throw new InstagramError(ErrorCode.FAILED, "perfil sem @usuário para conferir");
  const following = await isInList(FriendshipKind.FOLLOWING, viewerId, userId, username);
  const followedBy = await isInList(FriendshipKind.FOLLOWERS, viewerId, userId, username);
  return { following, followedBy, outgoingRequest: null, blocking: false };
}

/**
 * The current relationship with one profile, read fresh from Instagram: from friendships/show,
 * or from the lists when that endpoint answers with a web page (as it does since late 2026).
 * @param {string} userId
 * @param {string} username used to search the lists
 * @returns {Promise<Friendship>}
 */
export async function getFriendship(userId, username) {
  if (!showUnavailable) {
    try {
      const body = await request(`/api/v1/friendships/show/${encodeURIComponent(userId)}/`);
      return toFriendship(body);
    } catch (error) {
      if (!(error instanceof InstagramError && error.code === ErrorCode.FAILED && error.notJson)) throw error;
      showUnavailable = true;
      log("friendships/show não responde com JSON; a conferência passa a usar as listas");
    }
  }
  return friendshipFromLists(userId, username);
}

/**
 * Sends a follow or unfollow, like the profile's button does.
 * @returns {Promise<Friendship|null>} the status after the action; null when Instagram did not send it
 */
async function changeFriendship(action, userId) {
  const { dtsg, revision } = await getWebTokens();
  const form = { container_module: "profile", nav_chain: NAV_CHAIN, user_id: String(userId) };
  if (dtsg) Object.assign(form, { jazoest: jazoest(dtsg), fb_dtsg: dtsg });
  let body;
  try {
    body = await request(`/api/v1/friendships/${action}/${encodeURIComponent(userId)}/`, {
      method: "POST",
      form,
      extraHeaders: revision ? { "X-Instagram-AJAX": revision } : {},
    });
  } catch (error) {
    if (error.code === ErrorCode.FAILED) forgetWebTokens(); // the next attempt reads them again from a fresh page
    throw error;
  }
  const status = body?.friendship_status;
  return status && typeof status.following === "boolean" ? toFriendship(status, ["following"]) : null;
}

export const follow = (userId) => changeFriendship("create", userId);
export const unfollow = (userId) => changeFriendship("destroy", userId);

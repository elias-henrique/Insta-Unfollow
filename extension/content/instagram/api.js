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

/** Public id of the Instagram web app, sent by instagram.com in the same header. */
const WEB_APP_ID = "936619743392459";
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
  /** @param {string} code one of ErrorCode @param {string} message @param {{ status?: number }} [details] */
  constructor(code, message, { status = 0 } = {}) {
    super(message);
    this.name = "InstagramError";
    this.code = code;
    this.status = status;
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
  const text = `${message} ${body?.feedback_title ?? ""} ${body?.feedback_message ?? ""}`;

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
  if (status >= 200 && status < 300 && body && body.status !== "fail") return null;
  return ErrorCode.FAILED;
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
    claim = sessionStorage.getItem("www-claim-v2") ?? "0";
  } catch {
    // storage blocked: "0" is accepted
  }
  return {
    "X-IG-App-ID": WEB_APP_ID,
    "X-Requested-With": "XMLHttpRequest",
    "X-CSRFToken": readCookie("csrftoken") ?? "",
    "X-IG-WWW-Claim": claim,
  };
}

/**
 * One request to Instagram, with the session of the tab.
 * @param {string} path
 * @param {{ method?: string, form?: Record<string, string>|null }} [options] form: sent url-encoded (POST)
 */
async function request(path, { method = "GET", form = null } = {}) {
  let response;
  try {
    response = await fetch(path, {
      method,
      credentials: "include",
      headers: form ? { ...headers(), "Content-Type": "application/x-www-form-urlencoded" } : headers(),
      body: form ? new URLSearchParams(form).toString() : undefined,
    });
  } catch {
    throw new InstagramError(ErrorCode.NETWORK, "sem conexão com o Instagram");
  }
  const body = await response.json().catch(() => null);
  const code = classifyResponse(response, body);
  if (code) {
    throw new InstagramError(code, String(body?.message || `HTTP ${response.status}`), { status: response.status });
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
 * @property {boolean} outgoingRequest  you asked to follow a private profile and they have not answered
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

/** The current relationship with one profile, read fresh from Instagram. @returns {Promise<Friendship>} */
export async function getFriendship(userId) {
  const body = await request(`/api/v1/friendships/show/${encodeURIComponent(userId)}/`);
  return toFriendship(body);
}

/**
 * Sends a follow or unfollow, like the profile's button does.
 * @returns {Promise<Friendship|null>} the status after the action; null when Instagram did not send it
 */
async function changeFriendship(action, userId) {
  const body = await request(`/api/v1/friendships/${action}/${encodeURIComponent(userId)}/`, {
    method: "POST",
    form: { container_module: "profile", user_id: String(userId) },
  });
  const status = body?.friendship_status;
  return status && typeof status.following === "boolean" ? toFriendship(status, ["following"]) : null;
}

export const follow = (userId) => changeFriendship("create", userId);
export const unfollow = (userId) => changeFriendship("destroy", userId);

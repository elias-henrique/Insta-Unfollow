/**
 * Who follows whom: the differences between the followers and following lists,
 * and the rules that decide, with fresh data, whether an action is still needed.
 * Everything here is pure, so it is unit tested.
 */
import { OperationKind } from "../../shared/operation.js";

/** The two selectable lists, each feeding one kind of operation. */
export const ListKind = Object.freeze({
  /** You follow them, they do not follow you. */
  UNFOLLOW: "unfollow",
  /** They follow you, you do not follow them. */
  FOLLOW_BACK: "followBack",
});

export const LIST_OF_KIND = Object.freeze({
  [OperationKind.UNFOLLOW]: ListKind.UNFOLLOW,
  [OperationKind.FOLLOW]: ListKind.FOLLOW_BACK,
});

export const Relation = Object.freeze({
  MUTUAL: "mutual",
  /** You follow them; they do not follow you. */
  NOT_FOLLOWING_BACK: "notFollowingBack",
  /** They follow you; you do not follow them. */
  NOT_FOLLOWED_BACK: "notFollowedBack",
  /** You asked to follow a private profile and it has not answered yet. */
  REQUESTED: "requested",
});

export const ListsProblem = Object.freeze({
  LOGGED_OUT: "loggedOut",
  MISSING: "missing",
  OTHER_ACCOUNT: "otherAccount",
  INCOMPLETE: "incomplete",
});

/**
 * Whether the stored lists can be used to find who to unfollow or follow back.
 * Both must be complete and belong to the logged-in account: with followers missing,
 * people who do follow you would look like people who do not.
 *
 * @param {{ followers: object|null, following: object|null }} lists
 * @param {string|null} viewerId
 * @returns {{ ready: boolean, problem: string|null, fetchedAt: number|null }}
 */
export function listsReadiness(lists, viewerId) {
  const { followers, following } = lists ?? {};
  const fetchedAt = followers?.fetchedAt && following?.fetchedAt ? Math.min(followers.fetchedAt, following.fetchedAt) : null;
  let problem = null;
  if (!viewerId) problem = ListsProblem.LOGGED_OUT;
  else if (!followers || !following) problem = ListsProblem.MISSING;
  else if (followers.ownerId !== viewerId || following.ownerId !== viewerId) problem = ListsProblem.OTHER_ACCOUNT;
  else if (!followers.complete || !following.complete) problem = ListsProblem.INCOMPLETE;
  return { ready: !problem, problem, fetchedAt };
}

/**
 * @typedef {Object} Person
 * @property {string} id
 * @property {string} username
 * @property {string} fullName
 * @property {string} picUrl
 * @property {boolean} isPrivate
 * @property {boolean} isVerified
 * @property {boolean} follower   follows you
 * @property {boolean} following  you follow them
 * @property {boolean} requested  you asked to follow (private profile, no answer yet)
 * @property {string} relation    one of Relation
 * @property {string|null} list   the ListKind this person can be selected in, or null
 * @property {boolean} checked    selected in that list
 */

/**
 * @param {Object} input
 * @param {{ followers: { users: object[] }|null, following: { users: object[] }|null }} input.lists
 * @param {Record<string, number>} input.requested  user id → when the request was sent
 * @param {Record<string, Set<string>>} input.excluded  ListKind → ids the user unchecked
 */
export function buildRelations({ lists, requested = {}, excluded = {} }) {
  const followers = lists?.followers?.users ?? [];
  const following = lists?.following?.users ?? [];
  const followerIds = new Set(followers.map((user) => user.id));
  const followingIds = new Set(following.map((user) => user.id));

  const people = new Map();
  for (const user of [...following, ...followers]) {
    if (people.has(user.id)) continue;
    const isFollower = followerIds.has(user.id);
    const isFollowing = followingIds.has(user.id);
    const isRequested = !isFollowing && Object.hasOwn(requested, user.id);
    let relation = Relation.NOT_FOLLOWED_BACK;
    if (isFollower && isFollowing) relation = Relation.MUTUAL;
    else if (isFollowing) relation = Relation.NOT_FOLLOWING_BACK;
    else if (isRequested) relation = Relation.REQUESTED;

    let list = null;
    if (relation === Relation.NOT_FOLLOWING_BACK) list = ListKind.UNFOLLOW;
    else if (relation === Relation.NOT_FOLLOWED_BACK) list = ListKind.FOLLOW_BACK;

    people.set(user.id, {
      id: user.id,
      username: user.username,
      fullName: user.fullName ?? "",
      picUrl: user.picUrl ?? "",
      isPrivate: Boolean(user.isPrivate),
      isVerified: Boolean(user.isVerified),
      follower: isFollower,
      following: isFollowing,
      requested: isRequested,
      relation,
      list,
      checked: list !== null && !excluded[list]?.has(user.id),
    });
  }

  const all = [...people.values()];
  const byRelation = (relation) => all.filter((person) => person.relation === relation);
  const unfollow = byRelation(Relation.NOT_FOLLOWING_BACK);
  const followBack = byRelation(Relation.NOT_FOLLOWED_BACK);
  return {
    people: all,
    [ListKind.UNFOLLOW]: unfollow,
    [ListKind.FOLLOW_BACK]: followBack,
    counts: {
      followers: followers.length,
      following: following.length,
      mutual: all.length - unfollow.length - followBack.length - byRelation(Relation.REQUESTED).length,
      notFollowingBack: unfollow.length,
      notFollowedBack: followBack.length,
      requested: byRelation(Relation.REQUESTED).length,
    },
  };
}

export const SkipReason = Object.freeze({
  /** Unfollow: they started following you. */
  FOLLOWS_YOU: "followsYou",
  /** Unfollow: you no longer follow them. */
  NOT_FOLLOWING: "notFollowing",
  /** Follow: you already follow them. */
  ALREADY_FOLLOWING: "alreadyFollowing",
  /** Follow: a request to this private profile is already waiting. */
  ALREADY_REQUESTED: "alreadyRequested",
  /** Follow back: they stopped following you. */
  NO_LONGER_FOLLOWS: "noLongerFollows",
  /** Follow: you blocked this profile. */
  BLOCKED: "blocked",
});

/**
 * With the relationship read from Instagram right before acting: why the action is no longer
 * needed, or null when it should go ahead. This is what keeps actions from being repeated or
 * based on old lists.
 * @param {string} kind OperationKind
 * @param {import("../instagram/api.js").Friendship} friendship
 */
export function skipReason(kind, friendship) {
  if (kind === OperationKind.UNFOLLOW) {
    if (friendship.followedBy) return SkipReason.FOLLOWS_YOU;
    if (!friendship.following) return SkipReason.NOT_FOLLOWING;
    return null;
  }
  if (friendship.blocking) return SkipReason.BLOCKED;
  if (friendship.following) return SkipReason.ALREADY_FOLLOWING;
  if (friendship.outgoingRequest) return SkipReason.ALREADY_REQUESTED;
  if (!friendship.followedBy) return SkipReason.NO_LONGER_FOLLOWS;
  return null;
}

/** True when the status Instagram returned after the action shows it took effect. */
export function isApplied(kind, friendship) {
  if (kind === OperationKind.UNFOLLOW) return !friendship.following;
  return friendship.following || friendship.outgoingRequest;
}

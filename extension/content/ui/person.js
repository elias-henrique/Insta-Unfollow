import { profileUrl } from "../../shared/constants.js";
import { Relation } from "../manager/relations.js";
import { badge, h, profilePhoto } from "./render.js";
import { TEXT } from "./texts.js";

const RELATION_VARIANT = Object.freeze({
  [Relation.MUTUAL]: "success",
  [Relation.NOT_FOLLOWING_BACK]: "danger",
  [Relation.NOT_FOLLOWED_BACK]: "info",
  [Relation.REQUESTED]: "warning",
});

/** "@username ✓" over the display name (or a custom detail line). */
export function personBody(person, meta = null) {
  return h(
    "span",
    { className: "person__body" },
    h(
      "span",
      { className: "person__name" },
      `@${person.username}`,
      person.isVerified && h("span", { className: "verified", text: "✓", title: TEXT.verified, attrs: { "aria-label": TEXT.verified } }),
    ),
    h("span", { className: meta || person.fullName ? "person__meta" : "person__meta person__meta--empty", text: meta ?? (person.fullName || TEXT.noDisplayName) }),
  );
}

export const relationBadge = (person) => badge(TEXT.relation[person.relation], RELATION_VARIANT[person.relation]);

/** Opens the profile on Instagram in a new tab. */
export const profileLink = (username) =>
  h("a", {
    className: "icon-button person__link",
    text: "↗",
    title: TEXT.openProfile,
    attrs: {
      href: profileUrl(username),
      target: "_blank",
      rel: "noopener noreferrer",
      "aria-label": `${TEXT.openProfile}: @${username}`,
    },
  });

/**
 * One profile of a list: checkbox (when it can be selected), photo, @username, display name,
 * relationship and the link to the profile. The checkbox carries data-id and data-list,
 * read by the views' "change" listener.
 * @param {import("../manager/relations.js").Person} person
 */
export function personRow(person) {
  let checkbox = h("span", { className: "person__check-spacer", attrs: { "aria-hidden": "true" } });
  if (person.list) {
    checkbox = h("input", {
      className: "person__check",
      attrs: { type: "checkbox", "aria-label": TEXT.selectProfile(person.username) },
      dataset: { id: person.id, list: person.list },
    });
    checkbox.checked = person.checked;
  }
  const muted = person.list && !person.checked;
  return h(
    "li",
    { className: muted ? "person person--muted" : "person" },
    h("label", { className: "person__label" }, checkbox, profilePhoto(person), personBody(person)),
    h(
      "span",
      { className: "person__badges" },
      person.isPrivate && badge(TEXT.badgePrivate, "soft"),
      relationBadge(person),
    ),
    profileLink(person.username),
  );
}

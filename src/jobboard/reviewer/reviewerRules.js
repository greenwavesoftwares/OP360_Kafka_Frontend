// Rules that only make sense on the reviewer page. (Everything both pages need is in shared/formatters.js.)

const norm = (s) => (s ?? "").trim().toLowerCase();

/** Statuses in which an activity waits for (or is in) its reviewer's decision. */
export const REVIEW_STATUSES = ["sent for approval", "review started"];

/** True while the activity can still be approved / rejected by its reviewer. */
export const isInReview = (status) => REVIEW_STATUSES.includes(norm(status));

/** Same comparison the backend uses for "is this the approver": trimmed, case-insensitive, never empty. */
export const isSameUser = (a, b) => {
  const x = norm(a);
  return x !== "" && x === norm(b);
};

/** True when `userId` is the reviewer (approver) of the activity. */
export const isReviewerOf = (activity, userId) => isSameUser(activity?.approver, userId);

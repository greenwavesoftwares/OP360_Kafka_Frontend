// Shared across row/detail components so every Date field from
// JobDetails / ActivityDetails renders consistently.
// A Rejected or Aborted job is read-only: no start/stop, no logbook, nothing except viewing details.
// Works on a job or on any object carrying jobStatus.
export function isJobLocked(job) {
  const s = (job?.jobStatus || "").trim().toLowerCase();
  return s === "rejected" || s === "aborted";
}

// Abort rules (activity reviewer and job reviewer pages).
// A job can be aborted while it is not closed; an activity while it is not Completed / Aborted (Rejected still counts
// as not completed, because its performer could restart it).
const CLOSED_JOB = ["completed", "approved", "rejected", "aborted"]; // "approved": older job approvals
const CLOSED_ACTIVITY = ["completed", "aborted"];
export const isAbortableJob = (job) => Boolean(job) && !CLOSED_JOB.includes((job.jobStatus || "").trim().toLowerCase());
export const isAbortableActivity = (activity) =>
  Boolean(activity) && !CLOSED_ACTIVITY.includes((activity.activityStatus || "").trim().toLowerCase());

// Reset rules (job reviewer page): any job except an Aborted one; a single activity only when it is Completed.
export const isResettableJob = (job) => Boolean(job) && (job.jobStatus || "").trim().toLowerCase() !== "aborted";
export const isResettableActivity = (activity) => (activity?.activityStatus || "").trim().toLowerCase() === "completed";

/**
 * The choices of "Reset job": one per sequence number that has something to reset at or after it.
 * `count` is how many activities go back to Not Started when the job is reset from that sequence.
 */
export function resetPoints(activities = []) {
  const touched = (a) => (a.activityStatus || "").trim().toLowerCase() !== "not started";
  const numbered = activities.filter((a) => a.sequence != null);
  return [...new Set(numbered.map((a) => a.sequence))]
    .sort((a, b) => a - b)
    .map((sequence) => ({
      sequence,
      names: numbered.filter((a) => a.sequence === sequence).map((a) => a.activityName),
      count: numbered.filter((a) => a.sequence >= sequence && touched(a)).length,
    }))
    .filter((p) => p.count > 0);
}

// The backend refuses attachment changes once the job is closed: Rejected, Aborted, Completed or Sent For Approval.
// (Wider than isJobLocked, which only blocks start/stop for Rejected / Aborted jobs.)
export function isAttachmentLocked(job) {
  const s = (job?.jobStatus || "").trim().toLowerCase();
  return s === "rejected" || s === "aborted" || s === "completed" || s === "sent for approval";
}

// Where the "Logbook" cell/field should link to. Prefers an explicit
// logbookUrl on the record (e.g. once the real backend supplies one);
// otherwise falls back to a logbook-detail route keyed by the logbook
// code itself. Returns null when there's no logbook to link to, so
// callers can fall back to plain "—" text.
export function getLogbookHref(activity) {
  if (!activity) return null;
  if (activity.logbookUrl) return activity.logbookUrl;
  if (!activity.logbook) return null;
  return `/logbook/${encodeURIComponent(activity.logbook)}`;
}

// [start, end) Date bounds for today (local time, midnight to midnight).
export function getTodayRange() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return { start, end };
}

// [start, end) Date bounds for the calendar month `offsetFromCurrent`
// months away from today (0 = this month, -1 = last month, 1 = next
// month). Used by the jobs toolbar's "Current / Last / Upcoming month"
// filter.
export function getMonthRange(offsetFromCurrent) {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth() + offsetFromCurrent, 1);
  const end = new Date(now.getFullYear(), now.getMonth() + offsetFromCurrent + 1, 1);
  return { start, end };
}

// [start, end) Date bounds for a custom from/to range of "YYYY-MM-DD"
// strings (local time). "to" is inclusive, so the exclusive end bound is
// the following midnight. Either side can be empty to leave it open.
export function getCustomRange(from, to) {
  const parse = (v) => {
    const [y, m, d] = v.split("-").map(Number);
    return new Date(y, m - 1, d);
  };
  const start = from ? parse(from) : null;
  let end = null;
  if (to) {
    end = parse(to);
    end.setDate(end.getDate() + 1);
  }
  return { start, end };
}

// True when `value` (a date/datetime string) falls within [start, end).
// Either bound can be null to leave that side open.
export function isDateWithinRange(value, start, end) {
  if (!value) return false;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return false;
  if (start && d < start) return false;
  if (end && d >= end) return false;
  return true;
}

export function formatDateTime(value) {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

const norm = (s) => (s ?? "").trim().toLowerCase();
const statusOf = (activity) => norm(activity?.activityStatus);

/** Activity statuses whose logbook opens in the read-only v2 view instead of the logbook form. */
export const LVIEW_V2_STATUSES = ["completed", "sent for approval"];

export const isLogbookViewOnly = (activity) => LVIEW_V2_STATUSES.includes(statusOf(activity));

/** A "Not Started" activity has nothing to open yet, so its logbook name is shown as plain text. */
export const isLogbookOpenable = (activity) => statusOf(activity) !== "not started";

// Rules that exist on one page only live next to that page:
//   performer/performerRules.js  isMyActivity, isExecutableActivity, isExecutableJob
//   reviewer/reviewerRules.js    isInReview, isReviewerOf, isSameUser, REVIEW_STATUSES

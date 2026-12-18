// Shared across row/detail components so every Date field from
// JobDetails / ActivityDetails renders consistently.
// A Rejected or Aborted job is read-only: no start/stop, no logbook, nothing except viewing details.
// Works on a job or on any object carrying jobStatus.
export function isJobLocked(job) {
  const s = (job?.jobStatus || "").trim().toLowerCase();
  return s === "rejected" || s === "aborted";
}

// The backend refuses attachment changes once the job is closed: Rejected, Aborted, Completed or Sent For Approval.
// (Wider than isJobLocked, which only blocks start/stop for Rejected / Aborted jobs.)
export function isAttachmentLocked(job) {
  const s = (job?.jobStatus || "").trim().toLowerCase();
  return s === "rejected" || s === "aborted" || s === "completed" || s === "sent for approval";
}

// True when `activity` is assigned to `currentPerformer` — either as
// the named individual (performer) or as the group/department that
// currently owns the row (groupOrDeptName). Used to highlight "my"
// activities in the Activities view.
export function isMyActivity(activity, currentPerformer) {
  if (!activity || !currentPerformer?.name) return false;
  if (currentPerformer.type === "Group") {
    return activity.groupOrDeptName === currentPerformer.name;
  }
  return activity.performer === currentPerformer.name;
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

/** Activity statuses whose logbook opens in the read-only v2 view instead of the logbook form. */
export const LVIEW_V2_STATUSES = ["completed", "sent for approval"];

const statusOf = (activity) => (activity?.activityStatus ?? activity?.status ?? "").trim().toLowerCase();

export const isLogbookViewOnly = (activity) => LVIEW_V2_STATUSES.includes(statusOf(activity));

/** A "Not Started" activity has nothing to open yet, so its logbook name is shown as plain text. */
export const isLogbookOpenable = (activity) => statusOf(activity) !== "not started";

// An activity the signed-in performer can act on RIGHT NOW: it is theirs, the job is not locked, and it is either
// running (so it can be marked complete) or - for Not Started / Rejected - not held back by the sequence
// (enableActivityPerformance = every earlier activity it depends on is finished).
export function isExecutableActivity(activity, isMine, locked = false) {
  if (!activity || locked || !isMine) return false;
  const s = (activity.activityStatus || "").trim().toLowerCase();
  if (s === "started") return true;
  if (s === "not started" || s === "rejected") return Boolean(activity.enableActivityPerformance);
  return false;
}

// A job in which the signed-in performer still has something to execute: the job is open and the list payload's
// executableActivities (or, on older servers, remainingActivities) is above zero. A Completed,
// Rejected or Aborted job never counts, whatever the counter says.
export function isExecutableJob(job) {
  if (!job) return false;
  const s = (job.jobStatus || "").trim().toLowerCase();
  if (s === "completed" || s === "rejected" || s === "aborted") return false;
  // Preferred: the server's own count of my activities I can start / complete right now (executableActivities).
  // Older servers do not send it, so fall back to "I still have activities left" (remainingActivities).
  if (typeof job.executableActivities === "number") return job.executableActivities > 0;
  return (job.remainingActivities ?? 0) > 0;
}

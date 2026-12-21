// Rules that only make sense on the performer page. (Everything both pages need is in shared/formatters.js.)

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

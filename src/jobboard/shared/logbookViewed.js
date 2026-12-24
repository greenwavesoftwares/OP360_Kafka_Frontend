// "The logbook must be opened before you decide": the performer before completing an activity, the activity
// reviewer before approving or rejecting it.
//
// Kept in sessionStorage so it survives the trip to the logbook form and back. A mark belongs to one user, role,
// activity and run of that activity (its actual start / end times): after a rejection and restart, or a new
// submission, the logbook has to be opened again.
//
// NOTE: this is a UI rule only. To enforce it for real, the server has to record the view and check it.

const memory = new Map(); // fallback when storage is unavailable, so nobody gets stuck

const keyOf = (role, userId, activity, job) =>
  `jab:lbViewed:${role}:${userId}:${activity.jobId ?? activity.jobID ?? job?.jobID}:${activity.activityId}`;

const time = (v) => (v ? Date.parse(v) || String(v) : "");
const runOf = (activity) => `${time(activity.actualActivityStartTime)}|${time(activity.actualActivityEndTime)}`;

export const hasLogbook = (activity) => Boolean(activity?.logbook?.trim());

export function markLogbookViewed(role, userId, activity, job) {
  const key = keyOf(role, userId, activity, job);
  memory.set(key, runOf(activity));
  try {
    sessionStorage.setItem(key, runOf(activity));
  } catch (e) {
    /* storage unavailable */
  }
}

export function clearLogbookViewed(role, userId, activity, job) {
  const key = keyOf(role, userId, activity, job);
  memory.delete(key);
  try {
    sessionStorage.removeItem(key);
  } catch (e) {
    /* storage unavailable */
  }
}

/** True when the activity has a logbook that this user has not opened yet for its current run. */
export function needsLogbookView(role, userId, activity, job) {
  if (!hasLogbook(activity)) return false;
  const key = keyOf(role, userId, activity, job);
  let seen = memory.get(key);
  try {
    seen = sessionStorage.getItem(key) ?? seen;
  } catch (e) {
    /* storage unavailable */
  }
  return seen !== runOf(activity);
}

export const viewLogbookMessage = (activity, doing) =>
  `Open the logbook "${activity.logbook}" and check it before ${doing} this activity`;

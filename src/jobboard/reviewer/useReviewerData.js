import { getJobsByReviewer } from "../shared/JobActivityApi_V2";
import { fetchCurrentUser } from "../shared/currentUser_V2";
import { pushedToSummary, useJobList } from "../shared/useJobActivityData";
import { isInReview, isReviewerOf } from "./reviewerRules";

/**
 * The reviewer's job list: GET /jobactivity/activityreviewer/jobs for the given { start, end } range. It offers the
 * same functions as the performer's useJobs (reload in the background, upsertJob, patchJob, removeJob).
 * Either side of `range` may be null/undefined; that side falls back to the default window. Stale responses are
 * ignored, so quick filter changes cannot overwrite newer data with older data.
 */
export function useReviewerJobs(range) {
  return useJobList(getJobsByReviewer, range);
}

/**
 * A pushed job -> the reviewer's list card, or null when the signed-in user reviews none of its activities.
 * The reviewer's counters are counted here from the pushed activities (totalActivities = activities I review,
 * remainingActivities = those waiting for my decision), so the card is right whatever the server put in those two
 * fields. A push without an activities array cannot be judged and passes through as it came.
 */
export function pushedToReviewerSummary(job) {
  const summary = pushedToSummary(job);
  const activities = job.task?.activities;
  if (!Array.isArray(activities)) return summary;
  const me = fetchCurrentUser();
  const mine = activities.filter((a) => isReviewerOf(a, me));
  if (mine.length === 0) return null;
  return {
    ...summary,
    totalActivities: mine.length,
    remainingActivities: mine.filter((a) => isInReview(a.status ?? a.activityStatus)).length,
  };
}

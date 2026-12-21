import { getJobsByJobReviewer } from "../shared/JobActivityApi_V2";
import { fetchCurrentUser } from "../shared/currentUser_V2";
import { pushedToSummary, useJobList } from "../shared/useJobActivityData";
import { isJobApproverOf } from "./jobReviewerRules";

/**
 * The job reviewer's job list: GET /jobactivity/jobreviewer/jobs for the given { start, end } range. It offers the
 * same functions as the other pages' lists (reload in the background, upsertJob, patchJob, removeJob).
 */
export function useJobReviewerJobs(range) {
  return useJobList(getJobsByJobReviewer, range);
}

/**
 * A pushed job -> the job reviewer's list card, or null when the signed-in user is not the approver of the job.
 * There are no per-user counters to recompute here: the job is the unit, and its own status says whether it waits.
 */
export function pushedToJobReviewerSummary(job) {
  if (!isJobApproverOf(job, fetchCurrentUser())) return null;
  return pushedToSummary(job);
}

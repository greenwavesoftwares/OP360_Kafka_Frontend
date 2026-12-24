import { ACTION, ActionBlockedError, runActivityAction } from "../shared/activityActionCore";
import { isAbortableActivity, isAbortableJob, isResettableActivity, isResettableJob } from "../shared/formatters";
import { notifyAfterAction } from "../reviewer/activityActions";
import { resetJob, sendMailForNextActivities, updateJobStatus } from "../shared/JobActivityApi_V2";
import { getUserFilter } from "../shared/useJobActivityData";
import { fetchCurrentUser } from "../shared/currentUser_V2";
import { isAwaitingJobReview, isJobApproverOf } from "./jobReviewerRules";

/**
 * The job reviewer's actions: the decision on one JOB, Abort on one of its activities, and Reset.
 *
 *   APPROVE   Sent For Approval -> Completed
 *   REJECT    Sent For Approval -> Rejected   (the reviewer's reason is required)
 *   ABORT     job not Completed / Rejected / Aborted -> Aborted   (reason required; also for a single activity)
 *
 * Flow:  client check  ->  PUT /jobactivity/{tenant}/jobs/{jobId}/status (the server checks that you are the
 * approver, decides the new status, stamps the times)  ->  the board follows the reply and the live push.
 *
 * Swap `updateJobStatus` below if your existing JobReviewer module already has its own approve / reject call.
 */

export { ACTION, ActionBlockedError };

/** The actions this page can send. */
const JOB_ACTIONS = [ACTION.APPROVE, ACTION.REJECT, ACTION.ABORT];

/**
 * @param {Object} args
 * @param {Object} args.job        the job being decided (needs jobID, jobStatus, approver)
 * @param {string} args.action     APPROVE | REJECT | ABORT
 * @param {string} [args.remarks]  the reviewer's reason; required for REJECT and ABORT
 * @returns {Promise<Object>} the server's result (new jobStatus + actual job times)
 * @throws {ActionBlockedError | Error} message is safe to show to the user
 */
export async function performJobAction({ job, action, remarks }) {
  if (!JOB_ACTIONS.includes(action)) {
    throw new ActionBlockedError("This action is not available on the job reviewer page");
  }
  const aborting = action === ACTION.ABORT;
  if (aborting && !isAbortableJob(job)) {
    throw new ActionBlockedError(`A ${job?.jobStatus} job cannot be aborted`);
  }
  if (!aborting && !isAwaitingJobReview(job)) {
    throw new ActionBlockedError(`Only a job that is Sent For Approval can be decided; this job is ${job?.jobStatus || "in another state"}`);
  }
  if (!isJobApproverOf(job, fetchCurrentUser())) {
    throw new ActionBlockedError("Only the approver of this job can approve, reject or abort it");
  }
  const reason = (remarks ?? "").trim();
  if (action !== ACTION.APPROVE && !reason) {
    throw new ActionBlockedError(`Enter the reason for ${aborting ? "aborting" : "rejecting"} this job`);
  }

  const user = await getUserFilter();
  return updateJobStatus({
    tenantId: user.tenantId,
    jobId: job.jobID,
    action,
    jobStatus: action === ACTION.APPROVE ? "Completed" : undefined,
    userId: user.userId,
    groups: user.groups,
    remarks: action === ACTION.APPROVE ? undefined : reason, // an approval carries no reason
  });
}

/**
 * Abort one activity of a job. Allowed for the job's approver, whoever the activity's own reviewer is.
 * @returns {Promise<Object>} the server's ActivityStatusResult
 * @throws {ActionBlockedError | Error} message is safe to show to the user
 */
export function performActivityAbort({ job, activity, remarks }) {
  const reason = (remarks ?? "").trim();
  return runActivityAction({
    job,
    activity,
    action: ACTION.ABORT,
    remarks: reason,
    validate: () => {
      if (!isJobApproverOf(job, fetchCurrentUser())) {
        throw new ActionBlockedError("Only the approver of this job can abort its activities");
      }
      if (!isAbortableJob(job) || !isAbortableActivity(activity)) {
        throw new ActionBlockedError("This activity can no longer be aborted");
      }
      if (!reason) throw new ActionBlockedError("Enter the reason for aborting this activity");
    },
    notify: notifyAfterAction,
  });
}

/**
 * Reset one Completed activity (`activity`), or every activity of the job from `fromSequence` on, to Not Started.
 * Afterwards the performers of the activities that can start now are mailed (best effort).
 * @returns {Promise<Object>} { jobId, jobStatus, activityIds }
 * @throws {ActionBlockedError | Error} message is safe to show to the user
 */
export async function performReset({ job, activity, fromSequence, remarks }) {
  const reason = (remarks ?? "").trim();
  if (!isJobApproverOf(job, fetchCurrentUser())) {
    throw new ActionBlockedError("Only the approver of this job can reset it");
  }
  if (!isResettableJob(job)) throw new ActionBlockedError("An Aborted job cannot be reset");
  if (activity && !isResettableActivity(activity)) throw new ActionBlockedError("Only a Completed activity can be reset");
  if (!activity && fromSequence == null) throw new ActionBlockedError("Choose the sequence to reset from");
  if (!reason) throw new ActionBlockedError("Enter the reason for the reset");

  const user = await getUserFilter();
  const result = await resetJob({
    tenantId: user.tenantId,
    jobId: job.jobID,
    userId: user.userId,
    activityId: activity?.activityId,
    fromSequence: activity ? undefined : fromSequence,
    remarks: reason,
  });
  sendMailForNextActivities({ tenantId: user.tenantId, jobId: job.jobID }).catch((e) => console.error("Notification failed:", e));
  return result;
}

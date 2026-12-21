import { ACTION, ActionBlockedError } from "../shared/activityActionCore";
import { updateJobStatus } from "../shared/JobActivityApi_V2";
import { getUserFilter } from "../shared/useJobActivityData";
import { fetchCurrentUser } from "../shared/currentUser_V2";
import { isAwaitingJobReview, isJobApproverOf } from "./jobReviewerRules";

/**
 * The decision on one JOB for the job reviewer board. There are no activity actions on this page.
 *
 *   APPROVE   Sent For Approval -> Completed
 *   REJECT    Sent For Approval -> Rejected   (the reviewer's reason is required)
 *
 * Flow:  client check  ->  PUT /jobactivity/{tenant}/jobs/{jobId}/status (the server checks that you are the
 * approver, decides the new status, stamps the times)  ->  the board follows the reply and the live push.
 *
 * Swap `updateJobStatus` below if your existing JobReviewer module already has its own approve / reject call.
 */

export { ACTION, ActionBlockedError };

/** The actions this page can send. */
const JOB_ACTIONS = [ACTION.APPROVE, ACTION.REJECT];

/**
 * @param {Object} args
 * @param {Object} args.job        the job being decided (needs jobID, jobStatus, approver)
 * @param {string} args.action     APPROVE | REJECT
 * @param {string} [args.remarks]  the reviewer's reason; required for REJECT
 * @returns {Promise<Object>} the server's result (new jobStatus + actual job times)
 * @throws {ActionBlockedError | Error} message is safe to show to the user
 */
export async function performJobAction({ job, action, remarks }) {
  if (!JOB_ACTIONS.includes(action)) {
    throw new ActionBlockedError("This action is not available on the job reviewer page");
  }
  if (!isAwaitingJobReview(job)) {
    throw new ActionBlockedError(`Only a job that is Sent For Approval can be decided; this job is ${job?.jobStatus || "in another state"}`);
  }
  if (!isJobApproverOf(job, fetchCurrentUser())) {
    throw new ActionBlockedError("Only the approver of this job can approve or reject it");
  }
  const reason = (remarks ?? "").trim();
  if (action === ACTION.REJECT && !reason) {
    throw new ActionBlockedError("Enter the reason for rejecting this job");
  }

  const user = await getUserFilter();
  return updateJobStatus({
    tenantId: user.tenantId,
    jobId: job.jobID,
    action,
    userId: user.userId,
    groups: user.groups,
    remarks: action === ACTION.REJECT ? reason : undefined, // only a rejection carries a reason
  });
}

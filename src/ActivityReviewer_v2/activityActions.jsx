import { fetchJobDetails } from "../JobReviewer/JobReviewerAPI";
import { isJobLocked } from "./formatters";
import { getUserFilter, sendJobReviewMail, sendMailForNextActivities, updateActivityStatus } from "./performerShared";

/**
 * Review actions of one activity for the v2 reviewer board.
 *
 *   REVIEW_START  Sent For Approval            -> Review Started
 *   APPROVE       Sent For Approval / Review Started -> Completed
 *   REJECT        Sent For Approval / Review Started -> Rejected   (the reviewer's reason is required)
 *
 * Flow:  client check  ->  PUT .../status (the server checks that you are the approver, decides the new status,
 * stamps the times and rolls the job up)  ->  mails.
 * Start / stop belong to the performer board and are refused here.
 */

export const ACTION = Object.freeze({
  START: "START",
  STOP: "STOP",
  REVIEW_START: "REVIEW_START",
  APPROVE: "APPROVE",
  REJECT: "REJECT",
  ABORT: "ABORT",
});

/** The actions this page can send. */
const REVIEWER_ACTIONS = [ACTION.REVIEW_START, ACTION.APPROVE, ACTION.REJECT];

/** Thrown when a client-side check stops the action. The message is safe to show to the user. */
export class ActionBlockedError extends Error {}

/**
 * @param {Object}  args
 * @param {Object}  args.job        selected job (flat `activities`, `task` as returned by GET /jobs/{id})
 * @param {Object}  args.activity   the row/card the user clicked
 * @param {string}  args.action     REVIEW_START | APPROVE | REJECT
 * @param {string}  [args.remarks]  the reviewer's reason; required for REJECT, replaces the activity remarks on the server
 * @returns {Promise<Object>} the server's ActivityStatusResult (new status + actual times + job status)
 * @throws {ActionBlockedError | Error} message is safe to show to the user
 */
export async function performActivityAction({ job, activity, action, remarks }) {
  if (isJobLocked(job)) {
    throw new ActionBlockedError(`No actions are allowed on a ${job.jobStatus} job`);
  }
  if (!REVIEWER_ACTIONS.includes(action)) {
    throw new ActionBlockedError("This action is not available on the reviewer page");
  }
  const reason = (remarks ?? "").trim();
  if (action === ACTION.REJECT && !reason) {
    throw new ActionBlockedError("Enter the reason for rejecting this activity");
  }

  const user = await getUserFilter();

  const result = await updateActivityStatus({
    tenantId: user.tenantId,
    jobId: activity.jobId ?? activity.jobID ?? job.jobID,
    activityId: activity.activityId,
    action,
    userId: user.userId,
    groups: user.groups,
    remarks: action === ACTION.REJECT ? reason : undefined, // only a rejection carries a reason
  });

  // The status is saved. Mails are best-effort: a mail failure must not look like a failed update.
  notifyAfterAction({ job, activity, result, action }).catch((e) => console.error("Notification failed:", e));
  return result;
}

// ----------------------------------------------------------------------------------------------
// Notifications (mail + push), driven by what the server says happened.
// ----------------------------------------------------------------------------------------------

async function notifyAfterAction({ job, activity, result, action }) {
  if (action !== ACTION.APPROVE) return;

  // The activity is Completed: tell the performers of the activities that can now start.
  if (result.activityStatus === "Completed") {
    await sendMailForNextActivities({
      tenantId: (await getUserFilter()).tenantId,
      jobId: activity.jobId ?? activity.jobID ?? job.jobID,
    });
  }
  // Only when this very approval moved the job to "Sent For Approval" (avoids repeat mails).
  if (result.jobStatus === "Sent For Approval" && job.jobStatus !== "Sent For Approval") {
    const jobToMail = await fetchJobDetails(job.jobID);
    if (jobToMail?.approver) await sendJobReviewMail(jobToMail, jobToMail.approver);
  }
}

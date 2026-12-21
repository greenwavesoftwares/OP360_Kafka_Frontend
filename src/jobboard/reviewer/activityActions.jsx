import { fetchJobDetails } from "../../JobReviewer/JobReviewerAPI";
import { sendMailForNextActivities } from "../shared/JobActivityApi_V2";
import { getUserFilter } from "../shared/useJobActivityData";
import { sendJobReviewMail } from "../shared/jobReviewMail_V2";
import { ACTION, ActionBlockedError, runActivityAction } from "../shared/activityActionCore";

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

// Re-exported so the board keeps importing them from here.
export { ACTION, ActionBlockedError };

/** The actions this page can send. */
const REVIEWER_ACTIONS = [ACTION.REVIEW_START, ACTION.APPROVE, ACTION.REJECT];

/**
 * @param {Object}  args
 * @param {Object}  args.job        selected job (flat `activities`, `task` as returned by GET /jobs/{id})
 * @param {Object}  args.activity   the row/card the user clicked
 * @param {string}  args.action     REVIEW_START | APPROVE | REJECT
 * @param {string}  [args.remarks]  the reviewer's reason; required for REJECT, replaces the activity remarks on the server
 * @returns {Promise<Object>} the server's ActivityStatusResult (new status + actual times + job status)
 * @throws {ActionBlockedError | Error} message is safe to show to the user
 */
export function performActivityAction({ job, activity, action, remarks }) {
  const reason = (remarks ?? "").trim();
  return runActivityAction({
    job,
    activity,
    action,
    remarks: action === ACTION.REJECT ? reason : undefined, // only a rejection carries a reason
    allowedActions: REVIEWER_ACTIONS,
    notAllowedMessage: "This action is not available on the reviewer page",
    validate: () => {
      if (action === ACTION.REJECT && !reason) {
        throw new ActionBlockedError("Enter the reason for rejecting this activity");
      }
    },
    notify: notifyAfterAction,
  });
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

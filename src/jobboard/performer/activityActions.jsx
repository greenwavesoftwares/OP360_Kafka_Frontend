import ReactDOMServer from "react-dom/server";
import EmailActivityReview from "../../Email Template/EmailActivityReview";
import { sendEmail } from "../../JobAssign/JobAssignAPI";
import { sendNotification } from "../../pwa/pushNotification";
import { fetchJobDetails } from "../../JobReviewer/JobReviewerAPI";
import {
  getAllActiveFormInfo,
  getAllRequiredCellIds,
  getAllTransactions,
  getQueryResultForGlobalCellUpdate,
} from "../../Logbook/LogbookApi";
import { confirmUnsavedTransaction } from "../shared/unsavedTransaction_V2";
import { fetchCurrentUser } from "../shared/currentUser_V2";
import { needsLogbookView, viewLogbookMessage } from "../shared/logbookViewed";
import { sendJobReviewMail } from "../shared/jobReviewMail_V2";
import { sendMailForNextActivities } from "../shared/JobActivityApi_V2";
import { getUserFilter } from "../shared/useJobActivityData";
import {
  ACTION,
  ActionBlockedError,
  runActivityAction,
} from "../shared/activityActionCore";
import { fetch_lv_info } from "../shared/logbookInfo";

/**
 * Start / stop (and review) of one activity for the v2 board.
 *
 * Replaces the old handleStartButtonClick, which built the whole job on the client, stamped the times with
 * the browser clock and PUT it to /jobs/addUpdateJobDetails, then called updateJobStatus.
 * Now:   guards (client side, logbook only)  ->  PUT .../status (server stamps times, rolls the job up)  ->  mails.
 */

// Re-exported so the board keeps importing them from here.
export { ACTION, ActionBlockedError };

/**
 * @param {Object}   args
 * @param {Object}   args.job       selected job (flat `activities`, `task` as returned by GET /jobs/{id})
 * @param {Object}   args.activity  the row/card the user clicked
 * @param {string}   args.action    one of ACTION
 * @param {string}   [args.remarks] optional; replaces the activity remarks (e.g. the reviewer's rejection reason)
 * @param {Function} [args.onMessage]  (text, severity) => void, used by the unsaved-transaction prompt
 * @returns {Promise<Object>} the server's ActivityStatusResult (new status + actual times + job status)
 * @throws {ActionBlockedError | Error} message is safe to show to the user
 */
export function performActivityAction({
  job,
  activity,
  action,
  remarks,
  onMessage = () => {},
}) {
  return runActivityAction({
    job,
    activity,
    action,
    remarks,
    // STOP only: unsaved logbook data and required fields must be dealt with before the status can change.
    validate: async () => {
      if (action !== ACTION.STOP) return;
      if (needsLogbookView("performer", fetchCurrentUser(), activity, job)) {
        throw new ActionBlockedError(viewLogbookMessage(activity, "completing"));
      }
      await runStopGuards(activity, job, onMessage);
    },
    notify: notifyAfterAction,
  });
}

// ----------------------------------------------------------------------------------------------
// Client-side guards (STOP only) - same checks as the old handleStartButtonClick, unchanged in behaviour.
// ----------------------------------------------------------------------------------------------

async function runStopGuards(activity, job, onMessage) {
  // 1. unsaved offline logbook transaction (or another user still saving it)
  const saved = await confirmUnsavedTransaction(
    {
      jobId: activity.jobId ?? activity.jobID,
      activityId: activity.activityId,
      errorMsg: activity.errorMsg,
      errorBy: activity.errorBy,
    },
    onMessage,
  );
  if (saved === false)
    throw new ActionBlockedError("Logbook transaction is not saved yet.");

  // 2. required logbook fields + the logbook's save SQL
  if (!(activity.logbook?.trim().length > 0)) return;

  const activeForms = (await getAllActiveFormInfo()) ?? [];
  const logbookName = activity.logbook.trim().toLowerCase();
  const form = activeForms.find(
    (f) => f.formName.trim().toLowerCase() === logbookName,
  );
  const version = form?.versionNumber ?? 0;

  const requiredCells = await getAllRequiredCellIds(activity.logbook, version);
  const transactions = await getAllTransactions(
    activity.jobId ?? activity.jobID,
    activity.activityId,
    activity.logbook,
    version,
  );

  const data = transactions?.[0]?.logbookData;
  const requiredUnfilled =
    requiredCells?.length > 0 &&
    (data === undefined ||
      data === null ||
      Object.values(data).some((cell) => {
        const empty =
          cell?.value === null ||
          cell?.value === undefined ||
          cell?.value?.length === 0;
        return cell?.requiredfield === true && empty;
      }));
  if (requiredUnfilled)
    throw new ActionBlockedError("Fill the required fields");

  const saveResponse = await executeSaveQuery(
    form,
    transactions,
    activity,
    job,
  );
  if (saveResponse === null) throw new ActionBlockedError("Error in Save Sql");
}

/** Runs the logbook's saveSQL with {{_row_col}} transaction values and {{lv_*}} local variables filled in. */
async function executeSaveQuery(
  currentLogbookDetails,
  logbooktransaction,
  activity,
  job,
) {
  const saveSql = currentLogbookDetails?.saveSQL;
  const transactionData = logbooktransaction?.[0]?.logbookData;
  if (!saveSql || saveSql.length === 0) return undefined;

  const lvDetails = await fetch_lv_info(activity, job);
  const generatedQuery = saveSql.replace(
    /\{\s*\{\s*([^}]+?)\s*\}\s*\}/g,
    (match, rawKey) => {
      const key = rawKey?.trim();
      const isTransactionKey = /^_(\d+)_(\d+)$/.test(key); // {{_1_2}}
      const isLocalVariable = key.startsWith("lv_");

      // unknown placeholder -> left as is
      if (
        !isLocalVariable &&
        (!transactionData ||
          !Object.prototype.hasOwnProperty.call(transactionData, key))
      ) {
        return match;
      }
      const value = transactionData?.[key]?.value;
      // empty transaction value -> SQL null
      if (
        !isLocalVariable &&
        (value === null || value === undefined || value === "")
      )
        return null;

      const quote = (v) =>
        typeof v === "string" ? `'${v.replace(/'/g, "''")}'` : v;
      if (isTransactionKey) return quote(value);
      if (isLocalVariable) return quote(lvDetails[key]);
      return match;
    },
  );

  return getQueryResultForGlobalCellUpdate(generatedQuery);
}

// ----------------------------------------------------------------------------------------------
// Notifications (mail + push), driven by what the server says happened.
// ----------------------------------------------------------------------------------------------

/** The old job shape (task.activityList[0] = the activity just changed) that the mail templates read. */
function toLegacyJob(job, activity, result) {
  const { activities, ...task } = job.task ?? {};
  return {
    ...job,
    jobStatus: result.jobStatus,
    actualJobStartTime: result.actualJobStartTime,
    actualJobEndTime: result.actualJobEndTime,
    task: {
      ...task,
      activityList: [
        {
          ...activity,
          activityStatus: result.activityStatus,
          actualActivityStartTime: result.actualActivityStartTime,
          actualActivityEndTime: result.actualActivityEndTime,
        },
      ],
    },
  };
}

async function notifyAfterAction({ job, activity, result, action }) {
  if (action !== ACTION.STOP && action !== ACTION.APPROVE) return;
  const legacyJob = toLegacyJob(job, activity, result);

  if (result.activityStatus === "Sent For Approval" && activity.approver) {
    await mailActivityReviewer(legacyJob, activity.approver);
  }
  // The activity is Completed: tell the performers of the activities that can now start.
  if (result.activityStatus === "Completed") {
    await sendMailForNextActivities({
      tenantId: (await getUserFilter()).tenantId,
      jobId: activity.jobId ?? activity.jobID ?? job.jobID,
    });
  }
  // Only when this very action moved the job to "Sent For Approval" (avoids repeat mails).
  if (
    result.jobStatus === "Sent For Approval" &&
    job.jobStatus !== "Sent For Approval"
  ) {
    const jobToMail = await fetchJobDetails(job.jobID);
    if (jobToMail?.approver)
      await sendJobReviewMail(jobToMail, jobToMail.approver);
  }
}

async function mailActivityReviewer(legacyJob, approver) {
  const tenant = (await getUserFilter()).tenantId;
  const html = ReactDOMServer.renderToString(
    <EmailActivityReview
      data={{ ...legacyJob, forwardLink: process.env.REACT_APP_HOME }}
    />,
  )
    .replace(/^<div>/, "")
    .replace(/<\/div>$/, "");

  try {
    await sendNotification(tenant, approver, {
      title: "Activity Review Pending",
      body: `You have an activity ${legacyJob.task.activityList[0].activityName} pending for review`,
      url: "/workflow/activityReviewer",
    });
  } catch (e) {
    console.error("Push notification failed:", e);
  }
  const response = await sendEmail({
    toMailIds: [approver],
    messageSubject: "Job",
    htmlPage: html,
  });
  if (response?.status !== 200) throw new Error("Reviewer mail was not sent");
}

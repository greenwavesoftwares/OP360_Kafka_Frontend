// TODO: confirm these three paths (LogbookForm imports them as "../LogbookApi",
// "../OfflineLogbook/indexedDb" and "../../JobAssign/helper").
import { getFormInfoByFormName } from "../../Logbook/LogbookApi";
import { getData } from "../../Logbook/OfflineLogbook/indexedDb";
import { formatDatetime } from "../../JobAssign/helper";
import { fetchCurrentUser } from "../shared/currentUser_V2";

const env = process.env;

/**
 * Builds the router state (`lv_info`) that LogbookForm reads via useLocation().state.
 * v2 replacement for the old addLocalVariablesForJob(details, activity, version, currentuser, loc, selectedDate):
 * every key it produced is here, keyed by the same REACT_APP_* env vars.
 *
 * @param {Object} activity  row from ActivitiesPanel (see mapActivity in useJobActivityData.js)
 * @param {Object} [job]     the selected job (the old `details`)
 * @param {Object} [opts]
 * @param {string} [opts.loc]           overrides REACT_APP_LOCATION (defaults as described below)
 * @param {string} [opts.selectedDate]  value for REACT_APP_SELECTEDDATEINPERFORMER
 * @returns {Promise<Object>} lv_info
 */
export async function fetch_lv_info(activity, job, { loc, selectedDate } = {}) {
  if (!activity?.logbook) {
    throw new Error("This activity has no logbook");
  }
  const details = job ?? {};
  const jobId = activity.jobID ?? activity.jobId ?? details.jobID;

  // The old `version` argument: the logbook's active version (also gives the form id).
  const formInfo = await getFormInfoByFormName(activity.logbook);
  const activeForm = (formInfo ?? []).find((f) => f.isActiveForm === true);
  if (!activeForm) {
    throw new Error(`No active version found for logbook "${activity.logbook}"`);
  }

  const currentUser = await fetchCurrentUser();
  const errorData = await getData(jobId, activity.activityId); // locally saved (offline) error info
  console.log("Error data in fetch_lv_info:", errorData);

  const status = (activity.activityStatus ?? activity.status ?? "").toLowerCase();
  const canPerform =
    Boolean(activity.enableActivityPerformance) && Boolean(activity.mine) && status === "started";
  // LogbookForm only updates the activity/job status on Save & Close when this is "/workflow/performer".
  const location = loc ?? (canPerform ? "/workflow/performer" : window.location.pathname);

  const errorMsg = errorData?.errorMsg || activity.errorMsg || activity[env.REACT_APP_ERRORMSG] || "";
  const errorBy = errorData?.errorBy || activity.errorBy || activity[env.REACT_APP_ERRORBY] || "";

  return {
    // ---- job (old `details`) ----
    [env.REACT_APP_JOBNAME]: details.jobName || "",
    [env.REACT_APP_JOBID]: jobId || "",
    [env.REACT_APP_ASSIGNER]: details.assigner || "",
    [env.REACT_APP_APPROVER]: details.approver || "",
    [env.REACT_APP_SCHEDULEDJOBSTARTTIME]: formatDatetime(details.scheduledJobStartTime),
    [env.REACT_APP_SCHEDULEDJOBENDTIME]: formatDatetime(details.scheduledJobEndTime),
    [env.REACT_APP_ACTUALJOBSTARTTIME]: formatDatetime(details.actualJobStartTime),
    [env.REACT_APP_ACTUALJOBENDTIME]: formatDatetime(details.actualJobEndTime),
    [env.REACT_APP_REVIEWERINTIMATIONTIME]: formatDatetime(details.reviewerIntimationTime),
    [env.REACT_APP_PRIORITY]: details.priority || "",
    [env.REACT_APP_INSTRUMENT]: details.instrument || "",
    [env.REACT_APP_GROUPID]: details.groupId || "",
    [env.REACT_APP_REMARKS]: details.remarks || "",
    [env.REACT_APP_JOBSTATUS]: details.jobStatus || "",
    [env.REACT_APP_PRIORITYCOLOR]: details.priorityColor || "",
    [env.REACT_APP_AWATINGTIME]: details.awatingTime || "",
    [env.REACT_APP_PROGRESS]: details.progress || "",
    [env.REACT_APP_WEEKDAYS]: details.weekdays || "",
    [env.REACT_APP_CURRENTACTIVITYNAME]: details.currentActivityName || "",
    [env.REACT_APP_CURRENTPERFORMER]: details.currentPerformer || "",
    [env.REACT_APP_FILENAME]: details.fileName || "",
    [env.REACT_APP_PERFORMERLISTS]: details.performerLists || "",
    [env.REACT_APP_ACTIVITYLISTS]: details.activitylists || "",

    // ---- activity ----
    [env.REACT_APP_ACTIVITYID]: activity.activityId,
    [env.REACT_APP_FORMNAME]: activity.logbook,
    // TODO: confirm the version / id property names returned by getFormInfoByFormName
    [env.REACT_APP_VERSIONNUMBER]: activeForm.version ?? activeForm.formVersion ?? activeForm.versionNumber,
    [env.REACT_APP_SCHEDULEDACTIVITYSTARTTIME]: formatDatetime(
      activity.scheduledActivityStartTime ?? activity.scheduledStartTime,
    ),
    [env.REACT_APP_SCHEDULEDACTIVITYENDTIME]: formatDatetime(
      activity.scheduledActivityEndTime ?? activity.scheduledEndTime,
    ),
    [env.REACT_APP_ACTUALACTIVITYSTARTTIME]: formatDatetime(
      activity.actualActivityStartTime ?? activity.activityActualstart,
    ),
    [env.REACT_APP_ACTUALACTIVITYENDTIME]: formatDatetime(
      activity.actualActivityEndTime ?? activity.activityActualend,
    ),

    // ---- page / user ----
    [env.REACT_APP_LOCATION]: location,
    [env.REACT_APP_USERID]: currentUser,
    [env.REACT_APP_SELECTEDDATEINPERFORMER]: selectedDate,

    // ---- error info (badge on the form) ----
    [env.REACT_APP_ERRORBY]: errorBy,
    [env.REACT_APP_ERRORMSG]: errorMsg,
    [env.REACT_APP_ISERROR]: Boolean(errorData?.error || errorMsg),

    // ---- literal keys LogbookForm also reads ----
    formId: activeForm.formId ?? activeForm.id, // saved as logbookId on the transaction
    approver: activity.approver,                // approver.toLowerCase() runs on Save & Close
    groupType: activity.groupOrDeptName?.length > 0 ? "Group" : "Individual",
  };
}

export default fetch_lv_info;

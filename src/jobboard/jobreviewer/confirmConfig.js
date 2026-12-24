import { Check, X, MessageSquare, AlertTriangle, Ban, RotateCcw } from "lucide-react";
import { formatDateTime } from "../shared/formatters";
import { getActivityStats } from "../shared/jobActivityStats";
import { resetPoints } from "../shared/formatters";
import { reviewerConfirm } from "../reviewer/confirmConfig";

/**
 * Wording and extra rows of the confirmation dialog for the job reviewer: approve / reject / abort / reset a JOB, or abort /
 * reset one of its ACTIVITIES. Used through jobreviewer/role.js -> shared/ConfirmActionDialog.jsx. The dialog's "item" is the job
 * or the activity; the activity wording is the activity reviewer's.
 */

const REASON_MAX = 500;

const isActivity = (item) => item?.activityId != null;

const KEPT = { key: "kept", Icon: AlertTriangle, text: "Logbook entries and attachments that are already saved are not removed." };

/** The status the server gives the job once everything from `sequence` on is Not Started. */
function statusAfterReset(job, sequence) {
  const worked = (job.activities ?? []).some(
    (a) => (a.sequence == null || a.sequence < sequence) && (a.activityStatus || "").trim().toLowerCase() !== "not started",
  );
  return worked ? "Started" : "Not Started";
}

// The drop-down of "Reset job": which sequence to go back to. Null for every other action.
function choice(item, action) {
  if (action !== "RESET" || isActivity(item)) return null;
  return {
    label: "Reset from sequence",
    options: resetPoints(item.activities).map((p) => ({
      value: p.sequence,
      label: `${String(p.sequence).padStart(2, "0")} · ${p.names.join(", ")} (${p.count} to reset)`,
    })),
  };
}

function describe(job, action, sequence) {
  if (action === "RESET") {
    const one = isActivity(job);
    return {
      tone: "reject",
      Icon: RotateCcw,
      title: one ? "Reset this activity?" : "Reset this job?",
      lead: one
        ? "The activity goes back to Not Started and has to be performed again. The job is reopened."
        : "Every activity from the chosen sequence on goes back to Not Started. Earlier ones are not touched.",
      confirmLabel: "Yes, reset",
      busyLabel: "Resetting…",
      nextStatus: one ? "Not Started" : statusAfterReset(job, sequence),
    };
  }
  if (isActivity(job)) return reviewerConfirm.describe(job, action);
  if (action === "ABORT") {
    return {
      tone: "reject",
      Icon: Ban,
      title: "Abort this job?",
      lead: "The whole job is stopped and becomes view-only. No further work can be done on its activities.",
      confirmLabel: "Yes, abort job",
      busyLabel: "Aborting…",
      nextStatus: "Aborted",
    };
  }
  if (action === "APPROVE") {
    return {
      tone: "complete",
      Icon: Check,
      title: "Approve this job?",
      lead: "The job is marked Completed.",
      confirmLabel: "Yes, approve",
      busyLabel: "Approving…",
      nextStatus: "Completed",
    };
  }
  return {
    tone: "reject",
    Icon: X,
    title: "Reject this job?",
    lead: "The job is marked Rejected and becomes view-only. Tell the assigner what needs to be corrected.",
    confirmLabel: "Yes, reject",
    busyLabel: "Rejecting…",
    nextStatus: "Rejected",
  };
}

function notes(job, action) {
  if (action === "RESET") {
    return isActivity(job)
      ? [{ key: "later", Icon: AlertTriangle, text: "Activities after this one keep their status. To redo those too, use Reset job." }, KEPT]
      : [KEPT];
  }
  if (isActivity(job)) return reviewerConfirm.notes(job, action);
  const list = [];
  const stats = getActivityStats(job);
  if (action === "APPROVE" && stats && stats.total > stats.completed) {
    list.push({
      key: "open",
      Icon: AlertTriangle,
      text: `${stats.total - stats.completed} of ${stats.total} activities are not Completed. Check the list before you approve.`,
    });
  }
  if (action === "ABORT" && stats && stats.remaining > 0) {
    list.push({
      key: "unfinished",
      Icon: AlertTriangle,
      text: `${stats.remaining} of ${stats.total} activities are still unfinished.`,
    });
  }
  if (action === "REJECT" || action === "ABORT") {
    list.push({
      key: "reason",
      Icon: MessageSquare,
      text: "The reason is saved as the job's remarks, so the assigner sees it.",
    });
  }
  return list;
}

function rows(job, action) {
  if (isActivity(job)) return reviewerConfirm.rows(job, action);
  const stats = getActivityStats(job);
  const list = [
    { key: "assigner", label: "Assigner", value: job.assigner || "—" },
    {
      key: "scheduled",
      label: "Scheduled",
      value: `${formatDateTime(job.scheduledJobStartTime)} – ${formatDateTime(job.scheduledJobEndTime)}`,
    },
    {
      key: "done",
      label: "Done",
      value: `${formatDateTime(job.actualJobStartTime)} – ${formatDateTime(job.actualJobEndTime)}`,
    },
  ];
  if (stats) list.push({ key: "activities", label: "Activities", value: `${stats.completed} of ${stats.total} completed` });
  if (job.remarks && action !== "REJECT" && action !== "ABORT") list.push({ key: "remarks", label: "Remarks", value: job.remarks });
  return list;
}

// The summary header of the dialog: the job (no sequence badge), or the activity being aborted.
const subject = (item, job) =>
  isActivity(item)
    ? { seq: String(item.sequence ?? "").padStart(2, "0"), name: item.activityName, sub: job?.jobName || job?.jobID, status: item.activityStatus }
    : { seq: null, name: item.jobName || item.jobID, sub: item.jobID, status: item.jobStatus };

export const jobReviewerConfirm = {
  describe,
  notes,
  rows,
  subject,
  choice,
  reason: [
    {
      action: "REJECT",
      label: "Reason for rejection",
      placeholder: "What needs to be corrected?",
      requiredMessage: "Enter the reason for rejecting this job",
      maxLength: REASON_MAX,
    },
    {
      action: "ABORT",
      label: "Reason for aborting",
      placeholder: "Why is this being aborted?",
      requiredMessage: "Enter the reason for aborting",
      maxLength: REASON_MAX,
    },
    {
      action: "RESET",
      label: "Reason for reset",
      placeholder: "Why does this have to be done again?",
      requiredMessage: "Enter the reason for the reset",
      maxLength: REASON_MAX,
    },
  ],
};

import { Check, X, MessageSquare, AlertTriangle } from "lucide-react";
import { formatDateTime } from "../shared/formatters";
import { getActivityStats } from "../shared/jobActivityStats";

/**
 * Wording and extra rows of the confirmation dialog for the job reviewer: approve / reject (with a reason) a JOB.
 * Used through jobreviewer/role.js -> shared/ConfirmActionDialog.jsx. Here the dialog's "item" is the job itself.
 */

const REASON_MAX = 500;

function describe(job, action) {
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
  const list = [];
  const stats = getActivityStats(job);
  if (action === "APPROVE" && stats && stats.total > stats.completed) {
    list.push({
      key: "open",
      Icon: AlertTriangle,
      text: `${stats.total - stats.completed} of ${stats.total} activities are not Completed. Check the list before you approve.`,
    });
  }
  if (action === "REJECT") {
    list.push({
      key: "reason",
      Icon: MessageSquare,
      text: "The reason is saved as the job's remarks, so the assigner sees it.",
    });
  }
  return list;
}

function rows(job, action) {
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
  if (job.remarks && action !== "REJECT") list.push({ key: "remarks", label: "Remarks", value: job.remarks });
  return list;
}

// The summary header of the dialog: the job, not an activity (no sequence badge).
const subject = (job) => ({ seq: null, name: job.jobName || job.jobID, sub: job.jobID, status: job.jobStatus });

export const jobReviewerConfirm = {
  describe,
  notes,
  rows,
  subject,
  reason: {
    action: "REJECT",
    label: "Reason for rejection",
    placeholder: "What needs to be corrected?",
    requiredMessage: "Enter the reason for rejecting this job",
    maxLength: REASON_MAX,
  },
};

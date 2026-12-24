import { ClipboardCheck, Check, X, BookOpen, MessageSquare, Ban, AlertTriangle } from "lucide-react";
import { formatDateTime } from "../shared/formatters";

/**
 * Wording and extra rows of the confirmation dialog for the reviewer: start review / approve / reject / abort (the last two with a reason).
 * Used through reviewer/role.js -> shared/ConfirmActionDialog.jsx.
 */

const REASON_MAX = 500;

function describe(activity, action) {
  if (action === "ABORT") {
    return {
      tone: "reject",
      Icon: Ban,
      title: "Abort this activity?",
      lead: "The activity is stopped for good: its performer cannot restart it, and activities waiting for it can start.",
      confirmLabel: "Yes, abort",
      busyLabel: "Aborting…",
      nextStatus: "Aborted",
    };
  }
  if (action === "APPROVE") {
    return {
      tone: "complete",
      Icon: Check,
      title: "Approve this activity?",
      lead: "The activity is marked Completed and the activities that were waiting for it can start.",
      confirmLabel: "Yes, approve",
      busyLabel: "Approving…",
      nextStatus: "Completed",
    };
  }
  if (action === "REJECT") {
    return {
      tone: "reject",
      Icon: X,
      title: "Reject this activity?",
      lead: "The activity goes back to its performer, who can restart it. Tell them what to correct.",
      confirmLabel: "Yes, reject",
      busyLabel: "Rejecting…",
      nextStatus: "Rejected",
    };
  }
  return {
    tone: "start",
    Icon: ClipboardCheck,
    title: "Start reviewing this activity?",
    lead: "The activity moves to Review Started, so everyone can see that you are looking at it.",
    confirmLabel: "Yes, start review",
    busyLabel: "Starting…",
    nextStatus: "Review Started",
  };
}

function notes(activity, action) {
  const list = [];
  if (activity.logbook?.trim().length > 0 && action !== "REVIEW_START" && action !== "ABORT") {
    list.push({
      key: "logbook",
      Icon: BookOpen,
      text: `You have opened logbook “${activity.logbook}”. Make sure any corrections are saved before you decide.`,
    });
  }
  if (action === "ABORT" && activity.activityStatus?.trim().toLowerCase() === "started") {
    list.push({
      key: "running",
      Icon: AlertTriangle,
      text: "This activity is in progress. Its performer will not be able to complete it.",
    });
  }
  if (action === "REJECT" || action === "ABORT") {
    list.push({
      key: "reason",
      Icon: MessageSquare,
      text: "The reason is saved as the activity's remarks, so the performer sees it.",
    });
  }
  return list;
}

function rows(activity, action) {
  const performer = activity.groupOrDeptName?.length > 0 ? activity.groupOrDeptName : activity.performer;
  const list = [
    { key: "performer", label: "Performer", value: performer || "—" },
    {
      key: "done",
      label: "Done",
      value: `${formatDateTime(activity.actualActivityStartTime)} – ${formatDateTime(activity.actualActivityEndTime)}`,
    },
  ];
  if (activity.logbook) list.push({ key: "logbook", label: "Logbook", value: activity.logbook });
  if (activity.remarks && action !== "REJECT" && action !== "ABORT") list.push({ key: "remarks", label: "Remarks", value: activity.remarks });
  return list;
}

export const reviewerConfirm = {
  describe,
  notes,
  rows,
  reason: [
    {
      action: "REJECT",
      label: "Reason for rejection",
      placeholder: "What should the performer correct?",
      requiredMessage: "Enter the reason for rejecting this activity",
      maxLength: REASON_MAX,
    },
    {
      action: "ABORT",
      label: "Reason for aborting",
      placeholder: "Why is this activity being aborted?",
      requiredMessage: "Enter the reason for aborting this activity",
      maxLength: REASON_MAX,
    },
  ],
};

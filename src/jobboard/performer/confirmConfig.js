import { Play, Square, RotateCcw, Users, BookOpen } from "lucide-react";
import { formatDateTime } from "../shared/formatters";

/**
 * Wording and extra rows of the confirmation dialog for the performer: start / restart / complete.
 * Used through performer/role.js -> shared/ConfirmActionDialog.jsx.
 */

function describe(activity, action) {
  const status = (activity.activityStatus || "").toLowerCase();
  if (action === "STOP") {
    return {
      tone: "complete",
      Icon: Square,
      iconFilled: true,
      title: "Mark activity as complete?",
      lead: "The end time will be recorded by the server when you confirm.",
      confirmLabel: "Yes, mark complete",
      busyLabel: "Completing…",
      nextStatus: activity.approver ? "Sent For Approval" : "Completed",
    };
  }
  if (status === "rejected") {
    return {
      tone: "start",
      Icon: RotateCcw,
      title: "Restart this activity?",
      lead: "This activity was rejected. Restarting puts it back in progress.",
      confirmLabel: "Yes, restart",
      busyLabel: "Restarting…",
      nextStatus: "Started",
    };
  }
  return {
    tone: "start",
    Icon: Play,
    title: "Start this activity?",
    lead: "The start time will be recorded by the server when you confirm.",
    confirmLabel: "Yes, start",
    busyLabel: "Starting…",
    nextStatus: "Started",
  };
}

function notes(activity, action) {
  const list = [];
  const isGroup = activity.groupOrDeptName?.length > 0;
  const showLogbookNote = action === "STOP" && activity.logbook?.trim().length > 0;
  if (isGroup && action === "STOP") {
    list.push({
      key: "group",
      Icon: Users,
      text: `This activity was started by someone in the group (${activity.groupOrDeptName}). Completing it will complete it for everyone.`,
    });
  }
  if (showLogbookNote) {
    list.push({
      key: "logbook",
      Icon: BookOpen,
      text: `Logbook “${activity.logbook}” will be checked for unsaved data and required fields before completing.`,
    });
  }
  return list;
}

function rows(activity) {
  const list = [
    {
      key: "scheduled",
      label: "Scheduled",
      value: `${formatDateTime(activity.scheduledActivityStartTime)} – ${formatDateTime(activity.scheduledActivityEndTime)}`,
    },
  ];
  if (activity.logbook) list.push({ key: "logbook", label: "Logbook", value: activity.logbook });
  return list;
}

export const performerConfirm = { describe, notes, rows, reason: null };

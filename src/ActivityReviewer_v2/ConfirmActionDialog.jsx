import React, { useEffect, useRef } from "react";
import ReactDOM from "react-dom";
import { Play, Square, RotateCcw, Users, BookOpen, X, Loader2 } from "lucide-react";
import StatusBadge from "./StatusBadge";
import { formatDateTime } from "./formatters";
import "./ConfirmActionDialog.css";

/**
 * Confirmation dialog shown before every activity update (start / restart / complete).
 *
 * Props
 *  - pending  { job, activity, action } | null   what is waiting for confirmation (null = closed)
 *  - busy     boolean                            request in flight: buttons lock, spinner shows
 *  - onConfirm () => void
 *  - onCancel  () => void
 */
function describe(activity, action) {
  const status = (activity.activityStatus || "").toLowerCase();
  if (action === "STOP") {
    return {
      tone: "complete",
      Icon: Square,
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

export default function ConfirmActionDialog({ pending, busy = false, onConfirm, onCancel }) {
  const confirmRef = useRef(null);
  const dialogRef = useRef(null);
  const open = Boolean(pending);

  // Focus the confirm button on open, close on Escape, keep Tab inside the dialog.
  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    confirmRef.current?.focus();

    const onKey = (e) => {
      if (e.key === "Escape" && !busy) {
        e.stopPropagation();
        onCancel();
      } else if (e.key === "Tab" && dialogRef.current) {
        const items = dialogRef.current.querySelectorAll("button:not([disabled])");
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previouslyFocused?.focus?.();
    };
  }, [open, busy, onCancel]);

  if (!open) return null;

  const { job, activity, action } = pending;
  const d = describe(activity, action);
  const isGroup = activity.groupOrDeptName?.length > 0;
  const showLogbookNote = action === "STOP" && activity.logbook?.trim().length > 0;

  const notes = [];
  if (isGroup && action === "STOP") {
    notes.push({
      key: "group",
      Icon: Users,
      text: `This activity was started by someone in the group (${activity.groupOrDeptName}). Completing it will complete it for everyone.`,
    });
  }
  if (showLogbookNote) {
    notes.push({
      key: "logbook",
      Icon: BookOpen,
      text: `Logbook “${activity.logbook}” will be checked for unsaved data and required fields before completing.`,
    });
  }

  return ReactDOM.createPortal(
    <div className="jab-scope jab-confirm-overlay" onMouseDown={(e) => e.target === e.currentTarget && !busy && onCancel()}>
      <div
        ref={dialogRef}
        className="jab-confirm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="jab-confirm-title"
        aria-describedby="jab-confirm-lead"
      >
        <button className="jab-confirm__close" aria-label="Close" onClick={onCancel} disabled={busy}>
          <X size={16} />
        </button>

        <div className="jab-confirm__head">
          <span className={`jab-confirm__icon jab-confirm__icon--${d.tone}`}>
            <d.Icon size={20} fill={d.Icon === Square ? "currentColor" : "none"} />
          </span>
          <div>
            <h2 id="jab-confirm-title" className="jab-confirm__title">{d.title}</h2>
            <p id="jab-confirm-lead" className="jab-confirm__lead">{d.lead}</p>
          </div>
        </div>

        <div className="jab-confirm__summary">
          <div className="jab-confirm__activity">
            <span className="jab-confirm__seq">{String(activity.sequence ?? "").padStart(2, "0")}</span>
            <div className="jab-confirm__activity-text">
              <div className="jab-confirm__activity-name">{activity.activityName}</div>
              <div className="jab-confirm__activity-job">{job?.jobName || job?.jobID}</div>
            </div>
          </div>

          <dl className="jab-confirm__grid">
            <div>
              <dt>Scheduled</dt>
              <dd>
                {formatDateTime(activity.scheduledActivityStartTime)} – {formatDateTime(activity.scheduledActivityEndTime)}
              </dd>
            </div>
            {activity.logbook && (
              <div>
                <dt>Logbook</dt>
                <dd>{activity.logbook}</dd>
              </div>
            )}
          </dl>

          <div className="jab-confirm__transition" aria-label="Status change">
            <StatusBadge status={activity.activityStatus} />
            <span className="jab-confirm__arrow" aria-hidden="true">→</span>
            <StatusBadge status={d.nextStatus} />
          </div>
        </div>

        {notes.length > 0 && (
          <ul className="jab-confirm__notes">
            {notes.map(({ key, Icon, text }) => (
              <li key={key}>
                <Icon size={14} />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        )}

        <div className="jab-confirm__footer">
          <button className="jab-confirm__btn jab-confirm__btn--ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </button>
          <button
            ref={confirmRef}
            className={`jab-confirm__btn jab-confirm__btn--${d.tone}`}
            onClick={onConfirm}
            disabled={busy}
          >
            {busy && <Loader2 size={14} className="jab-confirm__spinner" />}
            {busy ? d.busyLabel : d.confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

import React, { useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { ClipboardCheck, Check, X, BookOpen, Loader2, MessageSquare } from "lucide-react";
import StatusBadge from "./StatusBadge";
import { formatDateTime } from "./formatters";
import "./ConfirmActionDialog.css";

/**
 * Confirmation dialog shown before every review action (start review / approve / reject).
 *
 * Props
 *  - pending  { job, activity, action } | null   what is waiting for confirmation (null = closed)
 *  - busy     boolean                            request in flight: buttons lock, spinner shows
 *  - onConfirm (remarks?: string) => void        remarks is the rejection reason (only sent for REJECT)
 *  - onCancel  () => void
 */
function describe(action) {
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

const REASON_MAX = 500;

export default function ConfirmActionDialog({ pending, busy = false, onConfirm, onCancel }) {
  const confirmRef = useRef(null);
  const reasonRef = useRef(null);
  const dialogRef = useRef(null);
  const open = Boolean(pending);
  const isReject = pending?.action === "REJECT";

  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");

  // A fresh dialog never shows the reason (or the error) of the previous one.
  useEffect(() => {
    setReason("");
    setReasonError("");
  }, [pending]);

  // Focus the reason box (reject) or the confirm button on open, close on Escape, keep Tab inside the dialog.
  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    (isReject ? reasonRef.current : confirmRef.current)?.focus();

    const onKey = (e) => {
      if (e.key === "Escape" && !busy) {
        e.stopPropagation();
        onCancel();
      } else if (e.key === "Tab" && dialogRef.current) {
        const items = dialogRef.current.querySelectorAll("button:not([disabled]), textarea:not([disabled])");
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
  }, [open, isReject, busy, onCancel]);

  if (!open) return null;

  const { job, activity, action } = pending;
  const d = describe(action);
  const performer = activity.groupOrDeptName?.length > 0 ? activity.groupOrDeptName : activity.performer;

  const notes = [];
  if (activity.logbook?.trim().length > 0 && action !== "REVIEW_START") {
    notes.push({
      key: "logbook",
      Icon: BookOpen,
      text: `Logbook “${activity.logbook}” is read-only. Open it from the list first if you have not checked the entries.`,
    });
  }
  if (isReject) {
    notes.push({
      key: "reason",
      Icon: MessageSquare,
      text: "The reason is saved as the activity's remarks, so the performer sees it.",
    });
  }

  const confirm = () => {
    if (isReject && !reason.trim()) {
      setReasonError("Enter the reason for rejecting this activity");
      reasonRef.current?.focus();
      return;
    }
    onConfirm(isReject ? reason.trim() : undefined);
  };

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
            <d.Icon size={20} />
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
              <dt>Performer</dt>
              <dd>{performer || "—"}</dd>
            </div>
            <div>
              <dt>Done</dt>
              <dd>
                {formatDateTime(activity.actualActivityStartTime)} – {formatDateTime(activity.actualActivityEndTime)}
              </dd>
            </div>
            {activity.logbook && (
              <div>
                <dt>Logbook</dt>
                <dd>{activity.logbook}</dd>
              </div>
            )}
            {activity.remarks && !isReject && (
              <div>
                <dt>Remarks</dt>
                <dd>{activity.remarks}</dd>
              </div>
            )}
          </dl>

          <div className="jab-confirm__transition" aria-label="Status change">
            <StatusBadge status={activity.activityStatus} />
            <span className="jab-confirm__arrow" aria-hidden="true">→</span>
            <StatusBadge status={d.nextStatus} />
          </div>
        </div>

        {isReject && (
          <div className="jab-confirm__reason">
            <label htmlFor="jab-confirm-reason">Reason for rejection</label>
            <textarea
              id="jab-confirm-reason"
              ref={reasonRef}
              value={reason}
              rows={3}
              maxLength={REASON_MAX}
              disabled={busy}
              placeholder="What should the performer correct?"
              aria-invalid={Boolean(reasonError)}
              aria-describedby={reasonError ? "jab-confirm-reason-error" : undefined}
              onChange={(e) => {
                setReason(e.target.value);
                if (reasonError) setReasonError("");
              }}
            />
            {reasonError && (
              <p id="jab-confirm-reason-error" className="jab-confirm__error" role="alert">
                {reasonError}
              </p>
            )}
          </div>
        )}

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
            onClick={confirm}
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

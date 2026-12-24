import React, { useEffect, useRef, useState } from "react";
import ReactDOM from "react-dom";
import { Loader2, X } from "lucide-react";
import StatusBadge from "./StatusBadge";
import { useBoardRole } from "./BoardRoleContext";
import "./ConfirmActionDialog.css";

/**
 * Confirmation dialog shown before every activity update. Performers see start / restart / complete, reviewers see
 * start review / approve / reject (with a reason): that wording lives in the role's `confirm` config
 * (performer/confirmConfig.js, reviewer/confirmConfig.js); the dialog itself is the same.
 *
 * role.confirm
 *   describe(activity, action) -> { tone, Icon, iconFilled?, title, lead, confirmLabel, busyLabel, nextStatus }
 *   notes(activity, action)    -> [{ key, Icon, text }]            small hints under the summary
 *   rows(activity, action)     -> [{ key, label, value }]          the label / value grid in the summary
 *   subject(item, job)         -> { seq, name, sub, status }       optional: what the summary header shows. Default is the
 *                                 activity (sequence, name, job name, status); `seq: null` hides the number badge
 *   reason                     -> null, or { action, label, placeholder, requiredMessage, maxLength }, or a list of those
 *                                 asks for a text before that action is confirmed (the reviewer's rejection reason)
 *
 *   choice(item, action)       -> optional: null, or { label, options: [{ value, label }] } shown as a drop-down; the
 *                                 chosen value is the 3rd argument of describe() and the 2nd of onConfirm()
 *
 * Props
 *  - pending  { job, activity?, action } | null  what is waiting for confirmation (null = closed). A job-level
 *                                                decision (job reviewer) has no `activity`: the job itself is the subject.
 *  - busy     boolean                            request in flight: buttons lock, spinner shows
 *  - onConfirm (remarks?: string, choice?) => void        remarks is only passed when the role's `reason` applies
 *  - onCancel  () => void
 */
export default function ConfirmActionDialog({ pending, busy = false, onConfirm, onCancel }) {
  const { confirm: config } = useBoardRole();
  const confirmRef = useRef(null);
  const reasonRef = useRef(null);
  const dialogRef = useRef(null);
  const open = Boolean(pending);

  // `reason` is one entry or a list of them (one per action that needs a text).
  const reasonConfig = [].concat(config.reason ?? []).find((r) => r.action === pending?.action) ?? null;
  const needsReason = Boolean(reasonConfig);

  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState("");
  const [picked, setPicked] = useState(0); // index into the choice options

  // A fresh dialog never shows the reason (or the error) of the previous one.
  useEffect(() => {
    setReason("");
    setReasonError("");
    setPicked(0);
  }, [pending]);

  // Focus the reason box (when one is asked for) or the confirm button on open, close on Escape, keep Tab inside the dialog.
  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    (needsReason ? reasonRef.current : confirmRef.current)?.focus();

    const onKey = (e) => {
      if (e.key === "Escape" && !busy) {
        e.stopPropagation();
        onCancel();
      } else if (e.key === "Tab" && dialogRef.current) {
        const items = dialogRef.current.querySelectorAll("button:not([disabled]), textarea:not([disabled]), select:not([disabled])");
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
  }, [open, needsReason, busy, onCancel]);

  if (!open) return null;

  const { job, action } = pending;
  const item = pending.activity ?? job; // activity-level decision, or the job itself for the job reviewer
  const choiceConfig = config.choice?.(item, action) ?? null;
  const choiceValue = choiceConfig?.options[picked]?.value;
  const d = config.describe(item, action, choiceValue);
  const notes = config.notes(item, action);
  const rows = config.rows(item, action);
  const subject = config.subject
    ? config.subject(item, job)
    : {
        seq: String(item.sequence ?? "").padStart(2, "0"),
        name: item.activityName,
        sub: job?.jobName || job?.jobID,
        status: item.activityStatus,
      };

  const confirm = () => {
    if (needsReason && !reason.trim()) {
      setReasonError(reasonConfig.requiredMessage);
      reasonRef.current?.focus();
      return;
    }
    onConfirm(needsReason ? reason.trim() : undefined, choiceValue);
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
            <d.Icon size={20} fill={d.iconFilled ? "currentColor" : "none"} />
          </span>
          <div>
            <h2 id="jab-confirm-title" className="jab-confirm__title">{d.title}</h2>
            <p id="jab-confirm-lead" className="jab-confirm__lead">{d.lead}</p>
          </div>
        </div>

        <div className="jab-confirm__summary">
          <div className="jab-confirm__activity">
            {subject.seq != null && <span className="jab-confirm__seq">{subject.seq}</span>}
            <div className="jab-confirm__activity-text">
              <div className="jab-confirm__activity-name">{subject.name}</div>
              <div className="jab-confirm__activity-job">{subject.sub}</div>
            </div>
          </div>

          <dl className="jab-confirm__grid">
            {rows.map(({ key, label, value }) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>

          <div className="jab-confirm__transition" aria-label="Status change">
            <StatusBadge status={subject.status} />
            <span className="jab-confirm__arrow" aria-hidden="true">→</span>
            <StatusBadge status={d.nextStatus} />
          </div>
        </div>

        {choiceConfig && (
          <div className="jab-confirm__reason">
            <label htmlFor="jab-confirm-choice">{choiceConfig.label}</label>
            <select id="jab-confirm-choice" value={picked} disabled={busy} onChange={(e) => setPicked(Number(e.target.value))}>
              {choiceConfig.options.map((o, i) => (
                <option key={o.value} value={i}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {needsReason && (
          <div className="jab-confirm__reason">
            <label htmlFor="jab-confirm-reason">{reasonConfig.label}</label>
            <textarea
              id="jab-confirm-reason"
              ref={reasonRef}
              value={reason}
              rows={3}
              maxLength={reasonConfig.maxLength}
              disabled={busy}
              placeholder={reasonConfig.placeholder}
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

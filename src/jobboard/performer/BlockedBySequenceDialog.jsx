import React, { useEffect, useMemo, useRef } from "react";
import ReactDOM from "react-dom";
import { Lock, X, ArrowDown, UserCheck } from "lucide-react";
import StatusBadge from "../shared/StatusBadge";
import { getBlockingChain } from "./blockingChain";
import "../shared/ConfirmActionDialog.css";
import "./BlockedBySequenceDialog.css";

/**
 * Shown when the user presses Start on an activity that is still blocked by sequence.
 * Lists the unfinished activities in front of it, in the order they have to be completed.
 *
 * Props
 *  - blocked  { job, activity } | null   (null = closed)
 *  - onClose  () => void
 */
export default function BlockedBySequenceDialog({ blocked, onClose }) {
  const closeRef = useRef(null);
  const open = Boolean(blocked);

  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    closeRef.current?.focus();
    const onKey = (e) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  const chain = useMemo(
    () => (blocked ? getBlockingChain(blocked.activity, blocked.job?.activities, blocked.job?.connections) : null),
    [blocked],
  );

  if (!open) return null;
  const { job, activity } = blocked;
  const total = chain.steps.reduce((n, s) => n + s.length, 0);

  return ReactDOM.createPortal(
    <div className="jab-scope jab-confirm-overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="jab-confirm jab-blocked" role="alertdialog" aria-modal="true" aria-labelledby="jab-blocked-title">
        <button ref={closeRef} className="jab-confirm__close" aria-label="Close" onClick={onClose}>
          <X size={16} />
        </button>

        <div className="jab-confirm__head">
          <span className="jab-confirm__icon jab-blocked__icon">
            <Lock size={20} />
          </span>
          <div>
            <h2 id="jab-blocked-title" className="jab-confirm__title">Unable to start due to sequence</h2>
            <p className="jab-confirm__lead">
              {total > 0
                ? `${total} earlier ${total === 1 ? "activity has" : "activities have"} to be finished first, in this order:`
                : "The server reports this activity as not yet available, but no unfinished activity was found before it. Refresh and try again."}
            </p>
          </div>
        </div>

        <ol className="jab-blocked__chain">
          {chain.steps.map((step, i) => (
            <li key={i} className="jab-blocked__step">
              {step.length > 1 && <span className="jab-blocked__parallel">Can be done in parallel</span>}
              {step.map((a) => {
                const performer = a.groupOrDeptName?.length > 0 ? a.groupOrDeptName : a.performer;
                const direct = chain.directIds.has(a.activityId);
                return (
                  <div key={a.activityId} className={`jab-blocked__item ${i === 0 ? "jab-blocked__item--first" : ""}`}>
                    <span className="jab-confirm__seq">{String(a.sequence ?? "").padStart(2, "0")}</span>
                    <div className="jab-blocked__text">
                      <div className="jab-confirm__activity-name">{a.activityName}</div>
                      <div className="jab-blocked__meta">
                        {performer || "Unassigned"}
                        {a.mine && (
                          <span className="jab-blocked__you">
                            <UserCheck size={10} /> You
                          </span>
                        )}
                        {direct && <span className="jab-blocked__tag">Directly before</span>}
                      </div>
                    </div>
                    <StatusBadge status={a.activityStatus} />
                  </div>
                );
              })}
              <ArrowDown size={14} className="jab-blocked__arrow" aria-hidden="true" />
            </li>
          ))}

          <li className="jab-blocked__step">
            <div className="jab-blocked__item jab-blocked__item--target">
              <span className="jab-confirm__seq">{String(activity.sequence ?? "").padStart(2, "0")}</span>
              <div className="jab-blocked__text">
                <div className="jab-confirm__activity-name">{activity.activityName}</div>
                <div className="jab-blocked__meta">{job?.jobName || job?.jobID} · cannot start yet</div>
              </div>
              <Lock size={14} className="jab-blocked__lock" />
            </div>
          </li>
        </ol>

        {chain.source === "sequence" && total > 0 && (
          <p className="jab-blocked__note">Based on activity sequence numbers; this job has no connections defined.</p>
        )}

        <div className="jab-confirm__footer">
          <button className="jab-confirm__btn jab-confirm__btn--start" onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

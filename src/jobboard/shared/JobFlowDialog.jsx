import React, { lazy, Suspense, useEffect, useMemo, useRef } from "react";
import ReactDOM from "react-dom";
import { X, GitBranch } from "lucide-react";
import StatusBadge from "./StatusBadge";
import PriorityTag from "./PriorityTag";
import SectionLoader from "./SectionLoader";
import FlowLegend from "./FlowLegend";
import { useJobDetail } from "./useJobActivityData";
import { useBoardRole } from "./BoardRoleContext";
import "./JobFlowDialog.css";

// React Flow itself is only downloaded when someone opens a flow.
const ActivityFlow = lazy(() => import("./ActivityFlow"));

const isDone = (a) => (a.activityStatus || "").trim().toLowerCase() === "completed";

/**
 * Popup with the read-only flow of one job, opened from the "View flow" button on a job card.
 * The job list carries no activities, so the job is fetched here (GET /jobs/{jobId}) when the popup opens.
 *
 * Layout: header (title + close) / meta bar (status, priority, progress) / flow canvas / legend footer.
 * Full-screen on phones, a centred panel on larger screens.
 *
 * Props
 *  - job     the job card record being shown (null = closed)
 *  - onClose () => void
 */
export default function JobFlowDialog({ job, onClose }) {
  const role = useBoardRole();
  const open = Boolean(job);
  const closeRef = useRef(null);
  const pressedOnOverlay = useRef(false);
  const { jobDetail, loading, error } = useJobDetail(role.source, job?.jobID);

  // Close on Escape, focus the close button, lock page scroll while open, restore focus afterwards.
  useEffect(() => {
    if (!open) return undefined;
    const previouslyFocused = document.activeElement;
    closeRef.current?.focus();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previousOverflow;
      previouslyFocused?.focus?.();
    };
  }, [open, onClose]);

  const activities = jobDetail?.activities;
  const progress = useMemo(() => {
    if (!activities?.length) return null;
    const done = activities.filter(isDone).length;
    return { done, total: activities.length, pct: Math.round((done / activities.length) * 100) };
  }, [activities]);

  if (!open) return null;

  const title = job.jobName || job.jobID;
  const status = jobDetail?.jobStatus ?? job.jobStatus;
  const priority = jobDetail?.priority ?? job.priority;

  // Only a press that starts AND ends on the backdrop closes the popup, so dragging the canvas or selecting
  // text and releasing outside the panel doesn't dismiss it by accident.
  const backdropProps = {
    onMouseDown: (e) => {
      pressedOnOverlay.current = e.target === e.currentTarget;
    },
    onMouseUp: (e) => {
      if (pressedOnOverlay.current && e.target === e.currentTarget) onClose();
      pressedOnOverlay.current = false;
    },
  };

  return ReactDOM.createPortal(
    // Rendered in a portal, so the overlay carries .jab-scope itself to pick up the design tokens.
    <div className="jab-scope jab-flow-dialog-overlay" {...backdropProps}>
      <div className="jab-flow-dialog" role="dialog" aria-modal="true" aria-label={`Activity flow of ${title}`}>
        <header className="jab-flow-dialog__head">
          <span className="jab-flow-dialog__icon" aria-hidden="true">
            <GitBranch size={16} />
          </span>
          <div className="jab-flow-dialog__titles">
            <p className="jab-flow-dialog__eyebrow">Activity flow</p>
            <h3 className="jab-flow-dialog__title" title={`${title} (${job.jobID})`}>
              <span className="jab-flow-dialog__name">{title}</span>
              <span className="jab-flow-dialog__id">{job.jobID}</span>
            </h3>
          </div>
          <button ref={closeRef} type="button" className="jab-flow-dialog__close" aria-label="Close" onClick={onClose}>
            <X size={18} />
          </button>
        </header>

        <div className="jab-flow-dialog__meta">
          <div className="jab-flow-dialog__badges">
            <StatusBadge status={status} />
            <PriorityTag priority={priority} />
          </div>
          {progress && (
            <div className="jab-flow-dialog__progress" role="group" aria-label="Completion">
              <span className="jab-flow-dialog__progress-text">
                {progress.done} of {progress.total} completed
              </span>
              <span className="jab-flow-dialog__bar" aria-hidden="true">
                <span className="jab-flow-dialog__bar-fill" style={{ width: `${progress.pct}%` }} />
              </span>
            </div>
          )}
        </div>

        <div className="jab-flow-dialog__body">
          {loading && <SectionLoader text="Loading flow…" />}
          {error && (
            <p className="jab-flow-dialog__error" role="alert">
              Couldn't load the flow: {error}
            </p>
          )}
          {jobDetail && (
            <Suspense fallback={<SectionLoader text="Loading flow…" />}>
              <ActivityFlow readOnly showLegend={false} activities={jobDetail.activities} connections={jobDetail.connections} />
            </Suspense>
          )}
        </div>

        {jobDetail && jobDetail.activities?.length > 0 && (
          <footer className="jab-flow-dialog__foot">
            <FlowLegend className="jab-flow__legend--bar" />
          </footer>
        )}
      </div>
    </div>,
    document.body,
  );
}

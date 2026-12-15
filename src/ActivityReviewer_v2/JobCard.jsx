import React from "react";
import { Info, ListChecks, Hourglass, GitBranch, ClipboardCheck } from "lucide-react";
import StatusBadge from "./StatusBadge";
import "./JobCard.css";
import { getActivityStats, PriorityTag, ProgressBar, Tooltip } from "./performerShared";

// One card = one JobDetails record. Selecting a card is what drives
// which job's activities are shown in ActivitiesPanel — the card
// itself never reveals activities.
//
// The card only surfaces what's relevant for scanning a job at a
// glance (who's on it right now, how many activities remain) — the
// full field dump (assigner, approver, exact timestamps, etc.) lives
// one tap away in DetailPanel via the info button.
export default function JobCard({ job, isSelected, onSelect, onShowDetail, onShowFlow }) {
  const stats = getActivityStats(job); // null = no activity data for this job
  const totalActivities = stats ? stats.total : "—";
  const remaining = stats ? stats.remaining : "—";

  const needsReview = stats ? stats.remaining > 0 : false; // activities waiting for MY decision

  return (
    <div
      className={`jab-job-card ${isSelected ? "jab-job-card--selected" : ""} ${needsReview ? "jab-job-card--attention" : ""}`}
      onClick={() => onSelect(job)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect(job);
        }
      }}
    >
      <div className="jab-job-card__top">
        <div className="jab-job-card__title-block">
          <div className="jab-job-card__title-line">
            <span className="jab-job-card__name">{job.jobName}</span>
            {job.adhoc && <span className="jab-job-card__adhoc">Adhoc</span>}
          </div>
          <span className="jab-job-card__id">{job.jobID}</span>
        </div>

        {onShowFlow && (
          <Tooltip content="View activity flow">
            <button
              className="jab-job-card__detail-btn"
              aria-label="View activity flow"
              onClick={(e) => {
                e.stopPropagation();
                onShowFlow(job);
              }}
            >
              <GitBranch size={14} />
            </button>
          </Tooltip>
        )}

        <Tooltip content="View job details">
          <button
            className="jab-job-card__detail-btn"
            aria-label="View job details"
            onClick={(e) => {
              e.stopPropagation();
              onShowDetail(job);
            }}
          >
            <Info size={14} />
          </button>
        </Tooltip>
      </div>

      <div className="jab-job-card__badges">
        <StatusBadge status={job.jobStatus} />
        <PriorityTag priority={job.priority} />
        {needsReview && (
          <span className="jab-job-card__attention">
            <ClipboardCheck size={11} />
            Needs review
          </span>
        )}
      </div>


      <div className="jab-job-card__stats">
        <div className="jab-job-card__stat">
          <ListChecks size={13} />
          <span>
            <strong>{totalActivities}</strong> to review
          </span>
        </div>
        <div className={`jab-job-card__stat ${needsReview ? "jab-job-card__stat--attention" : ""}`}>
          <Hourglass size={13} />
          <span>
            <strong>{remaining}</strong> awaiting review
          </span>
        </div>
        
      </div>

      <div className="jab-job-card__footer">
        <ProgressBar value={job.progress ?? stats?.percent ?? 0} />
      </div>
    </div>
  );
}

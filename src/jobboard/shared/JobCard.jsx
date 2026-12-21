import React from "react";
import { Info, ListChecks, Hourglass, GitBranch } from "lucide-react";
import StatusBadge from "./StatusBadge";
import Tooltip from "./Tooltip";
import PriorityTag from "./PriorityTag";
import ProgressBar from "./ProgressBar";
import { getActivityStats } from "./jobActivityStats";
import { useBoardRole } from "./BoardRoleContext";
import "./JobCard.css";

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

  const { jobCard } = useBoardRole();
  const attention = jobCard.attention(stats, job); // reviewer: activities waiting for MY decision; job reviewer: the job waits for my decision

  return (
    <div
      className={`jab-job-card ${isSelected ? "jab-job-card--selected" : ""} ${attention ? "jab-job-card--attention" : ""}`}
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
        {attention && jobCard.attentionBadge && (
          <span className="jab-job-card__attention">
            {jobCard.AttentionIcon && <jobCard.AttentionIcon size={11} />}
            {jobCard.attentionBadge}
          </span>
        )}
      </div>


      <div className="jab-job-card__stats">
        <div className="jab-job-card__stat">
          <ListChecks size={13} />
          <span>
            <strong>{totalActivities}</strong> {jobCard.totalLabel}
          </span>
        </div>
        <div className={`jab-job-card__stat ${attention ? "jab-job-card__stat--attention" : ""}`}>
          <Hourglass size={13} />
          <span>
            <strong>{remaining}</strong> {jobCard.remainingLabel}
          </span>
        </div>
        
      </div>

      <div className="jab-job-card__footer">
        <ProgressBar value={job.progress ?? stats?.percent ?? 0} />
      </div>
    </div>
  );
}

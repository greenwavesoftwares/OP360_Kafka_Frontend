import React from "react";
import { MessageSquare, Info, UserCheck, Clock, Wrench } from "lucide-react";
import StatusBadge from "./StatusBadge";
import { ActivityActions } from "./ActivityRow";
import { formatDateTime, isLogbookOpenable, isInReview } from "./formatters";
import "./ActivityCard.css";
import { Avatar, Tooltip } from "./performerShared";

// One card = one ActivityDetails record belonging to the selected
// job. This is the small-screen counterpart to ActivityRow — same
// data and actions, laid out for a single narrow column instead of
// a table row. `isReviewer` marks a card as belonging to the signed-in
// reviewer, so it can be visually highlighted in the list.
export default function ActivityCard({ activity, onAdvance, onShowDetail, onLogbookClick, isReviewer, busy = false, locked = false }) {
  const performerName = activity.groupOrDeptName?.length > 0 ? activity.groupOrDeptName : activity.performer;
  const performerType = activity.groupOrDeptName?.length > 0 ? "Group" : "Individual";

  return (
    <div className={`jab-activity-card ${isReviewer ? "jab-activity-card--mine" : ""} ${isReviewer && isInReview(activity.activityStatus) ? "jab-activity-card--awaiting" : ""}`}>
      <div className="jab-activity-card__top">
        <span className="jab-activity-card__seq">{String(activity.sequence).padStart(2, "0")}</span>
        <div className="jab-activity-card__title-block">
          <div className="jab-activity-card__name">
            {activity.activityName}
            {activity.remarks && (
              <Tooltip content={activity.remarks}>
                <MessageSquare size={12} className="jab-activity-card__remark-icon" />
              </Tooltip>
            )}
          </div>
        </div>
        <Tooltip content="View activity details">
          <button className="jab-activity-card__detail-btn" aria-label="View activity details" onClick={() => onShowDetail(activity)}>
            <Info size={14} />
          </button>
        </Tooltip>
      </div>

      <div className="jab-activity-card__badges">
        <StatusBadge status={activity.activityStatus} />
        {isReviewer && (
          <Tooltip content="You review this activity">
            <span className="jab-activity-card__mine-badge">
              <UserCheck size={11} />
              You
            </span>
          </Tooltip>
        )}
      </div>

      <div className="jab-activity-card__people">
        <Tooltip content={`Performer: ${performerName || "Unassigned"}`}>
          <div className="jab-activity-card__person">
            <span className="jab-activity-card__person-label">Performer</span>
            <div className="jab-activity-card__person-body">
              <Avatar name={performerName} type={performerType} size={22} tooltip={false} />
              <span className="jab-activity-card__performer-name">{performerName || "Unassigned"}</span>
              {performerType === "Group" && <span className="jab-activity-card__performer-tag">Group</span>}
            </div>
          </div>
        </Tooltip>

        <Tooltip content={`Reviewer: ${activity.approver || "Not assigned"}`}>
          <div className="jab-activity-card__person">
            <span className="jab-activity-card__person-label">Reviewer</span>
            <div className="jab-activity-card__person-body">
              <Avatar name={activity.approver} type="Individual" size={22} tooltip={false} />
              {activity.approver && <span className="jab-activity-card__performer-name">{activity.approver}</span>}
            </div>
          </div>
        </Tooltip>
      </div>

      <div className="jab-activity-card__meta">
        <div className="jab-activity-card__meta-item">
          <Wrench size={12} />
          {activity.logbook && !locked && isLogbookOpenable(activity) ? (
            <button
              type="button"
              className="jab-activity-card__logbook-link"
              onClick={(e) => {
                e.stopPropagation();
                onLogbookClick?.(activity);
              }}
            >
              {activity.logbook}
            </button>
          ) : activity.logbook ? (
            <span>{activity.logbook}</span>
          ) : (
            <span>—</span>
          )}
        </div>
        <div className="jab-activity-card__meta-item">
          <Clock size={12} />
          <span>
            {formatDateTime(activity.scheduledActivityStartTime)} – {formatDateTime(activity.scheduledActivityEndTime)}
          </span>
        </div>
        {(activity.actualActivityStartTime || activity.actualActivityEndTime) && (
          <div className="jab-activity-card__meta-item jab-activity-card__meta-item--muted">
            <span>
              Actual: {formatDateTime(activity.actualActivityStartTime)} – {formatDateTime(activity.actualActivityEndTime)}
            </span>
          </div>
        )}
        <div className="jab-activity-card__meta-item jab-activity-card__meta-item--muted">
          <span>{activity.duration} min</span>
        </div>
      </div>

      <div className="jab-activity-card__footer">
        <ActivityActions activity={activity} isReviewer={isReviewer} busy={busy} locked={locked} labelled onShowDetail={onShowDetail} onAdvance={(action) => onAdvance(activity, action)} />
      </div>
    </div>
  );
}

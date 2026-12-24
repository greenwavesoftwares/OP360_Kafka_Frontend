import React, { useRef } from "react";
import { Play, Square, MessageSquare, Info, UserCheck, Paperclip } from "lucide-react";
import Tooltip from "../shared/Tooltip";
import StatusBadge from "../shared/StatusBadge";
import Avatar from "../shared/Avatar";
import { formatDateTime, isLogbookOpenable } from "../shared/formatters";
import "../shared/ActivityRow.css";

/**
 * Start/stop button for one activity. `onAdvance` receives the action to perform
 * ("START" | "STOP"); the server decides the resulting status and stamps the times.
 *
 * Shown only for the user's own activities in Not Started, Started or Rejected state; every other
 * state shows "—". The button is not disabled when the activity is blocked by sequence: the click
 * is handled by the board, which shows a toast. `busy` disables it while a request is in flight.
 */
export function ActivityActions({ activity, onAdvance, isMine, busy = false, locked = false, attachLocked = false, onAttachFile, onShowDetail }) {
  const fileInput = useRef(null);
  const s = (activity.activityStatus || "").toLowerCase();
  const running = s === "started";
  const canStart = s === "not started" || s === "rejected";
  const canAct = !locked && isMine && (running || canStart);
  const hasAttachment = Boolean(activity.attachmentName);

  // The attachment mark lives here and nowhere else. While the activity is running, the performer's paperclip
  // button doubles as the mark (highlighted when a file exists, click = add / replace). In every other state
  // the mark is a read-only indicator that opens the detail panel, so it is visible even when no action is available.
  const canAttach = canAct && running && !attachLocked && Boolean(onAttachFile);
  const showMark = hasAttachment && !canAttach;

  if (!canAct && !showMark) return <span className="jab-activity-action-none">—</span>;

  const tip = running ? "Mark complete" : s === "rejected" ? "Restart activity" : "Start activity";
  const attachTip = hasAttachment ? `Replace attachment (${activity.attachmentName})` : "Add attachment";

  return (
    <span className="jab-activity-action-group">
      {canAct && (
        <Tooltip content={tip}>
          <button
            className={`jab-activity-action ${running ? "jab-activity-action--complete" : "jab-activity-action--start"}`}
            aria-label={tip}
            disabled={busy}
            onClick={() => onAdvance(running ? "STOP" : "START")}
          >
            {running ? <Square size={12} fill="currentColor" /> : <Play size={12} />}
          </button>
        </Tooltip>
      )}
      {canAttach && (
        <>
          <input
            ref={fileInput}
            type="file"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onAttachFile(activity, file);
            }}
          />
          <Tooltip content={attachTip}>
            <button
              className={`jab-activity-action jab-activity-action--attach ${hasAttachment ? "jab-activity-action--attached" : ""}`}
              aria-label={attachTip}
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              <Paperclip size={12} />
            </button>
          </Tooltip>
        </>
      )}
      {showMark && (
        <Tooltip content={`Attachment: ${activity.attachmentName}`}>
          <button
            type="button"
            className="jab-activity-action jab-activity-action--attach jab-activity-action--attached"
            aria-label="Has attachment, open details"
            onClick={() => onShowDetail?.(activity)}
          >
            <Paperclip size={12} />
          </button>
        </Tooltip>
      )}
    </span>
  );
}

// One row = one ActivityDetails record belonging to the selected job.
// `isMine` marks a row as belonging to the signed-in performer, so
// it can be visually highlighted in the list.
export default function ActivityRow({ activity, onAdvance, onAttachFile, onShowDetail, onLogbookClick, isMine, busy = false, locked = false, attachLocked = false }) {
  return (
    <tr className={`jab-activity-row ${isMine ? "jab-activity-row--mine" : ""}`}>
      <td className="jab-activity-row__seq">{String(activity.sequence).padStart(2, "0")}</td>

      <td>
        <div className="jab-activity-row__name">
          {activity.activityName}
          {activity.remarks && (
            <Tooltip content={activity.remarks}>
              <MessageSquare size={12} className="jab-activity-row__remark-icon" />
            </Tooltip>
          )}
        </div>
      </td>

      <td>
        <div className="jab-activity-row__people">
          <Avatar name={activity.groupOrDeptName?.length>0?activity.groupOrDeptName:activity.performer} type={activity.groupOrDeptName?.length>0?"Group":"Individual"} size={22} />
          {isMine && (
            <Tooltip content="Assigned to you">
              <span className="jab-activity-row__mine-badge">
                <UserCheck size={11} />
                You
              </span>
            </Tooltip>
          )}
        </div>
      </td>
      <td>
        <div className="jab-activity-row__people">
          <Avatar name={activity.approver} type={"Individual"} size={22} />
        </div>
      </td>

      <td className="jab-activity-row__muted">
        {activity.logbook && !locked && isLogbookOpenable(activity) ? (
          <button
            type="button"
            className="jab-activity-row__logbook-link"
            onClick={(e) => {
              e.stopPropagation();
              onLogbookClick?.(activity);
            }}
          >
            {activity.logbook}
          </button>
        ) : activity.logbook ? (
          activity.logbook
        ) : (
          "—"
        )}
      </td>
      <td className="jab-activity-row__muted">{formatDateTime(activity.scheduledActivityStartTime)}</td>
      <td className="jab-activity-row__muted">{formatDateTime(activity.scheduledActivityEndTime)}</td>
      <td className="jab-activity-row__muted">{formatDateTime(activity.actualActivityStartTime)}</td>
      <td className="jab-activity-row__muted">{formatDateTime(activity.actualActivityEndTime)}</td>

      <td>
        <StatusBadge status={activity.activityStatus} />
      </td>

      <td>
        <ActivityActions activity={activity} isMine={isMine} busy={busy} locked={locked} attachLocked={attachLocked} onAttachFile={onAttachFile} onShowDetail={onShowDetail} onAdvance={(action) => onAdvance(activity, action)} />
      </td>

      <td>
        <Tooltip content="View activity details">
          <button className="jab-activity-row__detail-btn" aria-label="View activity details" onClick={() => onShowDetail(activity)}>
            <Info size={13} />
          </button>
        </Tooltip>
      </td>
    </tr>
  );
}
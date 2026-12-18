import React, { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ListChecks, ArrowLeft, Wrench, UserCheck, X, Lock, List, GitBranch, RefreshCw, Play } from "lucide-react";
import ActivityRow from "./ActivityRow";
import ActivityCard from "./ActivityCard";
import StatusBadge from "./StatusBadge";
import PriorityTag from "./PriorityTag";
import Avatar from "./Avatar";
import Tooltip from "./Tooltip";
import ActivityFilterBar, {
  ActivityFilterChip,
  EMPTY_ACTIVITY_FILTERS,
  buildActivityFilterOptions,
  applyActivityFilters,
  isActivityFilterActive,
} from "./ActivityFilterBar";
import { isMyActivity, isJobLocked, isAttachmentLocked, isExecutableActivity } from "./formatters";
import "./ActivitiesPanel.css";
import SectionLoader from "./SectionLoader";

// The flow view pulls in React Flow, so it is only downloaded when someone opens it.
const ActivityFlow = lazy(() => import("./ActivityFlow"));

// Which presentation of the activities is shown. Kept in the URL (?view=flow) so it survives the trip to the
// logbook form and back, like ?job= does.
export const VIEW_PARAM = "view";
const VIEWS = { LIST: "list", FLOW: "flow" };

const COLUMNS = ["Seq", "Activity", "Performer", "Reviewer", "Logbook", "Sched. start", "Sched. end", "Actual start", "Actual end", "Status", "Actions", ""];

// Which filter field (if any) a given column header owns, and which side
// its popover should hang from. Columns past the halfway point align
// their popover to the right so it doesn't overflow the table's edge.
// "Logbook" carries the "asset" filter since that's the closest visible
// column to the underlying data it searches (see ActivityFilterBar).
const COLUMN_FILTER_FIELDS = {
  Seq: { key: "seq", label: "Seq", align: "left" },
  Activity: { key: "name", label: "Activity", align: "left" },
  Performer: { key: "performer", label: "Performer", align: "left" },
  Reviewer: { key: "reviewer", label: "Reviewer", align: "left" },
  Logbook: { key: "logbook", label: "Logbook", align: "left" },
  "Sched. start": { key: "startDate", label: "Scheduled start", align: "right" },
  "Sched. end": { key: "endDate", label: "Scheduled end", align: "right" },
  Status: { key: "status", label: "Status", align: "right" },
};

function RefreshButton({ onRefresh, refreshing = false }) {
  return (
    <button
      type="button"
      className="jab-activities-panel__refresh"
      onClick={onRefresh}
      disabled={refreshing}
      aria-label="Refresh activities"
      title="Refresh activities"
    >
      <RefreshCw size={14} className={refreshing ? "jab-spin" : ""} />
    </button>
  );
}

function BackButton({ onBack, onRefresh, refreshing = false }) {
  const back = (
    <button type="button" className="jab-activities-panel__back" onClick={onBack}>
      <ArrowLeft size={14} />
      Back to jobs
    </button>
  );
  if (!onRefresh) return back;
  return (
    <div className="jab-activities-panel__topbar">
      {back}
      <RefreshButton onRefresh={onRefresh} refreshing={refreshing} />
    </div>
  );
}

// Renders the ActivityDetails list that belongs to the selected job
// (fetched by the board via GET /jobs/{jobId}). While that request is in
// flight, or if it fails, the panel shows a status message instead.
export default function ActivitiesPanel({
  job,
  loading = false,
  error = null,
  onAdvanceActivity,
  onAttachFile,
  onShowDetail,
  onLogbookClick,
  onBack,
  onRefresh,
  refreshing = false,
  currentPerformer,
  busyActivityId = null, // activity whose start/stop request is in flight
}) {
  const [filters, setFilters] = useState(EMPTY_ACTIVITY_FILTERS);
  const [mineOnly, setMineOnly] = useState(false); // show only the activities assigned to me
  const [executableOnly, setExecutableOnly] = useState(false); // show only the activities I can start / complete right now
  const [searchParams, setSearchParams] = useSearchParams();
  const view = searchParams.get(VIEW_PARAM) === VIEWS.FLOW ? VIEWS.FLOW : VIEWS.LIST;
  const setView = (next) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (next === VIEWS.FLOW) params.set(VIEW_PARAM, next);
        else params.delete(VIEW_PARAM);
        return params;
      },
      { replace: true },
    );

  // Reset filters whenever a different job is opened, so a filter set on
  // one job can't silently hide every row of the next one.
  const jobId = job?.jobID;
  const defaultAppliedFor = useRef(null);
  useEffect(() => {
    setFilters(EMPTY_ACTIVITY_FILTERS);
    setMineOnly(false);
    setExecutableOnly(false);
    defaultAppliedFor.current = null;
  }, [jobId]);

  // The backend flags assignment with `mine`; fall back to name matching if it's absent.
  const isMine = useCallback((a) => a.mine ?? isMyActivity(a, currentPerformer), [currentPerformer]);

  // Default view, decided once per opened job when its activities have arrived (never again, so finishing the last
  // executable activity does not make the list jump): the activities I can execute now; if there are none, the
  // activities assigned to me; if there are none of those either, the full list instead of an empty screen.
  useEffect(() => {
    if (!jobId || loading || error || defaultAppliedFor.current === jobId) return;
    defaultAppliedFor.current = jobId;
    const acts = job?.activities ?? [];
    const locked = isJobLocked(job);
    const hasExecutable = acts.some((a) => isExecutableActivity(a, isMine(a), locked));
    setExecutableOnly(hasExecutable);
    setMineOnly(!hasExecutable && acts.some(isMine));
  }, [jobId, job, loading, error, isMine]);

  const activities = useMemo(() => job?.activities ?? [], [job]);

  // Options are derived from this job's own activities, so the lists
  // never offer choices that can't match anything in the current view.
  const filterOptions = useMemo(() => buildActivityFilterOptions(activities), [activities]);
  const filteredActivities = useMemo(
    () => {
      const locked = isJobLocked(job);
      return applyActivityFilters(activities, filters).filter(
        (a) => (!mineOnly || isMine(a)) && (!executableOnly || isExecutableActivity(a, isMine(a), locked)),
      );
    },
    [activities, filters, mineOnly, executableOnly, isMine, job],
  );

  if (loading) {
    return (
      <div className="jab-activities-panel">
        <BackButton onBack={onBack} />
        <SectionLoader text="Loading activities…" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="jab-activities-panel jab-activities-panel--empty" role="alert">
        <BackButton onBack={onBack} onRefresh={onRefresh} refreshing={refreshing} />
        <p className="jab-activities-panel__empty-title">Couldn't load activities</p>
        <p className="jab-activities-panel__empty-sub">{error}</p>
      </div>
    );
  }

  if (!job) return null;

  const hasActivities = activities.length > 0;
  // Rejected / Aborted job: view-only (detail buttons still work).
  const locked = isJobLocked(job);
  const attachLocked = isAttachmentLocked(job);
  const myCount = activities.filter(isMine).length;
  const executableCount = activities.filter((a) => isExecutableActivity(a, isMine(a), locked)).length;
  const emptyMessage = !hasActivities
    ? "This job has no activities yet."
    : filteredActivities.length === 0
      ? executableOnly
        ? "Nothing is ready for you to execute right now."
        : "No activities match the current filters."
      : null;

  const clearFilters = () => setFilters(EMPTY_ACTIVITY_FILTERS);
  // action: "START" | "STOP"
  const advance = (a, action) => onAdvanceActivity(job, a, action);
  const attach = (a, file) => onAttachFile?.(job, a, file);

  return (
    <div className="jab-activities-panel">
      <BackButton onBack={onBack} />

      <div className="jab-activities-panel__header">
        <div className="jab-activities-panel__header-main">
          <p className="jab-activities-panel__eyebrow">
            <ListChecks size={13} />
            Activities for
          </p>
          <h2 className="jab-activities-panel__title">
            {job.jobName} <span className="jab-activities-panel__id">{job.jobID}</span>
          </h2>
          <div className="jab-activities-panel__context">
            <Tooltip content="Tag">
              <div className="jab-activities-panel__instrument">
                <Wrench size={12} />
                {job.groupId}
              </div>
            </Tooltip>
            <div className="jab-activities-panel__people">
              <Tooltip content="Assigner">
                <span className="jab-activities-panel__person">
                  <Avatar name={job.assigner} type="Assigner" size={20} tooltip={false} />
                  <span>{job.assigner}</span>
                </span>
              </Tooltip>

              <span className="jab-activities-panel__arrow">→</span>

              <Tooltip content="Approver">
                <span className="jab-activities-panel__person">
                  <Avatar name={job.approver} type="Approver" size={20} tooltip={false} />
                  <span>{job.approver}</span>
                </span>
              </Tooltip>
            </div>
          </div>
        </div>

        <div className="jab-activities-panel__badges">
          <StatusBadge status={job.jobStatus} />
          <PriorityTag priority={job.priority} />
        </div>
      </div>

      {locked && (
        <div className="jab-activities-panel__mine-banner" role="status">
          <Lock size={13} />
          {`This job is ${job.jobStatus}. Activities are view-only; no actions are allowed.`}
        </div>
      )}

      {!locked && currentPerformer && hasActivities && (
        <div className="jab-activities-panel__mine-banner">
          <UserCheck size={13} />
          {myCount > 0
            ? `${myCount} of ${activities.length} activities are assigned to you · ${
                executableCount > 0 ? `${executableCount} ready to execute` : "none ready to execute right now"
              }`
            : "None of these activities are assigned to you"}
        </div>
      )}

      <div className="jab-activities-panel__viewbar">
        {hasActivities ? (
          <div className="jab-view-toggle" role="group" aria-label="Activity view">
            <button
              type="button"
              className={`jab-view-toggle__btn ${view === VIEWS.LIST ? "jab-view-toggle__btn--on" : ""}`}
              aria-pressed={view === VIEWS.LIST}
              onClick={() => setView(VIEWS.LIST)}
            >
              <List size={14} />
              List
            </button>
            <button
              type="button"
              className={`jab-view-toggle__btn ${view === VIEWS.FLOW ? "jab-view-toggle__btn--on" : ""}`}
              aria-pressed={view === VIEWS.FLOW}
              onClick={() => setView(VIEWS.FLOW)}
            >
              <GitBranch size={14} />
              Flow
            </button>
          </div>

        ) : null}
        {hasActivities && view === VIEWS.LIST && myCount > 0 && (
          <button
            type="button"
            className={`jab-mine-toggle ${executableOnly ? "jab-mine-toggle--on" : ""}`}
            aria-pressed={executableOnly}
            onClick={() => setExecutableOnly((v) => !v)}
          >
            <Play size={14} />
            Show executable activities
            <span className="jab-mine-toggle__count">{executableCount}</span>
          </button>
        )}
        {/* {hasActivities && view === VIEWS.LIST && myCount > 0 && myCount < activities.length && (
          <button
            type="button"
            className={`jab-mine-toggle ${mineOnly ? "jab-mine-toggle--on" : ""}`}
            aria-pressed={mineOnly}
            onClick={() => setMineOnly((v) => !v)}
          >
            <UserCheck size={14} />
            My activities
            <span className="jab-mine-toggle__count">{myCount}</span>
          </button>
        )}
        {onRefresh && <RefreshButton onRefresh={onRefresh} refreshing={refreshing} />} */}
      </div>

      {view === VIEWS.FLOW && hasActivities ? (
        <Suspense fallback={<SectionLoader text="Loading flow…" />}>
          <ActivityFlow
            activities={activities}
            connections={job.connections}
            locked={locked}
            attachLocked={attachLocked}
            busyActivityId={busyActivityId}
            onAdvance={advance}
            onAttachFile={attach}
            onShowDetail={onShowDetail}
            onLogbookClick={onLogbookClick}
          />
        </Suspense>
      ) : (
        <>
      {/* Mobile-only strip — hidden by CSS once the table (with its own
          header-anchored filter chips below) is in view. */}
      {hasActivities && <ActivityFilterBar filters={filters} onChange={setFilters} options={filterOptions} />}

      {/* Desktop / wide-screen layout: full table, scrolls horizontally if needed.
          Each filterable column carries its own search/dropdown control right
          next to its label, so there's no separate filter row above the table. */}
      <div className="jab-activities-panel__scroll">
        <table>
          <thead>
            <tr>
              {COLUMNS.map((h, i) => {
                const field = COLUMN_FILTER_FIELDS[h];
                const isLastColumn = i === COLUMNS.length - 1;
                return (
                  <th key={h || `col-${i}`}>
                    <span className="jab-activities-panel__th-inner">
                      {h}
                      {field && hasActivities && (
                        <ActivityFilterChip
                          fieldKey={field.key}
                          label={field.label}
                          filters={filters}
                          set={(key, value) => setFilters({ ...filters, [key]: value })}
                          options={filterOptions}
                          variant="icon"
                          align={field.align}
                        />
                      )}
                      {isLastColumn && isActivityFilterActive(filters) && (
                        <Tooltip content="Clear filters">
                          <button
                            type="button"
                            className="jab-activities-panel__th-clear"
                            onClick={clearFilters}
                            aria-label="Clear filters"
                          >
                            <X size={11} />
                          </button>
                        </Tooltip>
                      )}
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {filteredActivities.map((activity) => (
              <ActivityRow
                key={activity.activityId}
                activity={activity}
                isMine={isMine(activity)}
                onAdvance={advance}
                onAttachFile={attach}
                busy={busyActivityId === activity.activityId}
                locked={locked}
            attachLocked={attachLocked}
                onShowDetail={onShowDetail}
                onLogbookClick={onLogbookClick}
              />
            ))}
            {emptyMessage && (
              <tr>
                <td colSpan={COLUMNS.length} className="jab-activities-panel__no-activities">
                  {emptyMessage}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile layout: one card per activity, replaces the table below the breakpoint. */}
      <div className="jab-activities-panel__cards">
        {filteredActivities.map((activity) => (
          <ActivityCard
            key={activity.activityId}
            activity={activity}
            isMine={isMine(activity)}
            onAdvance={advance}
            onAttachFile={attach}
            busy={busyActivityId === activity.activityId}
                locked={locked}
            attachLocked={attachLocked}
            onShowDetail={onShowDetail}
            onLogbookClick={onLogbookClick}
          />
        ))}
        {emptyMessage && <div className="jab-activities-panel__no-activities">{emptyMessage}</div>}
      </div>
        </>
      )}
    </div>
  );
}
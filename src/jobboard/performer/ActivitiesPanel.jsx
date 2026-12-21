import React, { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { ListChecks, Wrench, UserCheck, Lock, Play } from "lucide-react";
import ActivityRow from "./ActivityRow";
import ActivityCard from "./ActivityCard";
import StatusBadge from "../shared/StatusBadge";
import PriorityTag from "../shared/PriorityTag";
import Avatar from "../shared/Avatar";
import Tooltip from "../shared/Tooltip";
import SectionLoader from "../shared/SectionLoader";
import ActivityFilterBar, {
  EMPTY_ACTIVITY_FILTERS,
  buildActivityFilterOptions,
  applyActivityFilters,
} from "../shared/ActivityFilterBar";
import { isJobLocked, isAttachmentLocked } from "../shared/formatters";
import { isMyActivity, isExecutableActivity } from "./performerRules";
import {
  ActivityListView,
  BackButton,
  LazyActivityFlow,
  RefreshButton,
  VIEWS,
  VIEW_PARAM,
  ViewToggle,
  useActivityView,
} from "../shared/ActivitiesPanelParts";
import "../shared/ActivitiesPanel.css";
import "./ActivitiesPanel.performer.css";

export { VIEW_PARAM };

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
  const [executableOnly, setExecutableOnly] = useState(true); // show only the activities I can start / complete right now (on by default)
  const [view, setView] = useActivityView();

  // Reset filters whenever a different job is opened, so a filter set on
  // one job can't silently hide every row of the next one.
  const jobId = job?.jobID;
  useEffect(() => {
    setFilters(EMPTY_ACTIVITY_FILTERS);
    // every opened job starts on "Show executable activities", whatever it contains
    setMineOnly(false);
    setExecutableOnly(true);
  }, [jobId]);

  // The backend flags assignment with `mine`; fall back to name matching if it's absent.
  const isMine = useCallback((a) => a.mine ?? isMyActivity(a, currentPerformer), [currentPerformer]);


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
          <ViewToggle view={view} onChange={setView} />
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
        {hasActivities && view === VIEWS.LIST && myCount > 0 && myCount < activities.length && (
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
        {onRefresh && <RefreshButton onRefresh={onRefresh} refreshing={refreshing} />}
      </div>

      {view === VIEWS.FLOW && hasActivities ? (
        <Suspense fallback={<SectionLoader text="Loading flow…" />}>
          <LazyActivityFlow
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

      <ActivityListView
        activities={filteredActivities}
        hasActivities={hasActivities}
        filters={filters}
        onFiltersChange={setFilters}
        filterOptions={filterOptions}
        emptyMessage={emptyMessage}
        renderRow={(activity) => (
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
        )}
        renderCard={(activity) => (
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
        )}
      />
        </>
      )}
    </div>
  );
}
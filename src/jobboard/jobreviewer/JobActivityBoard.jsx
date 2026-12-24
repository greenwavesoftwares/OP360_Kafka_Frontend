import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import { useSearchParams } from "react-router-dom";
import { ClipboardCheck, List, CalendarDays } from "lucide-react";
import Toolbar, { DEFAULT_MONTH_FILTER } from "../shared/Toolbar";
import JobsGrid from "../shared/JobsGrid";
import JobsCalendar from "../shared/JobsCalendar";
import ActivitiesPanel, { VIEW_PARAM } from "./ActivitiesPanel";
import JobFlowDialog from "../shared/JobFlowDialog";
import { getCustomRange, getMonthRange, getTodayRange, isDateWithinRange, isJobLocked, isLogbookOpenable } from "../shared/formatters";
import { canDecideJob, isAwaitingJobReview, isJobApproverOf } from "./jobReviewerRules";
import { ACTION, performActivityAbort, performJobAction, performReset } from "./jobActions";
import ConfirmActionDialog from "../shared/ConfirmActionDialog";
import SnackbarComponent from "../../components/shared/snackbar/customSnackbar";
import "../shared/tokens.css";
import "../shared/JobActivityBoard.css";
import "../reviewer/ReviewerTheme.css"; // same violet "reviewer" look and summary strip
import { Dialog } from "primereact/dialog";
import LViewWithPropsV2 from "../../Logbook/View/LViewWithProps"; // TODO: confirm the path of the v2 logbook view
import DetailPanel from "../shared/DetailPanel";
import useJobEvents from "../shared/useJobEvents";
import { fetchCurrentUser } from "../shared/currentUser_V2";
import { useJobDetail } from "../shared/useJobActivityData";
import { useJobReviewerJobs, pushedToJobReviewerSummary } from "./useJobReviewerData";
import { BoardRoleContext } from "../shared/BoardRoleContext";
import { jobReviewerRole } from "./role";
import SelfJobReview from "./SelfJobReview";
import { useSelfJobs } from "./useSelfJobs";

// Top-level JOB REVIEWER page.
//
// Behavior: on load, only job metadata (JobsGrid, cards) is visible: the jobs whose approver is the signed-in user.
// Clicking a card selects it, which fetches that job (GET /jobs/{jobId}) and swaps the grid out for ActivitiesPanel,
// where the job carries the decision bar and each unfinished activity can be aborted. "Back to jobs" clears the selection.
// The "info" icon on any card/row opens the full-field DetailPanel independently of that selection.
//
// What a job reviewer can do (the server decides and enforces all of it):
//   job Sent For Approval  ->  Approve (Completed) or Reject (Rejected, with a reason)
//   job not closed         ->  Abort the job, or one of its unfinished activities (Aborted, with a reason)
//   job not Aborted        ->  Reset one Completed activity, or everything from a sequence on (Not Started)
// The logbook is opened read-only and attachments can only be viewed.

/** Bounds for the active date preset; null means "no restriction". */
function getRangeForPreset({ preset, from, to }) {
  switch (preset) {
    case "today":
      return getTodayRange();
    case "current":
      return getMonthRange(0);
    case "last":
      return getMonthRange(-1);
    case "upcoming":
      return getMonthRange(1);
    case "custom":
      return from || to ? getCustomRange(from, to) : null; // No dates entered yet = no restriction.
    default:
      return null;
  }
}

function matchesStatus(job, statusFilter) {
  switch (statusFilter) {
    case "All":
      return true;
    case "Awaiting approval":
      return isAwaitingJobReview(job);
    case "Pending":
      return job.jobStatus === "Not Started";
    case "Running":
      return job.jobStatus === "Started";
    default:
      return job.jobStatus === statusFilter;
  }
}

function matchesQuery(job, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [job.jobName, job.jobID, job.instrument].some((v) => (v || "").toLowerCase().includes(q));
}

// Which presentation of the jobs is shown. Kept in the URL (?layout=calendar) so it survives opening a job and coming back.
const LAYOUT_PARAM = "layout";

const SUCCESS_TEXT = {
  [ACTION.APPROVE]: "Job approved",
  [ACTION.REJECT]: "Job rejected",
  [ACTION.ABORT]: "Job aborted",
};

export default function JobActivityBoard() {
  const [searchParams, setSearchParams] = useSearchParams();

  // The open job lives in React state, NOT in the URL, so typing an id into the address bar cannot open a job.
  const [selectedJobId, setSelectedJobId] = useState(null);

  const selectJob = useCallback(
    (id) => {
      setSelectedJobId(id || null);
      if (!id) {
        setSearchParams(
          (prev) => {
            const next = new URLSearchParams(prev);
            next.delete(VIEW_PARAM); // the list/flow choice belongs to an open job
            return next;
          },
          { replace: true },
        );
      }
    },
    [setSearchParams],
  );

  const jobsLayout = searchParams.get(LAYOUT_PARAM) === "calendar" ? "calendar" : "list";
  const setJobsLayout = useCallback(
    (next) =>
      setSearchParams(
        (prev) => {
          const params = new URLSearchParams(prev);
          if (next === "calendar") params.set(LAYOUT_PARAM, next);
          else params.delete(LAYOUT_PARAM);
          return params;
        },
        { replace: true },
      ),
    [setSearchParams],
  );

  // Assigned jobs or self jobs. Kept in the URL (?jobs=self) so it survives a trip to the logbook and back.
  const selfMode = searchParams.get("jobs") === "self";
  const setSelfMode = (on) =>
    setSearchParams(
      (prev) => {
        const params = new URLSearchParams(prev);
        if (on) params.set("jobs", "self");
        else params.delete("jobs");
        return params;
      },
      { replace: true },
    );
  const self = useSelfJobs(); // loaded up front so the toggle can show the count
  const reloadSelfJobs = self.reload;
  const [selfQuery, setSelfQuery] = useState("");
  const [selfDate, setSelfDate] = useState({ preset: "all", from: "", to: "" }); // nothing pending is hidden by default
  const selfRange = useMemo(() => getRangeForPreset(selfDate), [selfDate]);
  const selfRows = useMemo(() => {
    const q = selfQuery.trim().toLowerCase();
    return self.selfJobs.filter(
      (r) =>
        [r.jobname, r.jobid, r.assetname, r.performer].some((v) => (v || "").toLowerCase().includes(q)) &&
        (!selfRange || isDateWithinRange(r.activitystarttime, selfRange.start, selfRange.end)),
    );
  }, [self.selfJobs, selfQuery, selfRange]);

  const [query, setQuery] = useState("");
  // Default view = what waits for my decision; while nothing does, all jobs are shown (see shownStatus).
  const [statusFilter, setStatusFilter] = useState("Awaiting approval");
  const [monthFilter, setMonthFilter] = useState(DEFAULT_MONTH_FILTER);
  const [detail, setDetail] = useState(null); // { kind: 'job' | 'activity', item }
  const [flowJob, setFlowJob] = useState(null); // job whose read-only flow popup is open
  const closeFlow = useCallback(() => setFlowJob(null), []); // stable: the popup's effect depends on it
  const [busyJobId, setBusyJobId] = useState(null); // job with a decision request in flight
  const [busyActivityId, setBusyActivityId] = useState(null); // activity with an abort request in flight
  const [pendingAction, setPendingAction] = useState(null); // { job, activity?, action } waiting for confirmation
  const [lviewTarget, setLviewTarget] = useState(null); // { jobId, activityId } whose read-only v2 logbook view is open
  const [snack, setSnack] = useState({ open: false, dialog: "", severity: "success" });

  const showSnack = (dialog, severity = "success") => setSnack({ open: true, dialog, severity });
  const me = useMemo(() => fetchCurrentUser(), []); // the signed-in user: a job is mine to decide when I am its approver

  const monthRange = useMemo(() => getRangeForPreset(monthFilter), [monthFilter]);

  // Paging the calendar to another month makes that whole month the date filter (shown as a Custom range in Filters).
  const setFilterToMonth = useCallback((date) => {
    const m = dayjs(date);
    const from = m.startOf("month").format("YYYY-MM-DD");
    const to = m.endOf("month").format("YYYY-MM-DD");
    setMonthFilter((prev) => (prev.preset === "custom" && prev.from === from && prev.to === to ? prev : { preset: "custom", from, to }));
  }, []);

  // The day the calendar should open on for the active date filter (a timestamp, so it only re-focuses on a real change).
  const calendarFocus = useMemo(() => {
    if (!monthRange) return null;
    const start = monthRange.start ? dayjs(monthRange.start) : null;
    const end = monthRange.end ? dayjs(monthRange.end) : null;
    const now = dayjs();
    if ((!start || !now.isBefore(start)) && (!end || !now.isAfter(end))) return now.startOf("day").valueOf();
    const pick = start?.isValid() ? start : end?.isValid() ? end : null;
    return pick ? pick.startOf("day").valueOf() : null;
  }, [monthRange]);

  // Job list: refetched whenever the date range changes.
  const { jobs, loading: jobsLoading, error: jobsError, refreshing: jobsRefreshing, reload: reloadJobs, upsertJob, removeJob, patchJob } = useJobReviewerJobs(monthRange);

  // Selected job: fetched (with its activities) whenever a card is opened.
  const {
    jobDetail,
    loading: detailLoading,
    error: detailError,
    refreshing: detailRefreshing,
    reload: reloadJobDetail,
    applyPushed: applyPushedDetail,
    patchActivity,
    patchJobDetail,
  } = useJobDetail(jobReviewerRole.source, selectedJobId);

  // Live updates: REST loads the page (list, a job when opened) and serves the refresh button; after that every change
  // arrives over the WebSocket as the job itself. A reload over REST happens only when the server asks (resync) and
  // once after a reconnect.
  const lastPush = useRef(new Map()); // jobId -> { at: server time of the newest push applied, received: Date.now() }
  const knownStatus = useRef(new Map()); // jobId -> last status seen in the list, to toast "ready for your approval"
  useEffect(() => {
    jobs.forEach((j) => knownStatus.current.set(j.jobID, (j.jobStatus || "").trim().toLowerCase()));
  }, [jobs]);

  const onJobPushed = useCallback(
    (m) => {
      const job = m.job;
      if (!job?.jobID) return;
      const at = Date.parse(m.at);
      const seen = lastPush.current.get(job.jobID);
      if (seen && Number.isFinite(at) && at < seen.at) return; // an older push that was overtaken by a newer one
      lastPush.current.set(job.jobID, { at: Number.isFinite(at) ? at : 0, received: Date.now() });
      const card = pushedToJobReviewerSummary(job); // null when I am not the approver of this job
      if (card) {
        // A job of mine just reached "Sent For Approval" (the last activity was approved): it waits for my decision.
        const before = knownStatus.current.get(job.jobID);
        if (before !== undefined && !(before === "sent for approval") && isAwaitingJobReview(card)) {
          showSnack(`"${card.jobName || card.jobID}" is ready for your approval`, "success");
        }
        upsertJob(card);
      } else {
        removeJob(job.jobID);
      }
      applyPushedDetail(job); // the open job's activities (ignored when it is another job)
    },
    [upsertJob, removeJob, applyPushedDetail],
  );

  const selectedJobIdRef = useRef(selectedJobId);
  useEffect(() => {
    selectedJobIdRef.current = selectedJobId;
  }, [selectedJobId]);

  const onResync = useCallback(
    (m) => {
      reloadJobs();
      // Fallback only: the server sends resync for a self job (id "AJ...") when it could not send the record.
      if (!m?.jobId || m.jobId.startsWith("AJ")) reloadSelfJobs();
      if (selectedJobIdRef.current && (!m?.jobId || m.jobId === selectedJobIdRef.current)) reloadJobDetail();
    },
    [reloadJobs, reloadJobDetail, reloadSelfJobs],
  );

  const connection = useJobEvents({ view: jobReviewerRole.id, onJobPushed, onSelfJobPushed: self.apply, onResync });
  const connectionRef = useRef(connection);
  useEffect(() => {
    connectionRef.current = connection;
  }, [connection]);

  // Without a live socket nobody tells us what changed, so after your own decision go back to REST.
  const reloadIfNotLive = useCallback(() => {
    if (connectionRef.current === "live") return;
    reloadJobDetail();
    reloadJobs();
  }, [reloadJobDetail, reloadJobs]);

  const anyAwaiting = jobs.some((j) => isAwaitingJobReview(j) && (!monthRange || isDateWithinRange(j.scheduledJobStartTime, monthRange.start, monthRange.end)));
  const shownStatus = statusFilter === "Awaiting approval" && !anyAwaiting ? "All" : statusFilter;

  const filteredJobs = useMemo(
    () =>
      jobs.filter(
        (j) =>
          matchesQuery(j, query) &&
          matchesStatus(j, shownStatus) &&
          (!monthRange || isDateWithinRange(j.scheduledJobStartTime, monthRange.start, monthRange.end)),
      ),
    [jobs, query, shownStatus, monthRange],
  );

  // How many jobs wait for my decision across the loaded jobs.
  const awaitingJobs = useMemo(() => jobs.filter((j) => canDecideJob(j, me)).length, [jobs, me]);

  // List data gives the header instantly; the fetched detail fills in the rest.
  const selectedJob = useMemo(() => {
    if (!selectedJobId) return null;
    const listJob = jobs.find((j) => j.jobID === selectedJobId);
    if (!listJob && !jobDetail) return null;
    return { ...listJob, ...jobDetail, activities: jobDetail?.activities ?? [] };
  }, [jobs, jobDetail, selectedJobId]);

  // What the decision's reply already says about the job, shown at once instead of waiting for the push.
  // Skipped when a push for this job arrived after the request was sent: that push is newer than this reply.
  const applyActionResult = (job, startedAt, result, remarks) => {
    const seen = lastPush.current.get(job.jobID);
    if (seen && seen.received >= startedAt) return;
    const jobPatch = {
      jobStatus: result.jobStatus,
      actualJobStartTime: result.actualJobStartTime ?? null,
      actualJobEndTime: result.actualJobEndTime ?? null,
      reviewerIntimationTime: result.reviewerIntimationTime ?? null,
      ...(remarks ? { remarks } : {}), // reject / abort store the reason as the job's remarks
    };
    patchJobDetail(jobPatch);
    patchJob(job.jobID, jobPatch);
  };

  // Approve / reject the job. The server validates (only the approver may do this), decides the new status and stamps
  // the times. The screen then follows the reply and the push; only without a live socket is the job refetched.
  const runJobAction = async (job, action, remarks) => {
    setBusyJobId(job.jobID);
    const startedAt = Date.now();
    try {
      const result = await performJobAction({ job, action, remarks });
      showSnack(SUCCESS_TEXT[action] ?? "Update Successful", "success");
      applyActionResult(job, startedAt, result, remarks);
      reloadIfNotLive();
    } catch (e) {
      if (e.queued) {
        // 504: the change is queued and will be applied; the push will show it. Not a failure.
        showSnack(e.message, "info");
        setTimeout(reloadIfNotLive, 2000);
      } else {
        showSnack(e.message || "Error", "error"); // a refused decision changed nothing
        reloadIfNotLive();
      }
    } finally {
      setBusyJobId(null);
    }
  };

  // Abort one activity: same flow as the job decision, patching the activity as well as the job it rolls up to.
  const runActivityAbort = async (job, activity, remarks) => {
    setBusyActivityId(activity.activityId);
    const startedAt = Date.now();
    try {
      const result = await performActivityAbort({ job, activity, remarks });
      showSnack("Activity aborted", "success");
      const seen = lastPush.current.get(job.jobID);
      if (!seen || seen.received < startedAt) {
        patchActivity(activity.activityId, {
          activityStatus: result.activityStatus,
          actualActivityStartTime: result.actualActivityStartTime ?? null,
          actualActivityEndTime: result.actualActivityEndTime ?? null,
          remarks: remarks,
        });
        applyActionResult(job, startedAt, result);
      }
      reloadIfNotLive();
    } catch (e) {
      if (e.queued) {
        showSnack(e.message, "info");
        setTimeout(reloadIfNotLive, 2000);
      } else {
        showSnack(e.message || "Error", "error");
        reloadIfNotLive();
      }
    } finally {
      setBusyActivityId(null);
    }
  };

  const handleActivityAction = (activity, action) => {
    if (!selectedJob) return;
    setPendingAction({ job: selectedJob, activity, action });
  };

  // Reset changes several rows and clears times, so the job is simply read again (also when the socket is live).
  const runReset = async (job, activity, fromSequence, remarks) => {
    if (activity) setBusyActivityId(activity.activityId);
    else setBusyJobId(job.jobID);
    try {
      await performReset({ job, activity, fromSequence, remarks });
      showSnack(activity ? "Activity reset" : "Job reset", "success");
      reloadJobDetail();
      reloadJobs();
    } catch (e) {
      showSnack(e.message || "Error", e.queued ? "info" : "error");
      setTimeout(reloadIfNotLive, e.queued ? 2000 : 0);
    } finally {
      setBusyActivityId(null);
      setBusyJobId(null);
    }
  };

  const handleDecideJob = (action) => {
    if (!selectedJob) return;
    // Rejected / Aborted jobs are view-only.
    if (action !== ACTION.RESET && isJobLocked(selectedJob)) {
      showSnack(`No actions are allowed on a ${selectedJob.jobStatus} job`, "error");
      return;
    }
    // Every decision is confirmed first (reject and abort also ask for the reason).
    setPendingAction({ job: selectedJob, action });
  };

  const handleConfirmAction = async (remarks, choice) => {
    if (!pendingAction || busyJobId || busyActivityId) return;
    const { job, activity, action } = pendingAction;
    // The dialog stays open (busy) until the request settles.
    if (action === ACTION.RESET) await runReset(job, activity, choice, remarks);
    else if (activity) await runActivityAbort(job, activity, remarks);
    else await runJobAction(job, action, remarks);
    setPendingAction(null);
  };

  const handleCancelAction = () => {
    if (!busyJobId && !busyActivityId) setPendingAction(null);
  };

  // A plain ?job=<id> typed into the URL: drop it (and the view choice that belongs to it).
  useEffect(() => {
    if (!selectedJobId && (searchParams.has("job") || searchParams.has(VIEW_PARAM))) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete("job");
          next.delete(VIEW_PARAM);
          return next;
        },
        { replace: true },
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedJobId, searchParams]);

  // Manual refresh of the open job's activities; also updates the list data behind the header and cards.
  const handleRefreshActivities = () => {
    reloadJobDetail();
    reloadJobs();
  };

  const closeJob = () => selectJob(null); // the cards were kept current by the pushes while the job was open

  // Logbook link click: the reviewer only reads. Every logbook that has something to show opens in the read-only v2
  // view in a dialog, so there is no redirect to the logbook form.
  const handleLinkClick = (row) => {
    if (isJobLocked(selectedJob)) return; // logbook is not available for Rejected / Aborted jobs
    if (!isLogbookOpenable(row)) return; // Not Started: nothing to open yet
    setLviewTarget({ jobId: row.jobID ?? row.jobId ?? selectedJobId, activityId: row.activityId });
  };

  return (
    <BoardRoleContext.Provider value={jobReviewerRole}>
      <div className="jab-scope jab-board jab-board--reviewer jab-board--jobreviewer">
        <div className="jab-board__inner">
          <header className="jab-board__header jab-board__header--bar">
            <div className="jab-board__header-text">
              <h1 className="jab-board__title">Job reviewer</h1>
              <p className="jab-board__subtitle">{selectedJobId ? "Job activities" : selfMode ? "Self jobs waiting for your review" : "Jobs waiting for your approval"}</p>
            </div>
            {!selectedJobId && (
              <div className="jab-view-toggle jab-jobtype" role="group" aria-label="Job type">
                {[false, true].map((on) => (
                  <button
                    key={String(on)}
                    type="button"
                    className={`jab-view-toggle__btn ${selfMode === on ? "jab-view-toggle__btn--on" : ""}`}
                    aria-pressed={selfMode === on}
                    onClick={() => setSelfMode(on)}
                  >
                    {on ? "Self jobs" : "Assigned jobs"}
                  </button>
                ))}
              </div>
            )}
            {!selectedJobId && selfMode && (
              <Toolbar
                dateOnly
                query={selfQuery}
                onQueryChange={setSelfQuery}
                monthFilter={selfDate}
                onMonthFilterChange={setSelfDate}
                onRefresh={self.reload}
                refreshing={self.refreshing}
              />
            )}
            {!selectedJobId && !selfMode && (
              <Toolbar
                query={query}
                onQueryChange={setQuery}
                statusFilter={shownStatus}
                onStatusFilterChange={setStatusFilter}
                monthFilter={monthFilter}
                onMonthFilterChange={setMonthFilter}
                onRefresh={reloadJobs}
                refreshing={jobsRefreshing}
              />
            )}
          </header>

          {!selectedJobId && selfMode && <SelfJobReview {...self} rows={selfRows} filtering={Boolean(selfQuery.trim() || selfRange)} onMessage={showSnack} />}

          {!selectedJobId && !selfMode && (
            <>
              {jobsError && (
                <div className="jab-jobs-grid__empty" role="alert">
                  {jobsError}
                </div>
              )}

              {/* One row on desktop: the "waiting for you" filter, then the Card / Calendar switch. */}
              <div className="jab-review-toolbar">
                {!jobsLoading && !jobsError && jobs.length > 0 && (
                  <div className={`jab-review-summary ${awaitingJobs > 0 ? "jab-review-summary--attention" : ""}`} role="status">
                    <span className="jab-review-summary__icon">
                      <ClipboardCheck size={18} />
                    </span>
                    <p className="jab-review-summary__text">
                      {awaitingJobs > 0 ? (
                        <>
                          <strong>{awaitingJobs}</strong> {awaitingJobs === 1 ? "job is" : "jobs are"} waiting for your approval
                        </>
                      ) : (
                        "No job is waiting for your approval right now"
                      )}
                    </p>
                    {awaitingJobs > 0 && (
                      <button
                        type="button"
                        className="jab-review-summary__btn"
                        onClick={() => setStatusFilter(shownStatus === "Awaiting approval" ? "All" : "Awaiting approval")}
                      >
                        {shownStatus === "Awaiting approval" ? "Show all jobs" : "Show only these"}
                      </button>
                    )}
                  </div>
                )}

                {!jobsError && (
                  <div className="jab-jobs-viewbar">
                    <div className="jab-view-toggle" role="group" aria-label="Jobs view">
                      <button
                        type="button"
                        className={`jab-view-toggle__btn ${jobsLayout === "list" ? "jab-view-toggle__btn--on" : ""}`}
                        aria-pressed={jobsLayout === "list"}
                        onClick={() => setJobsLayout("list")}
                      >
                        <List size={14} />
                        Card
                      </button>
                      <button
                        type="button"
                        className={`jab-view-toggle__btn ${jobsLayout === "calendar" ? "jab-view-toggle__btn--on" : ""}`}
                        aria-pressed={jobsLayout === "calendar"}
                        onClick={() => setJobsLayout("calendar")}
                      >
                        <CalendarDays size={14} />
                        Calendar
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {jobsLayout === "calendar" && !jobsError ? (
                <JobsCalendar
                  jobs={filteredJobs}
                  loading={jobsLoading}
                  selectedJobId={selectedJobId}
                  onSelectJob={(job) => selectJob(job.jobID)}
                  focusDate={calendarFocus}
                  onMonthChange={setFilterToMonth}
                />
              ) : (
                <JobsGrid
                  jobs={filteredJobs}
                  loading={jobsLoading}
                  selectedJobId={selectedJobId}
                  onSelectJob={(job) => selectJob(job.jobID)}
                  onShowDetail={(job) => setDetail({ kind: "job", item: job })}
                  onShowFlow={setFlowJob}
                />
              )}
            </>
          )}

          {selectedJobId && (
            <ActivitiesPanel
              job={selectedJob}
              loading={detailLoading}
              error={detailError}
              canDecide={Boolean(selectedJob) && canDecideJob(selectedJob, me)}
              isApprover={isJobApproverOf(selectedJob, me)}
              deciding={busyJobId === selectedJobId || Boolean(busyActivityId)}
              busyActivityId={busyActivityId}
              onDecide={handleDecideJob}
              onActivityAction={handleActivityAction}
              onShowDetail={(activity) => setDetail({ kind: "activity", item: activity })}
              onLogbookClick={handleLinkClick}
              onBack={closeJob}
              onRefresh={handleRefreshActivities}
              refreshing={detailRefreshing}
            />
          )}
        </div>

        <ConfirmActionDialog
          pending={pendingAction}
          busy={Boolean(pendingAction) && (pendingAction.activity ? busyActivityId === pendingAction.activity.activityId : busyJobId === pendingAction.job.jobID)}
          onConfirm={handleConfirmAction}
          onCancel={handleCancelAction}
        />

        <SnackbarComponent
          openPopup={snack.open}
          setOpenPopup={(open) => setSnack((prev) => ({ ...prev, open }))}
          dialogMessage={snack.dialog}
          snackbarSeverity={snack.severity}
        />

        <JobFlowDialog job={flowJob} onClose={closeFlow} />

        <Dialog
          visible={Boolean(lviewTarget)}
          onHide={() => setLviewTarget(null)}
          maximizable
          blockScroll
          style={{ width: "90vw" }}
        >
          {lviewTarget && <LViewWithPropsV2 jobId={lviewTarget.jobId} activityId={lviewTarget.activityId} />}
        </Dialog>

        {detail && (
          <DetailPanel
            item={detail.item}
            kind={detail.kind}
            canModifyAttachments={false} // a reviewer only views and downloads attachments
            onClose={() => setDetail(null)}
          />
        )}
      </div>
    </BoardRoleContext.Provider>
  );
}

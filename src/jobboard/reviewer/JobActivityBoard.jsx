import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dayjs from "dayjs";
import { useNavigate, useSearchParams } from "react-router-dom";
import { ClipboardCheck, List, CalendarDays } from "lucide-react";
import Toolbar, { DEFAULT_MONTH_FILTER } from "../shared/Toolbar";
import JobsGrid from "../shared/JobsGrid";
import JobsCalendar from "../shared/JobsCalendar";
import ActivitiesPanel, { VIEW_PARAM } from "./ActivitiesPanel";
import JobFlowDialog from "../shared/JobFlowDialog";
import { getCustomRange, getMonthRange, getTodayRange, isDateWithinRange, isJobLocked, isLogbookOpenable } from "../shared/formatters";
import { isReviewerOf } from "./reviewerRules";
import { fetch_lv_info } from "../shared/logbookInfo";
import { RETURN_PARAM, createReturnToken, readReturnToken } from "../shared/jobReturnToken";
import { markLogbookViewed, needsLogbookView, viewLogbookMessage } from "../shared/logbookViewed";
import { GreenWaveLoaderOverlay } from "../../components/shared/loader/GreenWaveLoader";
import { ACTION, performActivityAction } from "./activityActions";
import ConfirmActionDialog from "../shared/ConfirmActionDialog";
import SnackbarComponent from "../../components/shared/snackbar/customSnackbar";
import "../shared/tokens.css";
import "../shared/JobActivityBoard.css";
import "./ReviewerTheme.css";
import { Dialog } from "primereact/dialog";
import LViewWithPropsV2 from "../../Logbook/View/LViewWithProps"; // TODO: confirm the path of the v2 logbook view
import DetailPanel from "../shared/DetailPanel";
import useJobEvents from "../shared/useJobEvents";
import { fetchCurrentUser } from "../shared/currentUser_V2";
import { useJobDetail } from "../shared/useJobActivityData";
import { useReviewerJobs, pushedToReviewerSummary } from "./useReviewerData";
import { BoardRoleContext } from "../shared/BoardRoleContext";
import { reviewerRole } from "./role";

// Top-level REVIEWER page.
//
// Behavior: on load, only job metadata (JobsGrid, cards) is visible: the jobs in which the signed-in user is the
// reviewer (approver) of at least one activity. Clicking a card selects it, which fetches that job
// (GET /jobs/{jobId}) and swaps the grid out entirely for ActivitiesPanel. "Back to jobs" (inside ActivitiesPanel)
// clears the selection and brings the grid back. The "info" icon on any card/row opens the full-field DetailPanel
// independently of that selection.
//
// What a reviewer can do with an activity (the server decides and enforces all of it):
//   Sent For Approval  ->  Start review (Review Started), Approve (Completed) or Reject (Rejected, with a reason)
//   Review Started     ->  Approve or Reject
//   not Completed / Aborted  ->  Abort (Aborted, with a reason)
// Approve and Reject need the logbook (if the activity has one) to have been opened first. The activity's reviewer can
// edit it while the activity is Sent For Approval; otherwise it opens read-only. Attachments can only be viewed.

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
      // No dates entered yet = no restriction.
      return from || to ? getCustomRange(from, to) : null;
    default:
      return null;
  }
}

function matchesStatus(job, statusFilter) {
  switch (statusFilter) {
    case "All":
      return true;
    case "Awaiting review":
      // For the reviewer list, remainingActivities counts the activities waiting for THIS user's decision.
      return (job.remainingActivities ?? 0) > 0;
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

// Where the logbook form sends the reviewer back to: this page, with an encrypted token that reopens the job
// (see shared/jobReturnToken.js). The sessionStorage copy covers a return without ?rt=.
const RETURN_TOKEN_KEY = "jab:reviewerReturnToken";

function safeSession(op, value) {
  try {
    if (op === "set") sessionStorage.setItem(RETURN_TOKEN_KEY, value);
    else if (op === "remove") sessionStorage.removeItem(RETURN_TOKEN_KEY);
    else return sessionStorage.getItem(RETURN_TOKEN_KEY);
  } catch (e) {
    /* storage unavailable */
  }
  return null;
}

const SUCCESS_TEXT = {
  [ACTION.REVIEW_START]: "Review started",
  [ACTION.APPROVE]: "Activity approved",
  [ACTION.REJECT]: "Activity rejected",
  [ACTION.ABORT]: "Activity aborted",
};

export default function JobActivityBoard() {
  const [searchParams, setSearchParams] = useSearchParams();

  // The open job lives in React state, NOT in the URL, so typing an id into the address bar cannot open a job.
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [restoring, setRestoring] = useState(
    () => Boolean(searchParams.get(RETURN_PARAM)) || Boolean(safeSession("get")),
  );
  const [loadingBackdrop, setLoadingBackdrop] = useState(false);
  const navigate = useNavigate();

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

  const [query, setQuery] = useState("");
  // Default view = what waits for my decision; while nothing does, all jobs are shown (see shownStatus).
  const [statusFilter, setStatusFilter] = useState("Awaiting review");
  const [monthFilter, setMonthFilter] = useState(DEFAULT_MONTH_FILTER);
  const [detail, setDetail] = useState(null); // { kind: 'job' | 'activity', item }
  const [flowJob, setFlowJob] = useState(null); // job whose read-only flow popup is open
  const closeFlow = useCallback(() => setFlowJob(null), []); // stable: the popup's effect depends on it
  const [busyActivityId, setBusyActivityId] = useState(null); // activity with a review request in flight
  const [pendingAction, setPendingAction] = useState(null); // { job, activity, action } waiting for confirmation
  const [lviewTarget, setLviewTarget] = useState(null); // { jobId, activityId } whose read-only v2 logbook view is open
  const [snack, setSnack] = useState({ open: false, dialog: "", severity: "success" });

  const showSnack = (dialog, severity = "success") => setSnack({ open: true, dialog, severity });
  const me = useMemo(() => fetchCurrentUser(), []); // the signed-in user: an activity is mine to review when I am its approver

  // Recomputed only when the preset changes, not once per job per render.
  const monthRange = useMemo(() => getRangeForPreset(monthFilter), [monthFilter]);

  // The day the calendar should open on for the active date filter: today when the range contains it (current
  // month, today), otherwise the first day of the range - for a custom range that is its "From" date, or its "To"
  // date when only that one is filled. A timestamp, so the calendar only re-focuses when the filter really changes.
  // Paging the calendar to another month makes that whole month the date filter (shown as a Custom range in Filters),
  // so the jobs fetched, the List view and the filter popover all agree with what the calendar shows.
  const setFilterToMonth = useCallback((date) => {
    const m = dayjs(date);
    const from = m.startOf("month").format("YYYY-MM-DD");
    const to = m.endOf("month").format("YYYY-MM-DD");
    setMonthFilter((prev) => (prev.preset === "custom" && prev.from === from && prev.to === to ? prev : { preset: "custom", from, to }));
  }, []);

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
  const { jobs, loading: jobsLoading, error: jobsError, refreshing: jobsRefreshing, reload: reloadJobs, upsertJob, removeJob, patchJob } = useReviewerJobs(monthRange);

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
  } = useJobDetail('activityreviewer',selectedJobId);

  // Live updates. REST is used when the page loads (job list, a job when it is opened) and for the manual refresh
  // button. After that every change - yours and other people's - arrives over the WebSocket as the job itself, with
  // the reviewer's own counters, and the list and the open job are updated from it with no request. The server sends
  // a job only to its reviewers (and the other people involved), so there is nothing to check here. A reload over
  // REST happens only when the server asks for it (resync) and once after a reconnect.
  const lastPush = useRef(new Map()); // jobId -> { at: server time of the newest push applied, received: Date.now() }

  const onJobPushed = useCallback(
    (m) => {
      const job = m.job;
      if (!job?.jobID) return;
      const at = Date.parse(m.at);
      const seen = lastPush.current.get(job.jobID);
      if (seen && Number.isFinite(at) && at < seen.at) return; // an older push that was overtaken by a newer one
      lastPush.current.set(job.jobID, { at: Number.isFinite(at) ? at : 0, received: Date.now() });
      const card = pushedToReviewerSummary(job); // null when I review none of its activities
      if (card) upsertJob(card); // the card: new status / progress / my counters, or a job I now review
      else removeJob(job.jobID); // I am no longer (or not) a reviewer of this job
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
      if (selectedJobIdRef.current && (!m?.jobId || m.jobId === selectedJobIdRef.current)) reloadJobDetail();
    },
    [reloadJobs, reloadJobDetail],
  );

  const connection = useJobEvents({ view: "activityreviewer", onJobPushed, onResync });
  const connectionRef = useRef(connection);
  useEffect(() => {
    connectionRef.current = connection;
  }, [connection]);

  // Without a live socket nobody tells us what changed, so after your own action go back to REST.
  const reloadIfNotLive = useCallback(() => {
    if (connectionRef.current === "live") return;
    reloadJobDetail();
    reloadJobs();
  }, [reloadJobDetail, reloadJobs]);

  const anyAwaiting = jobs.some((j) => (j.remainingActivities ?? 0) > 0 && (!monthRange || isDateWithinRange(j.scheduledJobStartTime, monthRange.start, monthRange.end)));
  const shownStatus = statusFilter === "Awaiting review" && !anyAwaiting ? "All" : statusFilter;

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

  // How much is waiting for my decision across the loaded jobs (remainingActivities = awaiting MY review).
  const { awaitingTotal, awaitingJobs } = useMemo(() => {
    const waiting = jobs.filter((j) => (j.remainingActivities ?? 0) > 0);
    return { awaitingTotal: waiting.reduce((n, j) => n + j.remainingActivities, 0), awaitingJobs: waiting.length };
  }, [jobs]);

  // List data gives the header instantly; the fetched detail fills in the rest.
  const selectedJob = useMemo(() => {
    if (!selectedJobId) return null;
    const listJob = jobs.find((j) => j.jobID === selectedJobId);
    if (!listJob && !jobDetail) return null;

    return { ...listJob, ...jobDetail, activities: jobDetail?.activities ?? [] };
  }, [jobs, jobDetail, selectedJobId]);

  // What an action's reply already says about the activity and its job, shown at once instead of waiting for the push.
  // Skipped when a push for this job arrived after the request was sent: that push is newer than this reply.
  const applyActionResult = (job, activity, startedAt, result, remarks) => {
    const jobId = activity.jobId ?? activity.jobID ?? job.jobID;
    const seen = lastPush.current.get(jobId);
    if (seen && seen.received >= startedAt) return;
    patchActivity(activity.activityId, {
      activityStatus: result.activityStatus,
      actualActivityStartTime: result.actualActivityStartTime ?? null,
      actualActivityEndTime: result.actualActivityEndTime ?? null,
      ...(remarks ? { remarks } : {}), // a rejection / abort replaces the activity's remarks with the reason
    });
    const jobPatch = {
      jobStatus: result.jobStatus,
      actualJobStartTime: result.actualJobStartTime ?? null,
      actualJobEndTime: result.actualJobEndTime ?? null,
      reviewerIntimationTime: result.reviewerIntimationTime ?? null,
    };
    patchJobDetail(jobPatch);
    patchJob(jobId, jobPatch);
  };

  // Start review / approve / reject / abort. The server validates (only the approver may do this), decides the new status and
  // stamps the times. The screen then follows the reply and the push; only without a live socket is the job refetched.
  const runActivityAction = async (job, activity, action, remarks) => {
    setBusyActivityId(activity.activityId);
    const startedAt = Date.now();
    try {
      const result = await performActivityAction({ job, activity, action, remarks, onMessage: showSnack });
      showSnack(SUCCESS_TEXT[action] ?? "Update Successful", "success");
      applyActionResult(job, activity, startedAt, result, remarks);
      reloadIfNotLive();
    } catch (e) {
      if (e.queued) {
        // 504: the change is queued and will be applied; the push will show it. Not a failure.
        showSnack(e.message, "info");
        setTimeout(reloadIfNotLive, 2000);
      } else {
        showSnack(e.message || "Error", "error"); // a refused action changed nothing; real changes arrive as pushes
        reloadIfNotLive();
      }
    } finally {
      setBusyActivityId(null);
    }
  };

  const handleAdvanceActivity = (job, activity, action) => {
    // Rejected / Aborted jobs are view-only.
    if (isJobLocked(job)) {
      showSnack(`No actions are allowed on a ${job.jobStatus} job`, "error");
      return;
    }
    // The logbook must have been opened before a decision.
    if ((action === ACTION.APPROVE || action === ACTION.REJECT) && needsLogbookView("activityreviewer", me, activity, job)) {
      showSnack(viewLogbookMessage(activity, action === ACTION.APPROVE ? "approving" : "rejecting"), "warning");
      return;
    }
    // Every review action is confirmed first (reject and abort also ask for the reason).
    setPendingAction({ job, activity, action });
  };

  const handleConfirmAction = async (remarks) => {
    if (!pendingAction || busyActivityId) return;
    const { job, activity, action } = pendingAction;
    await runActivityAction(job, activity, action, remarks); // dialog stays open (busy) until the request settles
    setPendingAction(null);
  };

  const handleCancelAction = () => {
    if (!busyActivityId) setPendingAction(null);
  };

  // Toast when an activity I review reaches "Sent For Approval" (the performer finished it): it is now ready for my
  // decision. The first load of a job only records the baseline, so opening a job never toasts.
  const reviewStatusRef = useRef({ jobId: null, status: {} });
  useEffect(() => {
    if (!selectedJobId || !jobDetail || jobDetail.jobID !== selectedJobId) return;
    const prev = reviewStatusRef.current;
    const next = {};
    (jobDetail.activities ?? []).forEach((a) => {
      const st = (a.activityStatus || "").trim().toLowerCase();
      next[a.activityId] = st;
      if (prev.jobId !== selectedJobId || !isReviewerOf(a, me)) return;
      const before = prev.status[a.activityId];
      if (before !== undefined && before !== st && st === "sent for approval") {
        showSnack(`"${a.activityName}" is ready for your review`, "success");
      }
    });
    reviewStatusRef.current = { jobId: selectedJobId, status: next };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobDetail, selectedJobId]);

  // Back from the logbook form: reopen the job we left from, only for a valid token of this user and tab.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = searchParams.get(RETURN_PARAM) || safeSession("get");
      if (!token) return;
      const restored = await readReturnToken(token, me);
      if (cancelled) return; // (StrictMode re-run: keep the stored token for the second pass)
      safeSession("remove");
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete(RETURN_PARAM);
          next.delete("job");
          if (restored?.view) next.set(VIEW_PARAM, restored.view);
          else next.delete(VIEW_PARAM);
          return next;
        },
        { replace: true },
      );
      if (restored) setSelectedJobId(restored.jobId);
    })().finally(() => !cancelled && setRestoring(false));
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // A plain ?job=<id> typed into the URL: drop it (and the view choice that belongs to it).
  useEffect(() => {
    if (!restoring && !selectedJobId && (searchParams.has("job") || searchParams.has(VIEW_PARAM))) {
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
  }, [restoring, selectedJobId, searchParams]);

  // Manual refresh of the open job's activities; also updates the list data behind the header and cards.
  const handleRefreshActivities = () => {
    reloadJobDetail();
    reloadJobs();
  };

  const closeJob = () => {
    reviewStatusRef.current = { jobId: null, status: {} };
    selectJob(null); // the cards were kept current by the pushes while the job was open
  };

  // Logbook link click. My activity that is Sent For Approval: the logbook form, so I can correct the entries.
  // Everything else: the read-only v2 view in a dialog. Either way the logbook counts as viewed.
  const handleLinkClick = async (row) => {
    if (isJobLocked(selectedJob)) return; // logbook is not available for Rejected / Aborted jobs
    if (!isLogbookOpenable(row)) return; // Not Started: nothing to open yet

    const editable = isReviewerOf(row, me) && (row.activityStatus || "").trim().toLowerCase() === "sent for approval";
    if (!editable) {
      markLogbookViewed("activityreviewer", me, row, selectedJob);
      setLviewTarget({ jobId: row.jobID ?? row.jobId ?? selectedJobId, activityId: row.activityId });
      return;
    }

    setLoadingBackdrop(true);
    try {
      const selectedDate = monthFilter.preset === "custom" ? monthFilter.from : "";
      // location is this page (not /workflow/performer), so Save & Close leaves the activity status alone.
      const lv_info = await fetch_lv_info(row, selectedJob, { selectedDate, loc: window.location.pathname });
      const token = await createReturnToken({ jobId: selectedJobId, view: searchParams.get(VIEW_PARAM) || "", userId: me });
      if (token) safeSession("set", token);
      markLogbookViewed("activityreviewer", me, row, selectedJob);
      const path = window.location.pathname;
      navigate("/workflow/LogbookForm", {
        state: { ...lv_info, returnTo: token ? `${path}?${RETURN_PARAM}=${encodeURIComponent(token)}` : path },
      });
    } catch (e) {
      console.error("Could not open logbook:", e);
      showSnack(e.message || "Could not open the logbook", "error");
    } finally {
      setLoadingBackdrop(false);
    }
  };

  return (
    <BoardRoleContext.Provider value={reviewerRole}>
    <div className="jab-scope jab-board jab-board--reviewer">
      <div className="jab-board__inner">
        <header className="jab-board__header jab-board__header--bar">
          <div className="jab-board__header-text">
            <h1 className="jab-board__title">Reviewer</h1>
            <p className="jab-board__subtitle">
              {selectedJobId ? "Job activities" : "Jobs and activities waiting for your review"}
            </p>
          </div>
          {!selectedJobId && (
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

        {!selectedJobId && !restoring && (
          <>
            {jobsError && (
              <div className="jab-jobs-grid__empty" role="alert">
                {jobsError}
              </div>
            )}

            {/* One row on desktop: the "waiting for you" filter, then the Card / Calendar switch. */}
            <div className="jab-review-toolbar">
              {!jobsLoading && !jobsError && jobs.length > 0 && (
                <div className={`jab-review-summary ${awaitingTotal > 0 ? "jab-review-summary--attention" : ""}`} role="status">
                  <span className="jab-review-summary__icon">
                    <ClipboardCheck size={18} />
                  </span>
                  <p className="jab-review-summary__text">
                    {awaitingTotal > 0 ? (
                      <>
                        <strong>{awaitingTotal}</strong> {awaitingTotal === 1 ? "activity is" : "activities are"} waiting for your decision in{" "}
                        <strong>{awaitingJobs}</strong> {awaitingJobs === 1 ? "job" : "jobs"}
                      </>
                    ) : (
                      "Nothing is waiting for your decision right now"
                    )}
                  </p>
                  {awaitingTotal > 0 && (
                    <button
                      type="button"
                      className="jab-review-summary__btn"
                      onClick={() => setStatusFilter(shownStatus === "Awaiting review" ? "All" : "Awaiting review")}
                    >
                      {shownStatus === "Awaiting review" ? "Show all jobs" : "Show only these"}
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
            onAdvanceActivity={handleAdvanceActivity}
            onShowDetail={(activity) => setDetail({ kind: "activity", item: activity })}
            onLogbookClick={handleLinkClick}
            onBack={closeJob}
            onRefresh={handleRefreshActivities}
            refreshing={detailRefreshing}
            busyActivityId={busyActivityId}
          />
        )}
      </div>

      <GreenWaveLoaderOverlay show={loadingBackdrop} caption="Opening logbook" loaderProps={{ size: 160 }} />

      <ConfirmActionDialog
        pending={pendingAction}
        busy={Boolean(pendingAction) && busyActivityId === pendingAction.activity.activityId}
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

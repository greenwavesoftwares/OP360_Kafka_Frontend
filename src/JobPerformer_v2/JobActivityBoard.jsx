import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Toolbar, { EMPTY_MONTH_FILTER } from "./Toolbar";
import JobsGrid from "./JobsGrid";
import ActivitiesPanel, { VIEW_PARAM } from "./ActivitiesPanel";
import DetailPanel from "./DetailPanel";
import JobFlowDialog from "./JobFlowDialog";
import {
  getCustomRange,
  getMonthRange,
  getTodayRange,
  isDateWithinRange,
  isJobLocked,
  isAttachmentLocked,
  isLogbookOpenable,
  isLogbookViewOnly,
  isMyActivity,
} from "./formatters";
import { useJobs, useJobDetail, getUserFilter, pushedToSummary } from "./useJobActivityData";
import useJobEvents from "./useJobEvents";
import { RETURN_PARAM, createReturnToken, readReturnToken } from "./jobReturnToken";
import { fetch_lv_info } from "./logbookInfo";
import { ACTION, performActivityAction } from "./activityActions";
import { uploadAttachment } from "./AttachmentApi_V2";
import { fetchCurrentUser } from "./currentUser_V2";
import ConfirmActionDialog from "./ConfirmActionDialog";
import BlockedBySequenceDialog from "./BlockedBySequenceDialog";
import SnackbarComponent from "../components/shared/snackbar/customSnackbar";
import "./tokens.css";
import "./JobActivityBoard.css";
import { GreenWaveLoaderOverlay } from "../components/shared/loader/GreenWaveLoader";
import { Dialog } from "primereact/dialog";
import LViewWithPropsV2 from "../Logbook/View/LViewWithProps"; // TODO: confirm the path of the v2 logbook view

// Top-level page.
//
// Behavior: on load, only job metadata (JobsGrid, cards) is visible.
// Clicking a card selects it, which fetches that job (GET /jobs/{jobId})
// and swaps the grid out entirely for ActivitiesPanel — the jobs grid is
// hidden while a job is selected so only its activities table is on
// screen. "Back to jobs" (inside ActivitiesPanel) clears the selection
// and brings the grid back. The "info" icon on any card/row opens the
// full-field DetailPanel independently of that selection.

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

// Where the logbook form sends the user back to. It carries an ENCRYPTED one-time-ish token
// (?rt=...), never a readable job id. A plain ?job=<id> in the URL is ignored.
const PERFORMER_PATH = "/workflow/performer";
// Fallback for when the logbook form returns with a hard-coded path (no ?rt= in the URL): the same
// encrypted token is kept in sessionStorage just before leaving and is used once.
const RETURN_TOKEN_KEY = "jab:returnToken";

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

export default function JobActivityBoard() {
  const navigate = useNavigate();
  const [loadingBackdrop, setLoadingBackdrop] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();

  // The open job lives in React state, NOT in the URL, so typing an id into the address bar
  // cannot open a job. It is restored only from a valid return token (see jobReturnToken.js).
  const [selectedJobId, setSelectedJobId] = useState(null);
  const [restoring, setRestoring] = useState(
    () => Boolean(searchParams.get(RETURN_PARAM)) || Boolean(safeSession("get")),
  );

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

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [monthFilter, setMonthFilter] = useState(EMPTY_MONTH_FILTER);
  const [detail, setDetail] = useState(null); // { kind: 'job' | 'activity', item }
  const [flowJob, setFlowJob] = useState(null); // job whose read-only flow popup is open
  const closeFlow = useCallback(() => setFlowJob(null), []); // stable: the popup's effect depends on it
  const [busyActivityId, setBusyActivityId] = useState(null); // activity with a start/stop request in flight
  const [pendingAction, setPendingAction] = useState(null); // { job, activity, action } waiting for confirmation
  const [blockedStart, setBlockedStart] = useState(null); // { job, activity } whose start is blocked by sequence
  const closeBlocked = useCallback(() => setBlockedStart(null), []);
  const [lviewTarget, setLviewTarget] = useState(null); // { jobId, activityId } whose read-only v2 logbook view is open
  const [snack, setSnack] = useState({ open: false, dialog: "", severity: "success" });
  const currentPerformer = useMemo(() => ({ name: fetchCurrentUser(), type: "Individual" }), []);

  const showSnack = (dialog, severity = "success") => setSnack({ open: true, dialog, severity });

  // Recomputed only when the preset changes, not once per job per render.
  const monthRange = useMemo(() => getRangeForPreset(monthFilter), [monthFilter]);

  // Job list: refetched whenever the date range changes.
  const { jobs, loading: jobsLoading, error: jobsError, refreshing: jobsRefreshing, reload: reloadJobs, upsertJob, patchJob } = useJobs(monthRange);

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
  } = useJobDetail('performer',selectedJobId);

  // Live updates. REST is used when the page loads (job list, a job when it is opened) and for the manual refresh
  // button. After that every change - yours and other people's - arrives over the WebSocket as the job itself, already
  // reduced to this user (mine, enableActivityPerformance, own counters), and the list and the open job are updated
  // from it with no request. The server sends a job only to people who can see it, so there is nothing to check here.
  // A reload over REST happens only when the server asks for it (resync) and once after a reconnect.
  const lastPush = useRef(new Map()); // jobId -> { at: server time of the newest push applied, received: Date.now() }

  const onJobPushed = useCallback(
    (m) => {
      const job = m.job;
      if (!job?.jobID) return;
      const at = Date.parse(m.at);
      const seen = lastPush.current.get(job.jobID);
      if (seen && Number.isFinite(at) && at < seen.at) return; // an older push that was overtaken by a newer one
      lastPush.current.set(job.jobID, { at: Number.isFinite(at) ? at : 0, received: Date.now() });
      upsertJob(pushedToSummary(job)); // the card: new status / progress / own counters, or a job just assigned to me
      applyPushedDetail(job); // the open job's activities (ignored when it is another job)
    },
    [upsertJob, applyPushedDetail],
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

  const connection = useJobEvents({view:'performer', onJobPushed, onResync });
  const connectionRef = useRef(connection);
  useEffect(() => {
    connectionRef.current = connection;
  }, [connection]);

  // Without a live socket nobody tells us what changed, so after your own action go back to REST, as before.
  const reloadIfNotLive = useCallback(() => {
    if (connectionRef.current === "live") return;
    reloadJobDetail();
    reloadJobs();
  }, [reloadJobDetail, reloadJobs]);

  const filteredJobs = useMemo(
    () =>
      jobs.filter(
        (j) =>
          matchesQuery(j, query) &&
          matchesStatus(j, statusFilter) &&
          (!monthRange || isDateWithinRange(j.scheduledJobStartTime, monthRange.start, monthRange.end)),
      ),
    [jobs, query, statusFilter, monthRange],
  );

  // List data gives the header instantly; the fetched detail fills in the rest.
  const selectedJob = useMemo(() => {
    if (!selectedJobId) return null;
    const listJob = jobs.find((j) => j.jobID === selectedJobId);
    if (!listJob && !jobDetail) return null;

    return { ...listJob, ...jobDetail, activities: jobDetail?.activities ?? [] };
  }, [jobs, jobDetail, selectedJobId]);

  // What an action's reply already says about the activity and its job, shown at once instead of waiting for the push
  // (which follows within moments and carries everything else, e.g. which activity can be started next). Skipped when a
  // push for this job arrived after the request was sent: that push is newer than this reply.
  const applyActionResult = (job, activity, startedAt, result) => {
    const jobId = activity.jobId ?? activity.jobID ?? job.jobID;
    const seen = lastPush.current.get(jobId);
    if (seen && seen.received >= startedAt) return;
    patchActivity(activity.activityId, {
      activityStatus: result.activityStatus,
      status: result.activityStatus,
      actualActivityStartTime: result.actualActivityStartTime ?? null,
      actualActivityEndTime: result.actualActivityEndTime ?? null,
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

  // Start / stop. The server validates, decides the new status and stamps the actual times. The screen then follows the
  // reply and the push; only without a live socket is the job refetched.
  const runActivityAction = async (job, activity, action) => {
    setBusyActivityId(activity.activityId);
    const startedAt = Date.now();
    try {
      const result = await performActivityAction({ job, activity, action, onMessage: showSnack });
      showSnack("Update Successful", "success");
      applyActionResult(job, activity, startedAt, result);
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

  // "Add / replace attachment" button in the Actions column (activity Started, my activity, job open).
  const handleAttachFile = async (job, activity, file) => {
    if (isAttachmentLocked(job)) {
      showSnack(`No changes are allowed on a ${job.jobStatus} job`, "error");
      return;
    }
    setBusyActivityId(activity.activityId);
    try {
      const user = await getUserFilter();
      const info = await uploadAttachment(
        {
          tenantId: user.tenantId,
          userId: user.userId,
          groups: user.groups,
          jobId: activity.jobId ?? activity.jobID ?? job.jobID,
          activityId: activity.activityId,
        },
        file,
      );
      showSnack("Attachment saved", "success");
      patchActivity(activity.activityId, { attachmentName: info?.attachmentName ?? null }); // the push confirms it
    } catch (e) {
      showSnack(e.message || "Could not attach the file", e.queued ? "info" : "error");
      if (e.queued) setTimeout(reloadIfNotLive, 2000); // applied a moment later
    } finally {
      reloadIfNotLive();
      setBusyActivityId(null);
    }
  };

  const handleAdvanceActivity = (job, activity, action) => {
    // Rejected / Aborted jobs are view-only.
    if (isJobLocked(job)) {
      showSnack(`No actions are allowed on a ${job.jobStatus} job`, "error");
      return;
    }
    // Blocked by sequence (previous activities not finished): tell the user instead of calling the API.
    if (action === ACTION.START && !activity.enableActivityPerformance) {
      setBlockedStart({ job, activity }); // shows which earlier activities must finish first
      return;
    }
    // Every start / restart / complete is confirmed first.
    setPendingAction({ job, activity, action });
  };

  const handleConfirmAction = async () => {
    if (!pendingAction || busyActivityId) return;
    const { job, activity, action } = pendingAction;
    await runActivityAction(job, activity, action); // dialog stays open (busy) until the request settles
    setPendingAction(null);
  };

  const handleCancelAction = () => {
    if (!busyActivityId) setPendingAction(null);
  };

  // Toast when the server flips "enableActivityPerformance" for one of MY activities (e.g. the previous
  // activity was completed, so this one can now be started). The first load of a job only records the baseline.
  const enableFlagsRef = useRef({ jobId: null, flags: {} });
  useEffect(() => {
    if (!selectedJobId || !jobDetail || jobDetail.jobID !== selectedJobId) return;
    const prev = enableFlagsRef.current;
    const next = {};
    (jobDetail.activities ?? []).forEach((a) => {
      next[a.activityId] = Boolean(a.enableActivityPerformance);
      if (prev.jobId !== selectedJobId || !a.mine) return;
      const before = prev.flags[a.activityId];
      if (before === false && next[a.activityId]) {
        showSnack(`"${a.activityName}" is now available to ${a.activityStatus === "Started" ? "complete" : "start"}`, "success");
      } else if (before === true && !next[a.activityId]) {
        showSnack(`"${a.activityName}" is no longer available`, "info");
      }
    });
    enableFlagsRef.current = { jobId: selectedJobId, flags: next };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobDetail, selectedJobId]);

  // Attachments can be added / removed only while the activity is Started, on a job that is still open (not Rejected / Aborted / Completed / Sent For Approval),
  // and only by the activity's own performer. Viewing and downloading is always possible.
  const canModifyAttachments = (d) => {
    if (d.kind !== "activity" || !selectedJob || isAttachmentLocked(selectedJob)) return false;
    // Take the live row (not the snapshot stored when the panel opened) so a stop / refresh is respected.
    const live = selectedJob.activities.find((a) => a.activityId === d.item.activityId) ?? d.item;
    const mine = live.mine ?? isMyActivity(live, currentPerformer);
    return (live.activityStatus || "").trim().toLowerCase() === "started" && mine;
  };

  // Back from the logbook: reopen the job we left from, but only for a valid token that belongs to
  // this user and this tab. Anything else (typed ?job=<id>, forged / expired / foreign token) is ignored.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const token = searchParams.get(RETURN_PARAM) || safeSession("get");
      if (!token) return;
      const restored = await readReturnToken(token, fetchCurrentUser());
      if (cancelled) return; // (StrictMode re-run: keep the stored token for the second pass)
      safeSession("remove"); // use-once for the sessionStorage fallback
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          next.delete(RETURN_PARAM); // never leave the token / job in the address bar
          next.delete("job"); // legacy plain-id param is not honoured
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
    enableFlagsRef.current = { jobId: null, flags: {} };
    selectJob(null); // the cards were kept current by the pushes while the job was open
  };

  // Logbook link click: load the logbook/form info for the activity row,
  // remember the date filter, then open the logbook form page.
  async function handleLinkClick(row) {
    if (isJobLocked(selectedJob)) return; // logbook is not available for Rejected / Aborted jobs
    if (!isLogbookOpenable(row)) return; // Not Started: nothing to open yet
    // Completed / Sent For Approval: read-only v2 view in a dialog, no redirect to the logbook form.
    if (isLogbookViewOnly(row)) {
      setLviewTarget({ jobId: row.jobID ?? row.jobId ?? selectedJobId, activityId: row.activityId });
      return;
    }
    // Started (and anything else): unchanged, open the logbook form.
    setLoadingBackdrop(true);
    try {
      // The board has no tabs; the only "selected date" is a custom range start.
      const selectedDate = monthFilter.preset === "custom" ? monthFilter.from : "";
      const lv_info = await fetch_lv_info(row, selectedJob, { selectedDate });

      selectedDate?.length > 0 &&
        sessionStorage.setItem(process.env.REACT_APP_SELECTEDDATEINPERFORMER, selectedDate);

      // Encrypted return token: the logbook page sends the user back to /workflow/performer?rt=<token>.
      const token = await createReturnToken({
        jobId: selectedJobId,
        view: searchParams.get(VIEW_PARAM) || "",
        userId: fetchCurrentUser(),
      });
      if (token) safeSession("set", token);
      navigate("/workflow/LogbookForm", {
        state: { ...lv_info, returnTo: token ? `${PERFORMER_PATH}?${RETURN_PARAM}=${encodeURIComponent(token)}` : PERFORMER_PATH },
      }); // navigate to the logbook page
    } catch (e) {
      console.error("Could not open logbook:", e);
    } finally {
      setLoadingBackdrop(false);
    }
  }

  return (
    <div className="jab-scope jab-board">
      <div className="jab-board__inner">
        <header className="jab-board__header jab-board__header--bar">
          <div className="jab-board__header-text">
            <h1 className="jab-board__title">Performer</h1>
            <p className="jab-board__subtitle">
              {selectedJobId ? "Job activities" : "Your assigned jobs and activities"}
            </p>
          </div>
          {!selectedJobId && (
            <Toolbar
              query={query}
              onQueryChange={setQuery}
              statusFilter={statusFilter}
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

            <JobsGrid
              jobs={filteredJobs}
              loading={jobsLoading}
              selectedJobId={selectedJobId}
              onSelectJob={(job) => selectJob(job.jobID)}
              onShowDetail={(job) => setDetail({ kind: "job", item: job })}
              onShowFlow={setFlowJob}
            />
          </>
        )}

        {selectedJobId && (
          <ActivitiesPanel
            job={selectedJob}
            loading={detailLoading}
            error={detailError}
            onAdvanceActivity={handleAdvanceActivity}
            onAttachFile={handleAttachFile}
            onShowDetail={(activity) => setDetail({ kind: "activity", item: activity })}
            onLogbookClick={handleLinkClick}
            onBack={closeJob}
            onRefresh={handleRefreshActivities}
            refreshing={detailRefreshing}
            currentPerformer={currentPerformer}
            busyActivityId={busyActivityId}
          />
        )}
      </div>

      <GreenWaveLoaderOverlay
        show={loadingBackdrop}
        caption="Opening logbook"
        loaderProps={{ size: 160 }}
      />

      <ConfirmActionDialog
        pending={pendingAction}
        busy={Boolean(pendingAction) && busyActivityId === pendingAction.activity.activityId}
        onConfirm={handleConfirmAction}
        onCancel={handleCancelAction}
      />

      <BlockedBySequenceDialog blocked={blockedStart} onClose={closeBlocked} />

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
          canModifyAttachments={canModifyAttachments(detail)}
          onAttachmentChanged={(info) => {
            if (detail.kind === "activity" && info) patchActivity(detail.item.activityId, { attachmentName: info.attachmentName });
            reloadIfNotLive();
          }}
          onClose={() => setDetail(null)}
        />
      )}
    </div>
  );
}

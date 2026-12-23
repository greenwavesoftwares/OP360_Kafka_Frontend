import React, { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Check, X, ClipboardCheck, BookOpen, ChevronRight } from "lucide-react";
import { reviewSelfJob } from "../shared/JobActivityApi_V2";
import { getUserFilter } from "../shared/useJobActivityData";
import { getLocalVariablesForSelfJob } from "../../SelfJobCreation/SelfJobHelper";
import StatusBadge from "../shared/StatusBadge";
import Avatar from "../shared/Avatar";
import SectionLoader from "../shared/SectionLoader";
import ConfirmActionDialog from "../shared/ConfirmActionDialog";
import { BoardRoleContext } from "../shared/BoardRoleContext";
import { formatDateTime } from "../shared/formatters";
import { jobReviewerRole } from "./role";
import "./SelfJobReview.css";

const keyOf = (row) => `${row.jobid}|${row.activityid}`;

const confirm = {
  describe: (row, action) =>
    action === "APPROVE"
      ? { tone: "complete", Icon: Check, title: "Approve this self job?", lead: "Your approval is recorded.", confirmLabel: "Yes, approve", busyLabel: "Approving…", nextStatus: "Approved" }
      : { tone: "reject", Icon: X, title: "Reject this self job?", lead: "Tell the performer what needs to be corrected.", confirmLabel: "Yes, reject", busyLabel: "Rejecting…", nextStatus: "Rejected" },
  notes: () => [],
  rows: (row) => [
    { key: "performer", label: "Performer", value: row.performer || "—" },
    { key: "logbook", label: "Logbook", value: row.formname || "—" },
    { key: "done", label: "Done", value: `${formatDateTime(row.activitystarttime)} – ${formatDateTime(row.activityendtime)}` },
  ],
  subject: (row) => ({ seq: null, name: row.jobname || row.jobid, sub: row.jobid, status: row.status }),
  reason: { action: "REJECT", label: "Reason for rejection", placeholder: "What needs to be corrected?", requiredMessage: "Enter the reason for rejecting this job", maxLength: 500 },
};
const role = { ...jobReviewerRole, confirm };

/** Self job review: each row is decided on its own. Start review -> Approve / Reject. */
export default function SelfJobReview({ rows, filtering, loading, error, reload, apply, onMessage }) {
  const navigate = useNavigate();
  const [busyKey, setBusyKey] = useState(null);
  const [pending, setPending] = useState(null); // { job: row, action }

  const save = async (row, action, success, remarks) => {
    setBusyKey(keyOf(row));
    try {
      const { tenantId, userId } = await getUserFilter();
      apply(await reviewSelfJob({ tenantId, userId, jobId: row.jobid, activityId: row.activityid, action, remarks }));
      onMessage(success);
    } catch (e) {
      onMessage(e.message || "Could not update the self job", "error");
      reload(); // the list may be out of date
    } finally {
      setBusyKey(null);
    }
  };

  const decide = async (remarks) => {
    const { job: row, action } = pending;
    const approved = action === "APPROVE";
    await save(row, action, approved ? "Self job approved" : "Self job rejected", approved ? undefined : remarks);
    setPending(null);
  };

  // Same hand-off to the logbook form as the earlier page.
  const openLogbook = (r) => {
    const state = getLocalVariablesForSelfJob(
      r.jobid, r.activityid, r.jobname, r.reviewer, r.performer, r.status, r.remarks,
      r.formname, r.logbookversion, r.activitystarttime, r.activityendtime, r.reviewstarttime,
    );
    state.formId = r.logbookid;
    navigate("/workflow/LogbookForm", { state });
  };

  if (loading) return <SectionLoader text="Loading self jobs…" />;

  return (
    <BoardRoleContext.Provider value={role}>
      {error && <div className="jab-jobs-grid__empty" role="alert">{error}</div>}
      {!error && rows.length === 0 && (
        <div className="jab-jobs-grid__empty">{filtering ? "No self jobs match this search or date." : "No self jobs are waiting for review."}</div>
      )}

      <ul className="jab-self__list">
        {rows.map((row) => {
          const status = (row.status || "").trim().toLowerCase();
          const busy = busyKey === keyOf(row);
          return (
            <li key={keyOf(row)} className={`jab-self__item ${status === "sent for approval" || status === "review started" ? "jab-self__item--attention" : ""}`}>
              <div className="jab-self__top">
                <div className="jab-self__title">
                  <p className="jab-self__name">{row.jobname}</p>
                  <p className="jab-self__id">{row.jobid}</p>
                </div>
                <StatusBadge status={row.status} />
              </div>

              <div className="jab-self__person">
                <Avatar name={row.performer} type="Individual" size={28} tooltip={false} />
                <span>{row.performer || "—"}</span>
              </div>

              <dl className="jab-self__facts">
                {row.assetname && (<><dt>Asset</dt><dd>{row.assetname}</dd></>)}
                <dt>Started</dt><dd>{formatDateTime(row.activitystarttime)}</dd>
                <dt>Ended</dt><dd>{formatDateTime(row.activityendtime)}</dd>
                {row.remarks && (<><dt>Remarks</dt><dd>{row.remarks}</dd></>)}
              </dl>

              {status === "review started" ? (
                <button type="button" className="jab-self__logbook jab-self__logbook--link" onClick={() => openLogbook(row)}>
                  <BookOpen size={16} /><span>{row.formname || "Open logbook"}</span><ChevronRight size={16} />
                </button>
              ) : (
                <div className="jab-self__logbook"><BookOpen size={16} /><span>{row.formname || "—"}</span></div>
              )}

              <div className="jab-self__actions">
                {status === "sent for approval" && (
                  <button type="button" className="jab-self__btn" disabled={busy} onClick={() => save(row, "REVIEW_START", "Review started")}>
                    <ClipboardCheck size={14} /> Start review
                  </button>
                )}
                {status === "review started" && (
                  <>
                    <button type="button" className="jab-self__btn jab-self__btn--reject" disabled={busy} onClick={() => setPending({ job: row, action: "REJECT" })}>
                      <X size={14} /> Reject
                    </button>
                    <button type="button" className="jab-self__btn jab-self__btn--approve" disabled={busy} onClick={() => setPending({ job: row, action: "APPROVE" })}>
                      <Check size={14} /> Approve
                    </button>
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      <ConfirmActionDialog pending={pending} busy={Boolean(busyKey)} onConfirm={decide} onCancel={() => !busyKey && setPending(null)} />
    </BoardRoleContext.Provider>
  );
}

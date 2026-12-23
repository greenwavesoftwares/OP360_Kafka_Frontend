# jobboard

One folder for the Job Performer, the Activity Reviewer and the Job Reviewer pages.

```
jobboard/
  shared/      used by both pages (components, hooks, API, styles, document viewer)
  performer/   what only the performer page has
  reviewer/    what only the (activity) reviewer page has
  jobreviewer/ what only the job reviewer page has: approve / reject a job that is Sent For Approval
```

## Where to put it / what to change in the app

1. Copy `jobboard/` into `src/` (next to `components/`, `Logbook/`, `JobAssign/` ...). Its imports of those app folders are written as `../../Logbook/...`.
2. Point the two routes at the new boards:
   - `JobPerformer_v2/JobActivityBoard`    ->  `jobboard/performer/JobActivityBoard`
   - `ActivityReviewer_v2/JobActivityBoard` ->  `jobboard/reviewer/JobActivityBoard`
3. Delete `JobPerformer_v2/` and `ActivityReviewer_v2/` (and `performerShared.js`, which no longer exists).
4. Anything else in the app that imports from the old folders (e.g. `JobPerformer_v2/useJobEvents`) now imports from `jobboard/shared/`.

## How one component serves both pages

Each board wraps its page in `<BoardRoleContext.Provider value={role}>` (`performer/role.js`, `reviewer/role.js`).
Shared components read the role with `useBoardRole()`. A role holds only what really differs:

| field | used by |
|---|---|
| `statusFilters` | Toolbar |
| `jobTone`, `waitingCount`, `waitingLabel` | JobsCalendar |
| `jobCard` (labels, attention rule, badge) | JobCard |
| `source` | JobFlowDialog (job-detail endpoint) |
| `flow` (actions component, who is "mine", tooltip) | ActivityFlow |
| `confirm` (wording, rows, reason box) | ConfirmActionDialog |

To change the calendar colours or a dialog's wording for one page, edit that page's `role.js` / `confirmConfig.js`.
To change the component itself, edit it once in `shared/`.

## Still separate on purpose

`ActivityRow`, `ActivityCard`, `ActivitiesPanel` (header, banner, "mine" toggles) and each board's `JobActivityBoard.jsx`
stay per page: the reviewer has its own phone layout and different buttons, so merging them would change one page's UI.
The parts of the panel that were identical (back/refresh buttons, List|Flow switch, the table + cards) are in
`shared/ActivitiesPanelParts.jsx`, and the start/stop/review request flow is in `shared/activityActionCore.js`.

## Job reviewer (`jobreviewer/`)

Decides on the **job**, not on its activities. Lists the jobs whose approver is the signed-in user; the open job shows its
activities read-only and a decision bar: **Approve** (Sent For Approval -> Completed) or **Reject** (-> Rejected, reason required).
It reuses the shared Toolbar, JobsGrid / JobCard, JobsCalendar, JobFlowDialog, ActivityFlow, ConfirmActionDialog, DetailPanel,
ActivitiesPanelParts and the live-update hook; only the role (`role.js`), the dialog wording (`confirmConfig.js`) and the
board differ. Route it to `jobboard/jobreviewer/JobActivityBoard`. Its activity rows/cards are the activity reviewer's, rendered
with `isReviewer={false}` (no buttons), so `jobreviewer/` imports from `reviewer/ActivityRow`, `reviewer/ActivityCard`.

Backend it expects (add or map to what you have; the calls live in `shared/JobActivityApi_V2.js`):

| call | purpose |
|---|---|
| `GET /jobactivity/jobreviewer/jobs` | jobs where the user is the job approver |
| `GET /jobactivity/jobs/{jobId}/jobreviewer` | job + activities (same endpoint as the other pages, new `source`) |
| `PUT /jobactivity/{tenantId}/jobs/{jobId}/status` `{action: APPROVE\|REJECT, userId, groups, remarks}` | the decision; the server checks the approver and stamps the times |
| websocket `view=jobreviewer` | live pushes of the user's jobs |

Small backward-compatible changes in `shared/` for this page: `ConfirmActionDialog` accepts a decision with no activity
(`pending = {job, action}`) and an optional `confirm.subject`; `JobCard` passes the job as 2nd argument of `jobCard.attention`.

### Self jobs toggle

`Assigned jobs | Self jobs` on the job reviewer page. Self jobs (`?jobs=self`) are reviewed row by row: Start review, then
Approve or Reject (reason required). It calls v4 through `getPendingSelfJobs` and `reviewSelfJob`
in `shared/JobActivityApi_V2.js`, and uses the app's `SelfJobCreation/SelfJobHelper` to open the logbook.

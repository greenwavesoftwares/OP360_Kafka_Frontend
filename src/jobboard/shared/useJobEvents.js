import { useEffect, useRef, useState } from "react";
import { getWsTicket, jobEventsUrl } from "./JobActivityApi_V2";
import { getTenantID } from "../../UserModuleUpdated/UsermoduleApi";

const PING_MS = 25000; // the server drops sockets silent for ~75 s; proxies often cut idle ones sooner
const RESYNC_DEBOUNCE_MS = 300; // a burst of resync notices collapses into one refetch
const MAX_BACKOFF_MS = 30000;

/**
 * Live updates over one WebSocket.
 *
 * REST loads the screen once (job list, opened job). From then on the server pushes every change as the job itself,
 * already reduced to this user (mine, enableActivityPerformance, own counters), and the screen is updated from the
 * message - no request is made. The server only sends a job to people who can see it.
 *
 *   {t:"changed", jobId, activityId, type, status, at, job:{...REST shape...}}
 *   A self job arrives as the same "changed" message with type *SELFJOB*; its record goes to onSelfJobPushed.
 *   {t:"resync", jobId?}   the server could not send the job (or is overloaded): refetch that job / everything
 *
 *   onJobPushed  (m) a job arrived; m.job is the full job in REST shape, m.at the server's time of the change
 *   onResync     (m) refetch over REST: m.jobId set = that job, absent = everything. Also called once after every
 *                reconnect, because pushes sent while the socket was down are gone.
 *
 * view: "assigner" when the hook is used on the ASSIGNER page. The socket then receives the whole job (every activity,
 * not reduced to a performer; m.view === "assigner") whenever a job this user assigned changes - including a job just
 * created - instead of the performer feed. Leave it unset on the performer page.
 *
 * Returns "live" | "connecting" | "offline". While it is not "live" the caller should fall back to REST after its own
 * actions. If the backend has live updates switched off (404/503 on the ticket request) the hook gives up quietly.
 */
export default function useJobEvents({ onJobPushed, onSelfJobPushed, onResync, enabled = true, view }) {
  const [status, setStatus] = useState("offline");

  // Always call the latest callbacks without reconnecting when they change identity.
  const handlers = useRef({ onJobPushed, onSelfJobPushed, onResync });
  useEffect(() => {
    handlers.current = { onJobPushed, onSelfJobPushed, onResync };
  },[]);

  useEffect(() => {
    if (!enabled) return undefined;

    let closed = false;
    let ws = null;
    let attempt = 0;
    let hadConnection = false;
    let pingTimer = null;
    let retryTimer = null;
    const resync = { all: false, ids: new Set(), timer: null };

    const flushResync = () => {
      const { all, ids } = { all: resync.all, ids: [...resync.ids] };
      resync.all = false;
      resync.ids.clear();
      if (all) handlers.current.onResync?.({});
      else ids.forEach((jobId) => handlers.current.onResync?.({ jobId }));
    };
    const queueResync = (m) => {
      if (m?.jobId) resync.ids.add(m.jobId);
      else resync.all = true;
      clearTimeout(resync.timer);
      resync.timer = setTimeout(flushResync, RESYNC_DEBOUNCE_MS);
    };

    const send = (obj) => {
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
    };

    const scheduleRetry = () => {
      if (closed) return;
      const base = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt);
      attempt += 1;
      clearTimeout(retryTimer);
      // Jitter so every browser does not reconnect at the same instant after a deploy.
      retryTimer = setTimeout(connect, base * (0.5 + Math.random() * 0.5));
    };

    async function connect() {
      if (closed) return;
      setStatus("connecting");
      let socket;
      try {
        const tenantId = await getTenantID();
        const { ticket } = await getWsTicket(tenantId);
        if (closed) return;
        socket = new WebSocket(jobEventsUrl(ticket, view));
      } catch (e) {
        console.warn("[live] could not start", e?.status, e?.message);
        if (e?.status === 404 || e?.status === 503) {
          setStatus("offline"); // feature not deployed / switched off: stay on manual refresh
          return;
        }
        setStatus("offline");
        scheduleRetry();
        return;
      }

      ws = socket;
      socket.onopen = () => {
        if (closed) return;
        setStatus("live");
        clearInterval(pingTimer);
        pingTimer = setInterval(() => send({ op: "ping" }), PING_MS);
        // Pushes sent while the socket was down are gone: one REST reload on every reconnect (not on the first connect).
        if (hadConnection) queueResync({});
        hadConnection = true;
        attempt = 0;
      };
      socket.onmessage = (ev) => {
        let m;
        try {
          m = JSON.parse(ev.data);
        } catch {
          return;
        }
        if (m.t === "changed") {
          // A server without snapshots sends a bare notice: treat it as "refetch this job".
          // A self job record is not a job: never hand it to the job lists.
          if (m.job && m.type?.includes("SELFJOB")) handlers.current.onSelfJobPushed?.(m.job);
          else if (m.job) handlers.current.onJobPushed?.(m);
          else queueResync(m);
        } else if (m.t === "resync") {
          queueResync(m);
        }
      };
      socket.onclose = () => {
        clearInterval(pingTimer);
        if (ws === socket) ws = null;
        setStatus("offline");
        scheduleRetry();
      };
      socket.onerror = () => {}; // onclose always follows and handles the retry
    }

    // A phone that slept or a laptop that resumed: reconnect right away instead of waiting out the backoff.
    const onVisible = () => {
      if (document.visibilityState === "visible" && !closed && !ws) {
        attempt = 0;
        clearTimeout(retryTimer);
        connect();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    connect();

    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(pingTimer);
      clearTimeout(retryTimer);
      clearTimeout(resync.timer);
      if (ws) {
        ws.onclose = null;
        ws.close();
      }
    };
  }, [enabled, view]);

  return status;
}

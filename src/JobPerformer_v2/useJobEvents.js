import { useEffect, useRef, useState } from "react";
import { getWsTicket, jobEventsUrl } from "./JobActivityApi_V2";
import { getTenantID } from "../UserModuleUpdated/UsermoduleApi";

/** How often the client pings the server (ms). The server closes sockets silent for ~75 s; proxies often cut idle ones sooner. */
const PING_MS = 25000;

/** Resync requests that arrive within this window (ms) are merged into a single refetch. */
const RESYNC_DEBOUNCE_MS = 300;

/** Upper limit (ms) for the reconnect delay; the delay doubles per failed attempt until it reaches this. */
const MAX_BACKOFF_MS = 30000;

/**
 * React hook that keeps ONE WebSocket open to the job-activity backend and turns its messages into callbacks.
 *
 * How it fits together
 *   1. REST loads the screen once (job list, opened job).
 *   2. From then on the server pushes every change as the job itself, already reduced to this user
 *      (mine, enableActivityPerformance, own counters). The screen is updated from the message, with no request.
 *   3. The server only sends a job to people who can see it, so the client does no visibility checks.
 *
 * Messages received from the server
 *   {t:"changed", jobId, activityId, type, status, at, job:{...REST shape...}}
 *        a job changed; `job` is the whole job, `at` is the server's time of the change.
 *   {t:"resync", jobId?}
 *        the server could not send the job (or is overloaded): refetch that job, or everything if no jobId.
 *   {t:"pong"}
 *        reply to our ping; ignored (its only purpose is to keep the connection and the server's idle timer alive).
 *
 * Message sent to the server
 *   {op:"ping"}  every PING_MS, so the server's idle sweep does not close the socket.
 *
 * @param {Object}   options
 * @param {Function} options.onJobPushed  called as (m) when a job arrives; m.job is the full job, m.at the server time.
 * @param {Function} options.onResync     called as (m) when the screen must refetch over REST. m.jobId set = that job,
 *                                        absent = everything. Also called once after every reconnect, because pushes
 *                                        sent while the socket was down are gone.
 * @param {boolean}  [options.enabled=true]  false = never connect (and disconnect if it was connected).
 * @returns {"live"|"connecting"|"offline"} Connection state. While it is not "live" the caller should fall back to
 *          REST after its own actions. If the backend has live updates switched off (404/503 on the ticket request)
 *          the hook gives up quietly and stays "offline".
 */
export default function useJobEvents({ onJobPushed, onResync, enabled = true }) {
  /** Connection state shown to the caller: "offline" | "connecting" | "live". */
  const [status, setStatus] = useState("offline");

  // Holds the latest callbacks. The socket handlers below live for a long time, so they read the callbacks from this
  // ref instead of capturing them. A callback changing identity on re-render therefore never reconnects the socket.
  const handlers = useRef({ onJobPushed, onResync });

  // Runs after every render (no dependency array) to keep the ref pointing at the newest callbacks.
  useEffect(() => {
    handlers.current = { onJobPushed, onResync };
  });

  // Main effect: owns the whole connection lifecycle. It reruns only when `enabled` changes.
  useEffect(() => {
    if (!enabled) return undefined;

    // ---- state private to this effect run ----
    let closed = false; // set on cleanup; every async step checks it and stops quietly
    let ws = null; // the current WebSocket (null when there is none)
    let attempt = 0; // consecutive failed connects; drives the backoff, reset on success
    let hadConnection = false; // true after the first successful open; the first connect needs no resync
    let pingTimer = null; // setInterval handle for the keep-alive ping
    let retryTimer = null; // setTimeout handle for the next reconnect attempt
    const resync = { all: false, ids: new Set(), timer: null }; // pending resync requests waiting for the debounce

    /**
     * Delivers the queued resync requests to the caller and empties the queue.
     * A request for "everything" wins: one full resync is sent and the per-job ones are dropped, since it covers them.
     * Otherwise onResync is called once per distinct job id.
     */
    const flushResync = () => {
      const { all, ids } = { all: resync.all, ids: [...resync.ids] };
      resync.all = false;
      resync.ids.clear();
      if (all) handlers.current.onResync?.({});
      else ids.forEach((jobId) => handlers.current.onResync?.({ jobId }));
    };

    /**
     * Records that a refetch is needed and (re)starts the debounce timer, so a burst of notices becomes one refetch.
     * @param {{jobId?: string}} m  message that triggered it; no jobId means "refetch everything".
     */
    const queueResync = (m) => {
      if (m?.jobId) resync.ids.add(m.jobId);
      else resync.all = true;
      clearTimeout(resync.timer);
      resync.timer = setTimeout(flushResync, RESYNC_DEBOUNCE_MS);
    };

    /**
     * Sends a JSON message to the server if the socket is open; does nothing otherwise.
     * @param {Object} obj  message to serialise, for example {op:"ping"}.
     */
    const send = (obj) => {
      if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
    };

    /**
     * Plans the next connect attempt with exponential backoff and jitter.
     * The base delay is 1 s, 2 s, 4 s ... capped at MAX_BACKOFF_MS. The real wait is a random value between half
     * and all of it, so that every browser does not reconnect at the same instant after a server deploy.
     * Does nothing once the hook has been shut down.
     */
    const scheduleRetry = () => {
      if (closed) return;
      const base = Math.min(MAX_BACKOFF_MS, 1000 * 2 ** attempt);
      attempt += 1;
      clearTimeout(retryTimer);
      // Jitter so every browser does not reconnect at the same instant after a deploy.
      retryTimer = setTimeout(connect, base * (0.5 + Math.random() * 0.5));
    };

    /**
     * Opens the WebSocket.
     *
     * A browser cannot send an Authorization header on a WebSocket, so it first asks the API for a short-lived
     * ticket (an ordinary authenticated REST call) and puts that ticket in the socket URL. The ticket is only
     * checked during the handshake, so an open socket is not affected when it expires.
     *
     * If the ticket request fails:
     *   - 404 / 503  the backend has live updates switched off: stay "offline" and do not retry.
     *   - anything else (network error, 401, 500): treated as temporary, retry with backoff.
     *
     * Once the socket exists it is wired up with onopen / onmessage / onclose / onerror below.
     */
    async function connect() {
      if (closed) return;
      setStatus("connecting");
      let socket;
      try {
        const tenantId = await getTenantID();
        const { ticket } = await getWsTicket(tenantId);
        if (closed) return; // the component unmounted while the ticket request was in flight
        socket = new WebSocket(jobEventsUrl(ticket));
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

      /**
       * Socket opened: mark it live, start the keep-alive ping and reset the backoff.
       * On every reconnect (not on the first connect) one full resync is queued, because pushes sent while the
       * socket was down are gone and only a REST reload can bring the screen back to the true state.
       */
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

      /**
       * A message arrived from the server.
       *   changed + job   -> onJobPushed(m): the caller updates the card and the open job, with no request.
       *   changed (bare)  -> an older server sends only a notice: treated as "refetch this job".
       *   resync          -> queue a debounced refetch of that job (or everything).
       * Anything that is not valid JSON, or has another type (such as "pong"), is ignored.
       * @param {MessageEvent} ev  the browser's message event; ev.data is the JSON text.
       */
      socket.onmessage = (ev) => {
        let m;
        try {
          m = JSON.parse(ev.data);
          console.log("[live]", m);   // temporary
        } catch {
          return;
        }
        if (m.t === "changed") {
          // A server without snapshots sends a bare notice: treat it as "refetch this job".
          if (m.job) handlers.current.onJobPushed?.(m);
          else queueResync(m);
        } else if (m.t === "resync") {
          queueResync(m);
        }
      };

      /**
       * Socket closed (network lost, server restarted, idle sweep, ...): stop the ping, mark "offline" and schedule a
       * reconnect. Not called on a deliberate shutdown, because the cleanup function clears this handler first.
       */
      socket.onclose = () => {
        clearInterval(pingTimer);
        if (ws === socket) ws = null;
        setStatus("offline");
        scheduleRetry();
      };

      // Intentionally empty: the browser always fires "close" after "error", and onclose handles the retry.
      socket.onerror = () => {};
    }

    /**
     * Tab became visible again (a phone that slept, a laptop that resumed): reconnect right away instead of waiting
     * out the backoff. Only acts when the hook is active and there is no socket.
     *
     * Known limitation: `ws` is only assigned after the ticket request finishes, so if this fires while a connect
     * is still waiting for its ticket, a second connect can start. A "connecting" guard would prevent that.
     */
    const onVisible = () => {
      if (document.visibilityState === "visible" && !closed && !ws) {
        attempt = 0;
        clearTimeout(retryTimer);
        connect();
      }
    };
    document.addEventListener("visibilitychange", onVisible);

    // First connection attempt, as soon as the hook mounts.
    connect();

    // Cleanup (unmount, or `enabled` changed): stop every timer and listener and close the socket.
    return () => {
      closed = true;
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(pingTimer);
      clearTimeout(retryTimer);
      clearTimeout(resync.timer);
      if (ws) {
        ws.onclose = null; // so closing it on purpose does not schedule a reconnect
        ws.close();
      }
    };
  }, [enabled]);

  return status;
}
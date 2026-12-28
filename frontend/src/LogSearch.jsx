import React, { useState, useEffect } from "react";
import { Search, Clock3, LockKeyhole } from "lucide-react";
import "./log-search.css";

export function LogSearch({ item, api, date, title }) {
  const [scope, setScope] = useState(item.ip ? "related" : "host");
  const [before, setBefore] = useState("5");
  const [after, setAfter] = useState("5");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [request, setRequest] = useState(null);

  useEffect(() => {
    if (!request) return;
    const ctrl = new AbortController();
    api("alerts/" + item.id + "/logs?" + new URLSearchParams(request), {
      signal: ctrl.signal,
    })
      .then((result) => {
        if (!ctrl.signal.aborted) setData(result);
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(e.message);
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setBusy(false);
      });
    return () => ctrl.abort();
  }, [request, item.id, api]);

  function run(e) {
    e.preventDefault();
    setData(null);
    setError("");
    setBusy(true);
    setRequest({ scope, minutesBefore: before, minutesAfter: after });
  }

  return (
    <section className="log-search">
      <p>
        <LockKeyhole />
        Read-only · Search around the first and last evidence timestamps.
      </p>
      <form
        onSubmit={run}
        onChange={() => {
          setData(null);
          setError("");
        }}
      >
        <fieldset disabled={busy}>
          <label>
            Scope
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              {item.ip && <option value="related">Same host + IP</option>}
              <option value="host">Same host</option>
            </select>
          </label>
          <label>
            Before (min)
            <input
              type="number"
              min="0"
              max="60"
              required
              value={before}
              onChange={(e) => setBefore(e.target.value)}
            />
          </label>
          <label>
            After (min)
            <input
              type="number"
              min="0"
              max="60"
              required
              value={after}
              onChange={(e) => setAfter(e.target.value)}
            />
          </label>
          <button className="primary">
            <Search />
            {busy ? "Searching…" : "Search logs"}
          </button>
        </fieldset>
      </form>
      {!data && !error && (
        <p>
          Up to 60 minutes on each side. Returns up to 20 records, prioritizing
          direct evidence.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {data && (
        <>
          <div className="log-summary" role="status">
            <strong>
              {data.truncated
                ? "Showing 20 records · more available"
                : data.events.length + " records"}
            </strong>
            <p>
              {data.host}
              {data.ip ? " · " + data.ip : " · All IPs"}
            </p>
            <p>
              <Clock3 />
              {date(data.start)} – {date(data.end)} UTC
            </p>
          </div>
          {data.events.map((event) => (
            <details className="log-result" key={event.id}>
              <summary>
                <span className={event.direct ? "direct" : "context"}>
                  {event.direct ? "Evidence" : "Nearby"}
                </span>
                <strong>{title(event.event_type)}</strong>
                <small>{date(event.occurred_at_ms)}</small>
              </summary>
              <p>
                Event #{event.id} · {event.source_file} · line{" "}
                {event.line_number}
              </p>
              <pre>{event.raw_log}</pre>
              {!!event.clipped && (
                <small>
                  Preview limited to 2,048 characters. See Events for the full
                  record.
                </small>
              )}
            </details>
          ))}
        </>
      )}
    </section>
  );
}

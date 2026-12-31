import React, { useState, useEffect, useRef } from "react";
import { ShieldCheck, Copy, Check } from "lucide-react";

export function Posture({ alerts, api }) {
  const [health, set] = useState(null);
  useEffect(() => {
    const c = new AbortController();
    async function check() {
      try {
        const h = await api("health/system", { signal: c.signal });
        set(h);
      } catch {
        if (!c.signal.aborted) set(null);
      }
    }
    check();
    const timer = setInterval(check, 30000);
    return () => {
      clearInterval(timer);
      c.abort();
    };
  }, [api]);
  const open = alerts.filter((a) => a.caseStatus !== "closed"),
    critical = open.filter((a) => a.severity === "critical").length;
  const model = health?.ollama;
  const active = alerts.some((a) => a.investigation === "running");
  const pending = alerts.some((a) =>
    ["queued", "retry"].includes(a.investigation),
  );
  return (
    <div className="posture">
      <strong>Threat posture</strong>
      <span>
        {open.length} open alert{open.length === 1 ? "" : "s"}
      </span>
      <span data-warn={critical > 0}>{critical} critical</span>
      <span className={active ? "live" : ""}>
        Agent {active ? "running" : pending ? "queued" : "idle"}
      </span>
      {model && (
        <span data-ok={model.loaded === true}>
          {!model.reachable
            ? "Ollama unavailable"
            : model.loaded
              ? "Model loaded"
              : model.installed === false
                ? "Model missing"
                : model.loaded === false
                  ? "Model unloaded"
                  : "Ollama connected"}
        </span>
      )}
    </div>
  );
}

// The overview has no event/host history. Keep only a bounded sample of timestamps and hosts.
export function useRecent(api, version) {
  const [sample, setSample] = useState([]);
  useEffect(() => {
    setSample([]);
    if (!version) return;
    const controller = new AbortController();
    api("logs?page=0", { signal: controller.signal })
      .then(({ events }) => {
        if (!controller.signal.aborted)
          setSample(
            events
              .map(({ occurred_at_ms, host }) => ({
                time: occurred_at_ms,
                host,
              }))
              .reverse(),
          );
      })
      .catch(() => {});
    return () => controller.abort();
  }, [api, version]);
  return sample;
}

export function Metric({ value, index, data, recent }) {
  const first = useRef(value),
    previous = useRef(0);
  const [count, set] = useState(0);
  useEffect(() => {
    if (value == null) return;
    first.current ??= value;
    const start = performance.now(),
      from = previous.current;
    let id;
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    function tick(now) {
      const t = motion.matches
        ? 1
        : Math.min(1, Math.max(0, (now - start) / 520));
      previous.current = Math.round(value + (from - value) * (1 - t) ** 3);
      set(previous.current);
      if (t < 1) id = requestAnimationFrame(tick);
    }
    tick(start);
    return () => cancelAnimationFrame(id);
  }, [value]);
  if (value == null) return <span className="shimmer" aria-label="Loading" />;
  const delta = value - first.current;
  const sample = index === 0 || index === 3;
  const description = [
    "Cumulative events in the latest " + recent.length + " logs by event time",
    "Alerts by last evidence time",
    "Failed logins per recorded hour",
    "Distinct hosts in the latest " + recent.length + " logs by event time",
  ][index];
  let points = [];
  if (sample && recent.length > 1) {
    const start = recent[0].time,
      span = recent.at(-1).time - start;
    const hosts = new Set();
    if (span > 0)
      points = recent.map(({ time, host }, i) => {
        if (host) hosts.add(host);
        return [(time - start) / span, index === 0 ? i + 1 : hosts.size];
      });
  } else if (index === 1) {
    const times = data.alerts.map((a) => a.occurred).filter(Number.isFinite);
    if (times.length) {
      const lo = Math.min(...times),
        span = Math.max(1, Math.max(...times) - lo);
      const buckets = Array(80).fill(0);
      for (const t of times) buckets[3 + Math.round(((t - lo) * 73) / span)]++;
      points = buckets.map((n, i) => [i / 79, n]);
    }
  } else if (index === 2 && data.activity.length > 1) {
    const start = data.activity[0].hour,
      span = data.activity.at(-1).hour - start;
    points = data.activity.map((a) => [(a.hour - start) / span, a.failed]);
  }
  const peak = Math.max(1, ...points.map(([, n]) => n));
  const path = points
    .map(
      ([x, n], i) =>
        (i ? (index === 3 ? "H" : "L") : "M") +
        160 * x +
        (i && index === 3 ? "V" : " ") +
        (40 - (36 * n) / peak),
    )
    .join(" ");
  return (
    <>
      <strong>{count.toLocaleString("en-US")}</strong>
      {points.length > 1 && (
        <svg
          className="spark"
          viewBox="0 0 160 44"
          preserveAspectRatio="none"
          role="img"
          aria-label={description}
        >
          <title>{description}</title>
          <defs>
            <linearGradient id={"spark-" + index} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".26" />
              <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
            </linearGradient>
          </defs>
          <path d={path + " L160 44 H0 Z"} fill={"url(#spark-" + index + ")"} />
          <path
            d={path}
            stroke="currentColor"
            strokeWidth="2"
            fill="none"
            strokeLinejoin="round"
          />
        </svg>
      )}
      {delta !== 0 && first.current != null && (
        <small>
          {delta > 0 ? "+" : ""}
          {delta.toLocaleString("en-US")} since opening
        </small>
      )}
      {sample && points.length > 1 && (
        <span className="scope">Last {recent.length} logs</span>
      )}
    </>
  );
}

export function SeverityFilters({ alerts, filter, choose }) {
  return (
    <div className="filters" aria-label="Severity filters">
      {["", "critical", "high", "medium", "low"].map((level) => {
        const n = level
          ? alerts.filter((a) => a.severity === level).length
          : alerts.length;
        if (!n && level && filter !== level) return null;
        return (
          <button
            key={level}
            data-level={level}
            aria-pressed={filter === level}
            onClick={() => choose(level)}
          >
            {level ? level[0].toUpperCase() + level.slice(1) : "All severities"}{" "}
            <b>{n}</b>
          </button>
        );
      })}
    </div>
  );
}

export function AllClear() {
  return (
    <div className="clear">
      <ShieldCheck />
      <h2>All clear</h2>
      <p>No alerts in the current data.</p>
    </div>
  );
}

export function RowInfo({ alert, api, version }) {
  const [info, set] = useState(null);
  const [now, tick] = useState(Date.now);
  const id = alert.caseId;
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    set(null);
    if (!id) return;
    const c = new AbortController();
    api("cases/" + id, { signal: c.signal })
      .then(({ case: item }) => {
        if (!c.signal.aborted)
          set({
            confidence: item.ai_verdict ? item.confidence : null,
            assignee: item.assignee,
          });
      })
      .catch(() => {});
    return () => c.abort();
  }, [api, id, version, alert.caseStatus, alert.investigation]);
  const minutes = Math.floor((now - alert.detected_at_ms) / 60000);
  const age =
    minutes < 1
      ? "Just now"
      : minutes < 60
        ? minutes + "m ago"
        : minutes < 1440
          ? Math.floor(minutes / 60) + "h ago"
          : Math.floor(minutes / 1440) + "d ago";
  const initials = info?.assignee
    ?.split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join("")
    .toUpperCase();
  return (
    <span className="row-info">
      {Number.isFinite(info?.confidence) && (
        <span className="meter" title="AI confidence">
          AI {Math.round(info.confidence * 100)}%
          <progress max="1" value={info.confidence} />
        </span>
      )}
      {Number.isFinite(alert.detected_at_ms) && minutes >= 0 && (
        <time dateTime={new Date(alert.detected_at_ms).toISOString()}>
          {age}
        </time>
      )}
      {initials && (
        <span className="avatar" title={info.assignee}>
          {initials}
        </span>
      )}
    </span>
  );
}

export function CopyLog({ text }) {
  const [status, set] = useState("Copy log");
  useEffect(() => {
    if (status === "Copy log") return;
    const t = setTimeout(() => set("Copy log"), 2000);
    return () => clearTimeout(t);
  }, [status]);
  return (
    <button
      type="button"
      className="copy"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          set("Copied");
        } catch {
          set("Copy failed");
        }
      }}
    >
      {status === "Copied" ? <Check /> : <Copy />}
      <span aria-live="polite">{status}</span>
    </button>
  );
}

export function Confidence({ value }) {
  const pct = Math.round(value * 100);
  return (
    <strong className="confidence">
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="44" />
        <circle
          cx="50"
          cy="50"
          r="44"
          pathLength="100"
          strokeDasharray={pct + " 100"}
        />
      </svg>
      <span>
        {pct}% <small>confidence</small>
      </span>
    </strong>
  );
}

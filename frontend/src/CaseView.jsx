import { CaseActions } from "./CaseActions";
import { Decision } from "./Decision";
import React, { useEffect, useState } from "react";
import { TraceEntry } from "./ToolResults";
import "./case.css";
import {Confidence,CopyLog} from "./Overview";
import {Activity} from "lucide-react";

function Run({ item, run, api }) {
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  async function load(e) {
    if (!e.currentTarget.open || result) return;
    setError("");
    try {
      setResult(await api("alerts/" + item.id + "/runs/" + run.runId));
    } catch (err) {
      setError(err.message);
    }
  }
  return (
    <details onToggle={load}>
      <summary>
        Run #{run.runId} · {run.model} · {run.status}
      </summary>
      {error ? (
        <p role="alert">{error}</p>
      ) : !result ? (
        <p>Loading trace...</p>
      ) : (
        <ol className="iv-trace">
          {result.trace.map((row) => (
            <li key={row.step_no} style={{animationDelay:Math.min(row.step_no,6)*55+"ms"}}><Activity aria-hidden="true"/>
              <TraceEntry row={row} />
            </li>
          ))}
        </ol>
      )}
    </details>
  );
}

export function CaseView({ item, api, date, title, onSaved }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    api("cases/" + item.caseId, { signal: controller.signal })
      .then(setData)
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [item.caseId, api]);
  if (error) return <p role="alert">{error}</p>;
  if (!data) return <p className="shimmer" role="status">Loading case...</p>;
  const { case: c, alert, evidence, runs, timeline, history } = data;
  const compatible = Array.isArray(data.assignees);
  function saved(next) {
    setData(next);
    if (next.case.status !== c.status || next.case.assignee !== c.assignee) onSaved();
  }
  const events = new Map(evidence.map((e) => [e.id, e]));
  const actions = new Map(history.map((h) => [h.id, h]));
  const attempts = new Map(runs.map((r) => [r.runId, r]));
  return (
    <div className="case-view">
      <div className="case-meta">
        <strong>Case #{c.id}</strong>
        <span>{title(alert.severity)} severity</span>
        <span>{title(c.status)}</span>
        <span>{c.assignee || "Unassigned"}</span>
      </div>
      {alert.rule_id === "WD001" && (
        <section className="case-assessment" aria-label="Windows Defender">
          <strong>Windows Defender</strong>
          <p>Threat: {alert.threat || "Unknown"}</p>
          <p>Remediation: {alert.remediation
            ? [alert.remediation.action, alert.remediation.result, "#" + alert.remediation.eventId].join(" / ")
            : "No action reported"}</p>
        </section>
      )}
      {!compatible && <p role="alert">Case editing unavailable. Restart the console server and refresh this page.</p>}
      {compatible && c.status !== "closed" && (
        <div style={{ marginBottom: 14 }}>
          <CaseActions data={data} api={api} saved={saved} />
        </div>
      )}
      <section className="case-assessment" data-verdict={c.ai_verdict||"none"} aria-label="AI assessment">
        <div className="eyebrow">AI ASSESSMENT</div>
        <h2>
          {c.ai_verdict ? title(c.ai_verdict) : "No suggestion available"}
        </h2>
        {c.confidence != null && (
          <Confidence value={c.confidence}/>
        )}
        {data.summary && <p>{data.summary}</p>}
        <p>
          <b>Review guidance</b> ·{" "}
          {c.ai_verdict
            ? "Compare the cited events with the original detection before deciding."
            : "Review the original detection records manually."}
        </p>
      </section>
      <p>
        <strong>Analyst decision</strong> ·{" "}
        {c.human_verdict
          ? title(c.human_verdict) +
            " by " +
            c.reviewer +
            " · " +
            date(c.decided_at_ms) +
            " UTC"
          : "Pending"}
      </p>
      {compatible && !c.human_verdict && (
        <Decision data={data} api={api} title={title} saved={saved} />
      )}
      {c.decision_reason && <p>{c.decision_reason}</p>}
      {c.close_reason && <p>Closing reason · {c.close_reason}</p>}
      <h3>
        Timeline &amp; evidence <small>UTC</small>
      </h3>
      <ol className="case-line">
        {timeline.map(({ kind, id, at }) => {
          const e = events.get(id);
          const h = actions.get(id);
          return (
            <li key={kind + id}>
              <time>{date(at)}</time>
              {kind === "event" ? (
                <details open={id === evidence[0]?.id}>
                  <summary>
                    {title(e.event_type)} #{id} · {e.host}
                  </summary>
                  <div className="file">
                    {e.detected && <span className="badge">{e.event_type==="defender_action"?"Remediation":"Detection"}</span>} {e.cited && <span className="badge cited">AI cited</span>}
                    · {e.source_file} · line {e.line_number}
                  </div>
                  <pre>{e.raw_log}</pre><CopyLog text={e.raw_log}/>
                </details>
              ) : kind === "alert" ? (
                "Alert detected · " + alert.rule_id
              ) : kind === "run" ? (
                "Run #" + id + " started · " + attempts.get(id).status
              ) : (
                title(h.action) + " · " + (h.actor || "System")
              )}
            </li>
          );
        })}
      </ol>
      <h3>Investigation trace</h3>
      {runs.length ? (
        runs.map((run) => <Run key={run.runId} {...{ run, item, api }} />)
      ) : (
        <p>No saved runs.</p>
      )}
      <h3>Audit history</h3>
      {!history.length && <p>No recorded actions.</p>}
      {history.map((h) => (
        <div className="case-action" key={h.id}>
          <time>{date(h.occurred_at_ms)} UTC</time>
          <strong>
            {title(h.action)} · {h.actor || "System"}
          </strong>
          {(h.previous_value || h.new_value) && (
            <div>
              {h.previous_value || "None"} → {h.new_value || "None"}
            </div>
          )}
          {h.note && <div>{h.note}</div>}
        </div>
      ))}
    </div>
  );
}

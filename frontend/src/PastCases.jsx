import React, { useState } from "react";
import { History } from "lucide-react";
import "./past-cases.css";

export function PastCases({ item, api, date, title }) {
  const [limit, setLimit] = useState("5");
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  async function search() {
    setBusy(true);
    setError("");
    setData(null);
    try {
      setData(await api("alerts/" + item.id + "/past-cases?limit=" + limit));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="history-search">
      <p>
        Human decisions for {item.rule_id} before this alert was detected on{" "}
        {date(item.detected_at_ms)} UTC.
      </p>
      <div className="rep-controls">
        <label>
          Maximum results
          <select
            value={limit}
            disabled={busy}
            onChange={(e) => {
              setLimit(e.target.value);
              setData(null);
            }}
          >
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <button className="primary" disabled={busy} onClick={search}>
          <History />
          {busy ? "Searching…" : "Find past cases"}
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {data && data.cases.length === 0 && (
        <div className="rep-empty" role="status">
          <History />
          <strong>No earlier reviews found</strong>
          <p>
            No matching case had a human verdict before this alert. Review the
            current evidence independently.
          </p>
        </div>
      )}
      {!!data?.cases.length && (
        <>
          <p role="status">
            Showing {data.cases.length} · Strongest matches first, then most
            recent
          </p>
          {data.cases.map((c) => (
            <article key={c.caseId}>
              <div className="spread">
                <strong>Case #{c.caseId}</strong>
                <small>{date(c.decidedAt)} UTC</small>
              </div>
              <div className="matches">
                Matched{" "}
                {c.matched.map((field) => (
                  <span key={field}>{field}</span>
                ))}
              </div>
              <p>Human verdict</p>
              <strong>{title(c.verdict)}</strong>
              <p className="decision">
                {c.reason || "No decision reason recorded."}
                {c.clipped ? "… (truncated)" : ""}
              </p>
            </article>
          ))}
          <p>
            Past decisions provide context. Verify this alert using its own
            evidence.
          </p>
        </>
      )}
    </section>
  );
}

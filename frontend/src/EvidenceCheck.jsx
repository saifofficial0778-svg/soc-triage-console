import React, { useState } from "react";
import { ListChecks } from "lucide-react";
import "./evidence-check.css";

const reason = {
  invalid_format: "Expected a positive whole number",
  outside_run: "Not retrieved in this run",
  duplicate: "Duplicate reference",
  not_found: "Event missing from SQLite",
};

export function EvidenceCheck({ item, rows, error, api }) {
  if (!rows) return <p>{error || "Loading evidence…"}</p>;
  return (
    <CheckForm
      item={item}
      api={api}
      initial={rows
        .slice(0, 20)
        .map((e) => e.id)
        .join(", ")}
    />
  );
}

function CheckForm({ item, api, initial }) {
  const [input, setInput] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [result, setResult] = useState(null);

  async function check(e) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    setMessage("");
    const ids = input
      .split(",")
      .map((token) => token.trim())
      .map((token) =>
        /^[1-9][0-9]*$/.test(token) && Number.isSafeInteger(Number(token))
          ? Number(token)
          : token,
      );
    try {
      setResult(
        await api("alerts/" + item.id + "/check-evidence", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ evidence_event_ids: ids }),
        }),
      );
    } catch (err) {
      setMessage(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="echeck">
      <p>
        Read-only preview. Each check runs a fresh default Log Search around
        this alert. No verdict or case is saved.
      </p>
      <form onSubmit={check}>
        <label>
          Proposed event IDs
          <input
            required
            disabled={busy}
            maxLength={1800}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setResult(null);
              setMessage("");
            }}
          />
        </label>
        <small>
          Separate IDs with commas. Use event IDs, not process or case numbers.
        </small>
        <div className="actions">
          <button className="primary" disabled={busy || !input.trim()}>
            <ListChecks />
            {busy ? "Checking…" : "Check IDs"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setInput(initial);
              setResult(null);
              setMessage("");
            }}
          >
            Reset
          </button>
        </div>
      </form>
      {message && <p role="alert">{message}</p>}
      {result && (
        <div role="status">
          <div className="check-summary">
            <strong>
              {result.accepted.length} accepted · {result.rejected.length}{" "}
              rejected
            </strong>
            <p>
              Retrieved in this run: {result.retrieved.join(", ") || "None"}
            </p>
            {result.truncated && (
              <small>Only the first 20 returned events are eligible.</small>
            )}
          </div>
          {result.status === "untriaged" && (
            <p className="unsupported">
              Untriaged · No valid evidence remains.
            </p>
          )}
          {result.rejected.map((r) => (
            <div className="check-row reject" key={r.index}>
              <strong>
                {r.id === null ? "Input " + (r.index + 1) : "#" + r.id}
              </strong>
              {reason[r.reason]}
            </div>
          ))}
          {result.accepted.map((r) => (
            <div className="check-row" key={r.id}>
              <strong>#{r.id}</strong>
              {r.file} · line {r.line}
            </div>
          ))}
          <p>
            Accepted IDs confirm the source of a record. Review its content
            before relying on it.
          </p>
        </div>
      )}
    </section>
  );
}

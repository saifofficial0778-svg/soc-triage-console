import React, { useState } from "react";

export function Decision({ data, api, title, saved }) {
  const [action, choose] = useState("");
  const [choice, select] = useState("");
  const [reason, explain] = useState("");
  const [busy, lock] = useState(false);
  const [error, report] = useState("");
  const c = data.case;
  const accept = action === "accept";
  if (!action)
    return (
      <div className="decision-actions">
        {c.ai_verdict ? (
          <>
            <button className="primary" onClick={() => choose("accept")}>
              Accept
            </button>
            <button onClick={() => choose("override")}>Override</button>
          </>
        ) : (
          <button onClick={() => choose("decide")}>Record decision</button>
        )}
      </div>
    );
  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    lock(true);
    report("");
    try {
      saved(
        await api("cases/" + c.id + "/decision", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action,
            verdict: accept ? c.ai_verdict : choice,
            reason: accept ? "" : reason.trim(),
            runId: data.runs[0]?.runId ?? null,
          }),
        }),
      );
    } catch (err) {
      report(err.message);
      lock(false);
    }
  }
  return (
    <form className="decision-form" onSubmit={submit}>
      {accept ? (
        <strong>Accept the AI verdict of {title(c.ai_verdict)}?</strong>
      ) : (
        <>
          <label>
            Analyst verdict
            <select
              required
              value={choice}
              onChange={(e) => select(e.target.value)}
            >
              <option value="">Select a verdict</option>
              {["true_positive", "false_positive", "uncertain"]
                .filter((v) => v !== c.ai_verdict)
                .map((v) => (
                  <option key={v} value={v}>
                    {title(v)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            Decision reason
            <textarea
              required
              maxLength={2000}
              rows={3}
              value={reason}
              onChange={(e) => explain(e.target.value)}
            />
          </label>
        </>
      )}
      <small>
        Recorded under the local server account. This decision is final.
      </small>
      {error && <div role="alert">{error}</div>}
      <div className="decision-actions">
        <button
          className="primary"
          disabled={busy || (!accept && (!choice || !reason.trim()))}
        >
          Confirm decision
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            choose("");
            select("");
            explain("");
            report("");
          }}
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

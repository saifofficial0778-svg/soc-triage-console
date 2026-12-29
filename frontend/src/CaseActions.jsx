import React, { useState } from "react";

export function CaseActions({ data, api, saved }) {
  const { case: c, assignees } = data;
  const [action, open] = useState("");
  const [value, setValue] = useState("");
  const [busy, lock] = useState(false);
  const [error, report] = useState("");
  function reset() {
    open("");
    setValue("");
    report("");
  }
  async function submit(e) {
    e.preventDefault();
    if (busy || !value.trim()) return;
    lock(true);
    try {
      const body =
        action === "assign"
          ? { action, assignee: value, previous: c.assignee }
          : { action, note: value };
      saved(
        await api("cases/" + c.id + "/actions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
      reset();
    } catch (err) {
      report(err.message);
    } finally {
      lock(false);
    }
  }
  if (!action)
    return (
      <div className="decision-actions">
        <button onClick={() => open("assign")}>
          {c.assignee ? "Reassign" : "Assign"}
        </button>
        <button onClick={() => open("comment")}>Comment</button>
        {c.status === "reviewed" && (
          <button onClick={() => open("close")}>Close case</button>
        )}
      </div>
    );
  const options = assignees.filter((name) => name !== c.assignee);
  return (
    <form className="decision-form" onSubmit={submit}>
      {action === "assign" ? (
        <label>
          Assign to
          <select
            required
            value={value}
            onChange={(e) => setValue(e.target.value)}
          >
            <option value="">
              {options.length
                ? "Select an analyst"
                : "No other analysts available"}
            </option>
            {options.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
        </label>
      ) : (
        <label>
          {action === "close" ? "Closing reason" : "Case comment"}
          <textarea
            required
            maxLength={2000}
            rows={3}
            value={value}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
      )}
      {action === "close" && (
        <small>Closing locks this case for further edits.</small>
      )}
      {error && <div role="alert">{error}</div>}
      <div className="decision-actions">
        <button className="primary" disabled={busy || !value.trim()}>
          {
            {
              assign: "Save assignment",
              comment: "Add comment",
              close: "Confirm closure",
            }[action]
          }
        </button>
        <button type="button" disabled={busy} onClick={reset}>
          Cancel
        </button>
      </div>
    </form>
  );
}

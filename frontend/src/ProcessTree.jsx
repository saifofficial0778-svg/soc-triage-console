import React, { useState } from "react";
import { Folder, Terminal, GitBranch, ChevronDown } from "lucide-react";
import "./process-tree.css";

export function ProcessTree({ item, rows, error, api, date }) {
  const [selected, setSelected] = useState("");
  const [tree, setTree] = useState(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  if (!rows) return <p>{error || "Loading evidence…"}</p>;
  const choices = rows.filter(
    (e) =>
      e.platform === "windows" &&
      e.event_type === "process_created" &&
      e.process_id != null,
  );
  if (!choices.length)
    return (
      <div className="rep-empty">
        <GitBranch />
        <strong>No process creation event</strong>
        <p>This alert has no Windows process creation evidence with a PID.</p>
      </div>
    );
  const event = selected || choices[0].id;
  async function trace() {
    setTree(null);
    setMessage("");
    setBusy(true);
    try {
      setTree(await api("alerts/" + item.id + "/process-tree/" + event));
    } catch (e) {
      setMessage(e.message);
    } finally {
      setBusy(false);
    }
  }
  const parent = tree?.nodes[0]?.parentPid;
  const reasons = {
    missing: "No earlier creation record found for parent PID " + parent + ".",
    ambiguous:
      "Multiple records match parent PID " + parent + " at the same time.",
    cycle: "A repeated event prevented further tracing.",
    no_parent: "No further parent PID was recorded.",
    depth_limit: "Five-record limit reached.",
  };
  return (
    <section className="tree">
      <p>
        Trace the selected process back through Windows creation logs on this
        host.
      </p>
      <div className="rep-controls">
        <label>
          Alert evidence
          <select
            disabled={busy}
            value={event}
            onChange={(e) => {
              setSelected(e.target.value);
              setTree(null);
              setMessage("");
            }}
          >
            {choices.map((e) => (
              <option key={e.id} value={e.id}>
                Event #{e.id} · PID {e.process_id}
              </option>
            ))}
          </select>
        </label>
        <button className="primary" disabled={busy} onClick={trace}>
          <GitBranch />
          {busy ? "Tracing…" : "Trace process"}
        </button>
      </div>
      {message && <p role="alert">{message}</p>}
      {tree && (
        <>
          <div className="tree-note" role="status">
            <strong>
              {tree.host} · {tree.nodes.length}{" "}
              {tree.nodes.length === 1 ? "record" : "records"}
            </strong>
            <p>{reasons[tree.stop]}</p>
          </div>
          <ol>
            {tree.nodes.map((n) => {
              const target = n.eventId === tree.eventId;
              return (
                <li key={n.eventId}>
                  <details className={target ? "target" : ""}>
                    <summary>
                      {target ? <Terminal /> : <Folder />}
                      <span>
                        <small>
                          {target ? "Alert process" : "Inferred ancestor"} · PID{" "}
                          {n.pid}
                        </small>
                        <strong>{n.name}</strong>
                        <small>
                          {date(n.time)} UTC{n.user ? " · " + n.user : ""}
                        </small>
                      </span>
                      <ChevronDown />
                    </summary>
                    <div className="tree-detail">
                      <p>
                        Parent PID {n.parentPid ?? "unknown"} · Event #
                        {n.eventId}
                      </p>
                      <strong>
                        {n.file} · line {n.line}
                      </strong>
                      <pre>{n.raw}</pre>
                      {n.clipped && <p>Preview limited to 2,048 characters.</p>}
                    </div>
                  </details>
                </li>
              );
            })}
          </ol>
          <p>
            Links use the latest matching PID on this host at or before each
            event. Missing logs or PID reuse can affect the result.
          </p>
        </>
      )}
    </section>
  );
}

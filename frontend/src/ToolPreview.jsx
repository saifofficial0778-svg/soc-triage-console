import React, { useState } from "react";
import { Cpu } from "lucide-react";

export function ToolPreview({ item, api }) {
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  async function run() {
    setBusy(true);
    setError("");
    setData(null);
    try {
      setData(
        await api("alerts/" + item.id + "/tool-preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        }),
      );
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="tool-preview">
      <div className="spread">
        <strong>Qwen 2.5 7B · Local</strong>
        <button className="primary" onClick={run} disabled={busy}>
          <Cpu />
          {busy ? "Running…" : "Run one step"}
        </button>
      </div>
      <p>
        The model selects one of four read-only tools. This preview does not
        save a verdict or case.
      </p>
      {busy && (
        <p role="status">
          Waiting for local inference. This can take up to two minutes.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {data && (
        <article>
          <div className="eyebrow">Selected tool</div>
          <h2>{data.name}</h2>
          <p>
            {(data.durationMs / 1000).toFixed(2)} s ·{" "}
            {data.usage?.input_tokens ?? "—"} input tokens ·{" "}
            {data.usage?.output_tokens ?? "—"} output tokens
          </p>
          <p>Available tools: {data.available.join(", ")}</p>
          <strong>Validated arguments</strong>
          <pre>{JSON.stringify(data.args, null, 2)}</pre>
          <details>
            <summary>View tool result</summary>
            <pre>{JSON.stringify(data.result, null, 2)}</pre>
          </details>
        </article>
      )}
    </section>
  );
}

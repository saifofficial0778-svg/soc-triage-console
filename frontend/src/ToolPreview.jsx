import React, { useState } from "react";
import { Cpu } from "lucide-react";

export function ToolPreview({ item, api }) {
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  async function run(loop) {
    setBusy(true);
    setError("");
    setData(null);
    try {
      setData(
        await api("alerts/" + item.id + (loop ? "/tool-loop" : "/tool-preview"), {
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
      <div className="spread" style={{flexWrap:"wrap",gap:10}}>
        <strong>Qwen 2.5 7B · Local</strong>
        <button className="primary" onClick={()=>run(false)} disabled={busy}>
          <Cpu />
          {busy ? "Running…" : "Run one step"}
        </button>
        <button className="primary" onClick={()=>run(true)} disabled={busy}>
          Run investigation
        </button>
      </div>
      <p>
        Run one lookup or let Qwen review each result and choose the next tool. Up to six read-only calls. No verdict or case is saved.
      </p>
      {busy && (
        <p role="status">
          Waiting for local inference. This can take up to two minutes.
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <Assessment value={data?.assessment} />
      {data?.steps && (
        <article>
          <div className="eyebrow">Investigation timeline</div>
          <h2>{data.steps.length} completed · {(data.durationMs/1000).toFixed(1)} s</h2>
          <p role="status">{{
            timeout:"Investigation reached the two-minute limit. Review completed steps before retrying.",
            tool_timeout:"Tool exceeded three seconds. Investigation incomplete.",
            tool_error:"Tool failed. Investigation incomplete.",
            model_error:"Local model failed. Check Ollama and retry.",
            finished:"Model finished the investigation.",
            blocked:"Stopped before an invalid or out-of-scope lookup.",
            limit:"Stopped at the six-call limit.",
            repeat:"Stopped before repeating the same lookup.",
            no_call:"Model returned no tool call or completion signal."
          }[data.stop]}</p>
          {data.failedTool && <p>Stopped at <strong>{data.failedTool}</strong></p>}
          {data.steps.map((step,i)=>(
            <details key={i}>
              <summary>{i+1}. {step.name} · {step.durationMs} ms</summary>
              <strong>Validated arguments</strong>
              <pre>{JSON.stringify(step.args,null,2)}</pre>
              <strong>Tool result</strong>
              <pre>{JSON.stringify(step.result,null,2)}</pre>
            </details>
          ))}
        </article>
      )}
      {data && !data.steps && (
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
function Assessment({ value }) {
  if (!value) return null;
  return (
    <section aria-label="AI assessment" style={{background:"#f2f7f9",borderRadius:12,padding:18,marginBottom:20,overflowWrap:"anywhere"}}>
      <div className="eyebrow">AI suggestion / Human review required</div>
      {value.status === "suggested" ? (
        <>
          <h2>{{true_positive:"True positive",false_positive:"False positive",uncertain:"Uncertain"}[value.verdict]}</h2>
          <strong>Model confidence {Math.round(value.confidence*100)}%</strong>
          <p>{value.summary}</p>
          <strong>Verified event references</strong>
          <ul>{value.evidence.map(e=><li key={e.id}>#{e.id} / {e.file} / line {e.line}</li>)}</ul>
        </>
      ) : (
        <>
          <h2>Untriaged</h2>
          <p>{{
            incomplete:"Investigation incomplete. Review the timeline below.",
            no_evidence:"No valid event references. Review the alert manually.",
            invalid_output:"The model response did not match the verdict format.",
            timeout:"The investigation timed out during assessment.",
            model_error:"The local model could not generate a verdict."
          }[value.reason]}</p>
        </>
      )}
      {value.rejected.length>0 && <p role="alert">Excluded references: {value.rejected.length}. Check the summary against the remaining evidence.</p>}
    </section>
  );
}

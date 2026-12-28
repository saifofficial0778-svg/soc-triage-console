import {ToolStep, TraceEntry, References, human} from "./ToolResults";
import React, { useEffect, useState } from "react";
import { Cpu } from "lucide-react";

export function ToolPreview({ item, api }) {
  const [loading,setLoading]=useState(false);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [runs,setRuns]=useState([]);
  const [showTrace,setShowTrace]=useState(false);
  const base="alerts/"+item.id+"/runs";
  useEffect(()=>{
    let active=true;
    api(base).then(rows=>{if(active)setRuns(rows)})
      .catch(e=>{if(active)setError(e.message)});
    return ()=>{active=false};
  },[base]);
  async function openRun(id) {
    if (!id) {setData(null);return;}
    setLoading(true);
    setBusy(true);
    setShowTrace(false);
    setError("");
    try {setData(await api(base+"/"+id))}
    catch(e){setError(e.message)}
    finally{setBusy(false);setLoading(false)}
  }
  async function run(loop) {
    setShowTrace(false);
    setBusy(true);
    setError("");
    setData(null);
    try {
      const result=await api("alerts/" + item.id + (loop ? "/tool-loop" : "/tool-preview"), {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
      setData(result);
      if (loop && result.runId) {
        setRuns(await api(base));
        setData(await api(base+"/"+result.runId));
      }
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
          {busy && !loading ? "Running…" : "Run one step"}
        </button>
        <button className="primary" onClick={()=>run(true)} disabled={busy}>
          Run investigation
        </button>
      </div>
      <p>
        Run one lookup or let Qwen review each result and choose the next tool. Up to six read-only calls. Full investigations are saved locally. Single lookups stay temporary.
      </p>
      <label>Investigation history
        <select style={{width:"100%",margin:"8px 0 16px"}} disabled={busy}
          value={data?.runId??""} onChange={e=>openRun(e.target.value)}>
          <option value="">Select a saved run ({runs.length})</option>
          {runs.map(r=><option key={r.runId} value={r.runId}>
            #{r.runId} / {new Date(r.started).toLocaleString()} / {r.status}
          </option>)}
        </select>
      </label>
      {data?.trace && <div>
        <p>Run #{data.runId} / {data.model} / {data.inputTokens??"N/A"} input tokens / {data.outputTokens??"N/A"} output tokens</p>
        <button type="button" onClick={()=>setShowTrace(!showTrace)}>{showTrace?"Hide trace":"View saved trace"}</button>
        {showTrace && <ol className="iv-trace">{data.trace.map(row=><li key={row.step_no}>
          <TraceEntry row={row}/>
        </li>)}</ol>}
      </div>}
      {busy && (
        <p role="status">
          {loading?"Opening saved investigation…":"Waiting for local inference. This can take up to two minutes."}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      <Assessment value={data?.assessment} steps={data?.steps} />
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
          {data.failedTool && <p>Stopped at <strong>{human(data.failedTool)}</strong></p>}
          <div className="iv-timeline" key={data.runId??"new"}>{data.steps.map((step,i)=><ToolStep key={i} step={step}/>)}</div>
        </article>
      )}
      {data && !data.steps && (
        <article>
          <div className="eyebrow">Selected tool</div>
          <h2>{human(data.name)}</h2>
          <p>
            {(data.durationMs / 1000).toFixed(2)} s ·{" "}
            {data.usage?.input_tokens ?? "—"} input tokens ·{" "}
            {data.usage?.output_tokens ?? "—"} output tokens
          </p>
          <ToolStep step={data} single/>
        </article>
      )}
    </section>
  );
}
function Assessment({ value,steps }) {
  if (!value) return null;
  return (
    <section aria-label="AI assessment" style={{background:"#f2f7f9",borderRadius:12,padding:18,marginBottom:20,overflowWrap:"anywhere"}}>
      <div className="eyebrow">AI suggestion / Human review required</div>
      {value.status === "suggested" ? (
        <>
          <h2>{{true_positive:"True positive",false_positive:"False positive",uncertain:"Uncertain"}[value.verdict]}</h2>
          <strong>Model confidence {Math.round(value.confidence*100)}%</strong>
          <meter aria-label="Model confidence" min="0" max="1" value={value.confidence}/>
          <p>{value.summary}</p>
          <strong>Verified event references</strong>
          <References value={value} steps={steps}/>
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

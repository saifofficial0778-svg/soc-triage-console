import {ToolStep, TraceEntry, References, human} from "./ToolResults";
import React, { useEffect, useState } from "react";
import { Cpu } from "lucide-react";

export function ToolPreview({ item, api, onSaved }) {
  const [loading,setLoading]=useState(true);
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [runs,setRuns]=useState([]);
  const [showTrace,setShowTrace]=useState(false);
  const retry=item.investigation==="retry";
  const pending=["queued","running"].includes(item.investigation);
  const base="alerts/"+item.id+"/runs";
  useEffect(()=>{
    if(pending) return;
    setLoading(true);
    let active=true;
    api(base).then(async rows=>{
      if(!active) return;
      setRuns(rows);
      if(rows.length){
        const latest=await api(base+"/"+rows[0].runId);
        if(active) setData(latest);
      }
    })
      .catch(e=>{if(active)setError(e.message)})
      .finally(()=>{if(active)setLoading(false)});
    return ()=>{active=false};
  },[base,pending,item.retryCount]);
  async function openRun(id) {
    if (!id) {setData(null);return;}
    setLoading(true);
    setShowTrace(false);
    setError("");
    try {setData(await api(base+"/"+id))}
    catch(e){setError(e.message)}
    finally{setLoading(false)}
  }
  async function run() {
    setShowTrace(false);
    setBusy(true);
    setError("");
    try {
      const result=await api("alerts/" + item.id + "/tool-loop", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
      setData(result);
      if (result.runId) {
        onSaved?.();
        setRuns(await api(base));
        setData(await api(base+"/"+result.runId));
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  if(pending) return <section className="auto-status" data-running={item.investigation==="running"} role="status">
    <strong>{item.investigation==="queued"?"Queued for investigation":"Investigating automatically"}</strong>
    <p>{item.investigation==="queued"?"The local model processes one alert at a time.":"You can close this window. The result will be saved here."}</p>
  </section>;
  return (
    <section className="tool-preview" aria-busy={busy}>
      <div className="spread" style={{flexWrap:"wrap",gap:10}}>
        <strong><Cpu size={16}/> Local investigation</strong>
        {retry ? <strong role="status">Retry scheduled · {item.retryCount} of 3</strong> :
        <button className="primary" onClick={run} disabled={busy||loading}>
          {busy?"Investigating...":runs.length?"Re-investigate":"Run investigation"}
        </button>}
      </div>
      {retry && <p>Next attempt from {new Date(item.nextRetryAt).toUTCString()}. The worker will retry automatically when available.</p>}
      {!loading && !runs.length && !busy && !error &&
        <p>Review this alert with the local model. Results are saved for analyst review.</p>}
      {runs.length>0 && <label>Investigation history
        <select style={{width:"100%",margin:"8px 0 16px"}} disabled={busy||loading}
          value={data?.runId??""} onChange={e=>openRun(e.target.value)}>
          {!data && <option value="">Select a saved run</option>}
          {runs.map(r=><option key={r.runId} value={r.runId}>
            #{r.runId} / {new Date(r.started).toLocaleString()} / {r.status}
          </option>)}
        </select>
      </label>}
      {(busy||loading) && (
        <p role="status">
          {loading?"Opening saved investigation…":"Waiting for local inference. This can take up to two minutes."}
        </p>
      )}
      {error && <p role="alert">{error}</p>}
      {busy && data && <p>Showing the previous saved result while the new run completes.</p>}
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
      {data?.trace && <div className="audit-footer">
        <p>Run #{data.runId} / {data.model} / {data.inputTokens??"N/A"} input tokens / {data.outputTokens??"N/A"} output tokens</p>
        <button type="button" onClick={()=>setShowTrace(!showTrace)}>{showTrace?"Hide trace":"View saved trace"}</button>
        {showTrace && <ol className="iv-trace">{data.trace.map(row=><li key={row.step_no} style={{animationDelay:Math.min(row.step_no,6)*55+"ms"}}>
          <TraceEntry row={row}/>
        </li>)}</ol>}
      </div>}
    </section>
  );
}
function Assessment({ value,steps }) {
  if (!value) return null;
  return (
    <section aria-label="AI assessment" className="assessment" data-verdict={value.verdict}>
      <div className="eyebrow">AI suggestion / Analyst review required</div>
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

import React from "react";
import { Search, ShieldCheck, Network, History, ChevronDown, Code2 } from "lucide-react";
import "./investigation.css";

const utc = ms => ms == null ? "Unknown" : new Date(ms).toISOString().slice(0,19).replace("T"," ")+" UTC";
export const human = s => s.replaceAll("_"," ").replace(/^./,c=>c.toUpperCase());
const count = (n,label) => n+" "+label+(n===1?"":"s");

function Source({file,line,raw,clipped}) {
  return <div className="iv-source">{file} · Line {line}
    {raw && <pre>{raw}</pre>}
    {Boolean(clipped) && <small>Excerpt only. The saved log was truncated.</small>}
  </div>;
}

function Logs({r,args}) {
  return <>
    <strong>{r.host} · {r.ip || "All source IPs"}</strong>
    <p>{utc(r.start)} – {utc(r.end)}<br/>{args.minutesBefore} min before · {args.minutesAfter} min after · {args.scope==="host"?"Same host":r.ip?"Same host and IP":"Same host"}</p>
    {r.truncated && <p>Only the first set of matching events is shown.</p>}
    {!r.events.length && <p>No events in this window.</p>}
    {r.events.map(e=><details className="iv-event" key={e.id}>
      <summary>
        <span>{utc(e.occurred_at_ms)}<small>#{e.id}</small></span>
        <span>{human(e.event_type)}<small>{e.username || "No user"} · {e.source_ip || "No IP"}</small></span>
        <span className={e.direct?"iv-good":"iv-tag"}>{e.direct?"Evidence":"Nearby"}</span>
      </summary>
      <Source file={e.source_file} line={e.line_number} raw={e.raw_log} clipped={e.clipped}/>
    </details>)}
  </>;
}

function Reputation({r}) {
  return <div className="iv-reputation">
    <strong>{r.ip}</strong> <span className={r.reputation==="suspicious"?"iv-warn":r.reputation==="trusted"?"iv-good":"iv-tag"}>{human(r.reputation)}</span>
    <p>{r.reason}</p>
    <small>{r.listed?"Local list · Updated "+utc(r.updatedAt):"Not on the local list. Risk is unknown."}</small>
    <Source {...r.evidence}/>
  </div>;
}

function Processes({r}) {
  return <>
    <strong>{r.host}</strong>
    <p>Oldest known parent first. Links are inferred from host, process ID and time.</p>
    <small>{{no_parent:"No earlier parent recorded.",depth_limit:"Five-process limit reached.",missing:"Earlier parent missing.",ambiguous:"Multiple possible parents.",cycle:"Repeated process detected."}[r.stop]}</small>
    <div className="iv-tree">{r.nodes.map(n=>
      <details key={n.eventId}>
        <summary>{n.name} · PID {n.pid} {n.eventId===r.eventId && <span className="iv-tag">Selected</span>}
          <small>{n.user || "No user"} · {utc(n.time)}</small>
        </summary>
        <p>Event #{n.eventId} · Parent PID {n.parentPid??"unknown"}</p>
        <Source {...n}/>
      </details>)}</div>
  </>;
}

function Cases({r,args}) {
  return <>
    <strong>Rule {r.rule}</strong>
    <p>Up to {args.limit} analyst decisions before {utc(r.before)}</p>
    {!r.cases.length && <p>No earlier decisions matched this rule.</p>}
    {r.cases.map(c=><details className="iv-case" key={c.caseId}>
      <summary>Case #{c.caseId} · {human(c.verdict)}
        <small>{utc(c.decidedAt)} · Matched {c.matched.join(", ")}</small>
      </summary>
      <p>{c.reason || "No reason recorded"}{c.clipped?" (excerpt)":""}</p>
    </details>)}
  </>;
}

const tools={
  log_search:[Search,Logs,r=>count(r.events.length,"event")+" · "+r.host],
  ip_reputation:[ShieldCheck,Reputation,r=>r.ip+" · "+human(r.reputation)],
  process_tree:[Network,Processes,r=>r.nodes.length+" in chain · "+r.host],
  past_cases:[History,Cases,r=>count(r.cases.length,"prior decision")]
};

export function ToolStep({step,single=false}) {
  const {name,args,result:r,durationMs}=step;
  const [Icon,Body,caption]=tools[name] || [Code2,()=>null,()=>"Technical details available"];
  return <details className="iv-step" open={single || undefined} data-tool={name}>
    <summary>
      <span className="iv-icon"><Icon size={18}/></span>
      <span>{human(name)}<small>{caption(r)}</small></span>
      {!single && <small>{durationMs} ms</small>}<ChevronDown size={16}/>
    </summary>
    <div className="iv-body">
      <Body r={r} args={args}/>
      <details className="iv-json">
        <summary>View raw JSON</summary>
        <strong>Validated arguments</strong><pre>{JSON.stringify(args,null,2)}</pre>
        <strong>Tool result</strong><pre>{JSON.stringify(r,null,2)}</pre>
      </details>
    </div>
  </details>;
}

export function References({value,steps}) {
  const records=new Map();
  for(const {name,result} of steps){
    if(name==="process_tree") for(const n of result.nodes)
      records.set(n.eventId,{label:n.name,time:n.time,raw:n.raw,clipped:n.clipped});
    if(name==="log_search") for(const e of result.events)
      records.set(e.id,{label:human(e.event_type),time:e.occurred_at_ms,raw:e.raw_log,clipped:e.clipped});
  }
  return <ul className="iv-refs">{value.evidence.map(e=>{
    const row=records.get(e.id);
    return <li key={e.id}>{row?<details>
      <summary>#{e.id} · {row.label}<small>{utc(row.time)}</small></summary>
      <Source {...e} {...row}/>
    </details>:<span>#{e.id} · {e.file} · Line {e.line}</span>}</li>;
  })}</ul>;
}

export function TraceEntry({row}) {
  const {content:c,kind}=row;
  if(kind==="tool_result") return <ToolStep step={c}/>;
  let text;
  if(kind==="tool_call"){
    const a=c.args;
    text={
      log_search:(a.scope==="host"?"Same host":"Related events")+" · "+a.minutesBefore+" min before · "+a.minutesAfter+" min after",
      process_tree:"Starting event #"+a.eventId,
      ip_reputation:a.ip,
      past_cases:"Up to "+a.limit+" prior decisions"
    }[row.tool_name];
  } else if(kind==="model_response"){
    text=c.calls?.length ? "Requested "+c.calls.map(call=>human(call.name)).join(", ") :
      c.content==="DONE"?"Finished gathering evidence":"Returned a response for validation";
  } else if(kind==="prompt") text=count(c.length,"message")+" sent to the local model";
  else if(kind==="error") text=human(c.reason)+(c.correction?" / Correction requested ("+c.correction+" of 2)":"");
  else if(kind==="verdict") text=human(c.assessment.verdict??"untriaged");
  return <>
    <strong>{human(kind)} {row.tool_name && human(row.tool_name)}</strong>
    <small>{utc(row.occurred_at_ms)} {row.duration_ms!=null && " · "+row.duration_ms+" ms"}</small>
    <div>{text}</div>
    <details className="iv-json"><summary>View raw JSON</summary><pre>{JSON.stringify(c,null,2)}</pre></details>
  </>;
}

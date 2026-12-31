import { SystemHealth } from './SystemHealth';
import { Session, BrandMark } from './Session';
import { CaseView } from './CaseView';
import { ToolPreview } from "./ToolPreview";
import { PastCases } from "./PastCases";
import { ProcessTree } from "./ProcessTree";
import { Reputation } from "./Reputation";
import React, { useState, useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import {
  Activity, LayoutDashboard,
  ScrollText,
  Upload,
  Database,
  ShieldAlert,
  Monitor,
  KeyRound,
  RefreshCw,
  Search,
  ChevronRight,
  ChevronLeft,
  X,
  Layers,
  FileText,
  Terminal,
  UserPlus,
  Fingerprint,
  LockKeyhole,
} from "lucide-react";
import "@fontsource-variable/inter/index.css";
import "./style.css";
import "./console.css";
import {useRecent,Metric,Posture,SeverityFilters,RowInfo,AllClear} from "./Overview";
import { LogSearch } from "./LogSearch";
import { Charts } from "./Charts";

const number = (n) => n.toLocaleString("en-US");
const date = (t) =>
  t == null ? "—" : new Date(t).toISOString().slice(0, 19).replace("T", " ");
const title = (s) =>
  s.replaceAll("_", " ").replace(/^./, (x) => x.toUpperCase());
async function api(path, options) {
  const r = await fetch("/api/" + path, options);
  if (!r.headers.get("content-type")?.includes("application/json"))
    throw Error("Local API unavailable. Check the console server.");
  const data = await r.json();
  if (!r.ok) {
    if (r.status === 401 && path !== "login")
      window.dispatchEvent(new Event("session-ended"));
    const message = r.status === 429 ? "Too many requests. Retry in " + r.headers.get("Retry-After") + " seconds." : data.error;
    throw Object.assign(Error(message || "Request failed"), {status:r.status});
  }
  return data;
}

function Modal({ close, children, label, wide }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      aria-label={label}
      className={wide ? "wide" : ""}
      ref={ref}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="inside">
        <button className="icon close" aria-label="Close" onClick={close}>
          <X />
        </button>
        {children}
      </div>
    </dialog>
  );
}

function Evidence({ item, onSaved }) {
  const [opened,setOpened]=useState(false);
  const [tab, setTab] = useState(item.caseId ? "case" : "evidence");
  const [rows, setRows] = useState(item.raw_log ? [item] : null),
    [error, setError] = useState("");
  useEffect(() => {
    if (!item.raw_log)
      api("alerts/" + item.id + "/evidence")
        .then(setRows)
        .catch((e) => setError(e.message));
  }, [item]);
  return (
    <>
      <div className="eyebrow">
        {item.rule_id || "EVENT #" + item.id} / {item.host}
      </div>
      <h2>{item.title || title(item.event_type)}</h2>
      {!item.raw_log && (
        <div className="log-tabs" role="group" aria-label="Alert views">
          {[
            ...(item.caseId ? [["case","Case overview"]] : []),
            ["evidence","Evidence"],
            ["model","AI Investigation"],
            ["logs","Log search"],
            ...(rows?.some(e=>e.source_ip) ? [["ip","IP reputation"]] : []),
            ...(rows?.some(e=>e.platform==="windows" && e.event_type==="process_created" && e.process_id!=null)
              ? [["tree","Process tree"]] : []),
            ["history","Past cases"]
          ].map(([key,label])=>
            <button key={key} aria-pressed={tab===key} onClick={()=>{
              if(key==="model") setOpened(true);
              setTab(key);
            }}>{label}</button>
          )}
        </div>
      )}
      {opened && <div hidden={tab!=="model"}><ToolPreview key={item.id} item={item} api={api} onSaved={onSaved}/></div>}
      {tab === "case" ? <CaseView onSaved={onSaved} key={item.caseId + "-" + item.investigation} item={item} api={api} date={date} title={title} /> : tab === "model" ? null : tab === "history" ? (
        <PastCases item={item} api={api} date={date} title={title} />
      ) : tab === "tree" ? (
        <ProcessTree
          item={item}
          rows={rows}
          error={error}
          api={api}
          date={date}
        />
      ) : tab === "ip" ? (
        <Reputation
          item={item}
          rows={rows}
          error={error}
          api={api}
          date={date}
          title={title}
        />
      ) : tab === "logs" ? (
        <LogSearch item={item} api={api} date={date} title={title} />
      ) : (
        <>
          {" "}
          <p>
            {rows
              ? rows.length +
                " source record" +
                (rows.length === 1 ? "" : "s") +
                " · Times in UTC"
              : error || "Fetching evidence…"}
          </p>
          {rows?.map((e) => (
            <article key={e.id}>
              <div className="spread">
                <strong>{title(e.event_type)}</strong>
                <small>{date(e.occurred_at_ms)}</small>
              </div>
              <p>
                {[
                  e.username,
                  e.source_ip,
                  e.process_id && "PID " + e.process_id,
                  e.parent_process_id && "Parent PID " + e.parent_process_id,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="file">
                <FileText />
                {e.source_file} · line {e.line_number}
              </div>
              <pre>{e.raw_log}</pre>
            </article>
          ))}
        </>
      )}{" "}
    </>
  );
}

function Report({ alerts }) {
  const latest = alerts.reduce((t,a)=>Math.max(t,a.detected_at_ms),0);
  return <form action="/api/reports/daily" target="_blank" rel="noopener">
    <h2>Daily report</h2>
    <p>Choose the alert detection date. The report shows current decisions and excludes raw logs and comments.</p>
    <label>Detection date (UTC)
      <input type="date" name="date" required defaultValue={date(latest || Date.now()).slice(0,10)} />
    </label>
    <button className="primary">Preview report</button>
    <button name="download" value="1" formTarget="_self">Download HTML</button>
  </form>;
}

function Import({ done }) {
  const [file, setFile] = useState(null),
    [platform, setPlatform] = useState("linux"),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function send(form) {
    setBusy(true);
    setError("");
    try {
      const result = await api(form ? "uploads" : "samples/load", {
        method: "POST",
        body: form,
      });
      done(
        number(result.inserted) +
          " events added · " +
          number(result.skipped) +
          " duplicates skipped",
      );
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }
  return (
    <>
      <div className="eyebrow">LOCAL INGESTION</div>
      <h2>Import logs</h2>
      <p>Use synthetic data only. Files are processed on this machine.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          send(new FormData(e.currentTarget));
        }}
      >
        <label className="drop">
          <Upload />
          <strong>{file?.name || "Choose a log file"}</strong>
          <small>UTF-8 · LOG, TXT or JSON · Up to 10 MiB</small>
          <input
            aria-label="Log file"
            type="file"
            name="file"
            required
            accept=".log,.txt,.json"
            onChange={(e) => {
              const f = e.target.files[0];
              setFile(f);
              setPlatform(/\.json$/i.test(f?.name) ? "windows" : "linux");
            }}
          />
        </label>
        <label>
          Log format
          <select
            name="platform"
            value={platform}
            onChange={(e) => setPlatform(e.target.value)}
          >
            <option value="linux">Linux auth / syslog</option>
            <option value="windows">Windows Security JSON</option>
          </select>
        </label>
        {platform === "linux" && (
          <details>
            <summary>Traditional syslog without a year?</summary>
            <div className="pair">
              <label>
                Year
                <input name="year" type="number" placeholder="2026" />
              </label>
              <label>
                UTC offset
                <input name="offset" placeholder="+05:30" />
              </label>
            </div>
          </details>
        )}
        <button className="primary" disabled={busy || !file}>
          {busy ? "Processing…" : "Upload logs"}
        </button>
      </form>
      <hr />
      <details className="sample-data"><summary>Sample data for demonstrations</summary>
      <button disabled={busy} onClick={() => send(null)}>
        <Database />
        Load sample data
      </button>
      <p>
        20,000 synthetic events with three planted incidents. Repeat imports
        skip duplicates.
      </p>
      </details>
      {error && <p role="alert">{error}</p>}
    </>
  );
}

function Queue({ logs, alerts, open, version }) {
  const [q, setQ] = useState(""),
    [filter, setFilter] = useState(""),
    [page, setPage] = useState(0),
    [data, setData] = useState(null),
    [error, setError] = useState("");
  const size = 15;
  useEffect(() => {
    if (!logs) return;
    const ctrl = new AbortController();
    setData(null);
    setError("");
    const timer = setTimeout(
      () =>
        api("logs?" + new URLSearchParams({ q, platform: filter, page }), {
          signal: ctrl.signal,
        })
          .then(setData)
          .catch((e) => {
            if (!ctrl.signal.aborted) setError(e.message);
          }),
      180,
    );
    return () => {
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [q, filter, page, version, logs]);
  const matches = alerts.filter(
    (a) =>
      (!filter || a.severity === filter) &&
      [a.title, a.rule_id, a.host, a.username, a.ip, a.platform]
        .join(" ")
        .toLowerCase()
        .includes(q.trim().toLowerCase()),
  );
  const total = logs ? data?.total : matches.length;
  const rows = logs
    ? data?.events
    : matches.slice(page * size, (page + 1) * size);
  const headers = logs
    ? ["Event", "Host", "User", "Source", "Occurred (UTC)"]
    : ["Alert", "Severity", "Host", "Evidence", "Last event (UTC)"];
  return (
    <section className="queue card">
      <div className="toolbar">
        <h2>
          {logs ? "Log explorer" : "Alert queue"}{" "}
          <em>{total == null ? "…" : number(total)}</em>
        </h2>
        <div className="controls">
          <label className="search">
            <Search />
            <input
              aria-label="Search"
              type="search"
              placeholder={logs ? "Search raw logs…" : "Search alerts…"}
              maxLength={120}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setPage(0);
              }}
            />
          </label>
          {!logs ? <SeverityFilters alerts={alerts} filter={filter} choose={level=>{setFilter(level);setPage(0)}}/> : <select
            aria-label={logs ? "Platform" : "Severity"}
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value);
              setPage(0);
            }}
          >
            <option value="">
              {logs ? "All platforms" : "All severities"}
            </option>
            {(logs
              ? ["linux", "windows"]
              : ["critical", "high", "medium", "low"]
            ).map((x) => (
              <option value={x} key={x}>
                {title(x)}
              </option>
            ))}
          </select>}
        </div>
      </div>
      <div className="gridrow heads">
        {headers.map((h) => (
          <span key={h}>{h}</span>
        ))}
      </div>
      {rows?.map((a) => {
        const state = ["queued","running","retry"].includes(a.investigation) ? a.investigation : a.caseStatus || a.investigation;
        const Icon = logs
          ? FileText
          : { PS001: Terminal, ADM001: UserPlus, BF001: Fingerprint }[
              a.rule_id
            ] || ShieldAlert;
        return (
          <button key={a.id} className="gridrow record" data-level={logs?undefined:a.severity} onClick={() => open(a)}>
            <span className="subject">
              <i className={a.rule_id}>
                <Icon />
              </i>
              <span>
                <strong>{logs ? title(a.event_type) : a.title}</strong>
                <small>
                  {logs ? "#" + a.id : a.rule_id} <b>·</b>{" "}
                  {title(a.platform || "unknown")}
                  {!logs && <span className="alert-context"> · {a.host} · {date(a.occurred)} UTC</span>}
                  {!logs && state && <span className="ai-state" data-state={state}>
                    {{in_review:"In review",queued:"Queued",retry:"Retry scheduled",running:"Investigating",ready:"Ready for review",untriaged:"Untriaged",reviewed:"Reviewed",closed:"Closed"}[state]}
                  </span>}
                </small>
              </span>
            </span>
            <span>
              {logs ? (
                a.host
              ) : (
                <span className={"severity " + a.severity}>
                  {title(a.severity)}
                </span>
              )}
            </span>
            <span>{logs ? a.username || "—" : a.host}</span>
            <span className="evidence">
              {logs ? (
                a.source_file
              ) : (
                <>
                  <Layers />
                  {a.evidence} {a.evidence === 1 ? "event" : "events"}
                </>
              )}
            </span>
            <span className="time">
              {date(logs ? a.occurred_at_ms : a.occurred)}
            </span>
            {!logs && <RowInfo alert={a} api={api} version={version}/>}
            <ChevronRight />
          </button>
        );
      })}
      {!logs && !alerts.length ? <AllClear/> : !rows?.length && (
        <p className="empty">
          {error ||
            (rows
              ? "No matching records. Try another filter or import logs."
              : "Loading records…")}
        </p>
      )}
      {total > size && (
        <div className="pager">
          <button disabled={!page} onClick={() => setPage(page - 1)}>
            <ChevronLeft />
            Previous
          </button>
          Page {page + 1} of {number(Math.ceil(total / size))}
          <button
            disabled={(page + 1) * size >= total}
            onClick={() => setPage(page + 1)}
          >
            Next
            <ChevronRight />
          </button>
        </div>
      )}
    </section>
  );
}

function App({ user, logout, signingOut }) {
  const [page, setPage] = useState(location.hash),
    [data, setData] = useState(null),
    [modal, setModal] = useState(null),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const logs = page === "#events", health = page === "#health";
  async function refresh() {
    setBusy(true);
    try {
      const [overview, alerts] = await Promise.all([
        api("overview"),
        api("alerts"),
      ]);
      setData({ ...overview, alerts, time: Date.now() });
      setError("");
    } catch (e) {
      setError("Could not reach the local API. Refresh to reconnect.");
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    refresh();
    const sync = () => setPage(location.hash);
    window.addEventListener("hashchange", sync);
    return () => window.removeEventListener("hashchange", sync);
  }, []);
  const pending=data?.alerts.some(a=>["queued","running","retry"].includes(a.investigation));
  useEffect(()=>{
    if(!pending) return;
    let active=true,timer;
    async function poll(){
      try {
        const alerts=await api("alerts");
        if(active) setData(prev=>({...prev,alerts}));
      } catch { /* Keep the last known queue until the API reconnects. */ }
      finally { if(active) timer=setTimeout(poll,2500); }
    }
    timer=setTimeout(poll,2000);
    return ()=>{active=false;clearTimeout(timer)};
  },[pending,data?.time]);
  const recent = useRecent(api, !logs && !health && data?.stats.events ? data.time : null);
  const stats = data?.stats;
  const cards = [
    [Database, "Events ingested", stats?.events],
    [ShieldAlert, "Total alerts", stats?.alerts],
    [KeyRound, "Failed logins", stats?.failures],
    [Monitor, "Unique hosts", stats?.hosts],
  ];
  return (
    <>
      <div className={"console-shell " + (logs ? "events-page" : health ? "health-page" : "overview")}>
      <header>
        <div className="shell bar">
          <a className="brand" href="#overview">
            <BrandMark />
            Sentra
          </a>
          <nav>
            <a className={!logs && !health ? "active" : ""} href="#overview">
              <LayoutDashboard />
              Overview
            </a>
            <a className={logs ? "active" : ""} href="#events">
              <ScrollText />
              Events
            </a>
            <a className={health ? "active" : ""} href="#health"><Activity/>Health</a>
          </nav>
          <span className="local">
            <LockKeyhole />
            {user.username} · Local only
          </span>
          <span className={"health " + (error ? "offline" : "")}>
            <b />
            {error ? "Offline" : data ? "Connected" : "Connecting"}
          </span>
          <button className="sign-out" onClick={logout} disabled={signingOut}>Sign out</button>
        </div>
      </header>
      <main key={page} className="shell">
        {!logs && !health && data && !error && <Posture api={api} alerts={data.alerts}/>}
        {health ? <SystemHealth api={api} date={date}/> : <>
        <div className="heading">
          <div>
            <h1>{logs ? "Event logs" : "Security overview"}</h1>
            <p>
              {data
                ? "Synthetic data · " + date(data.time).slice(11) + " UTC"
                : "Connecting to local database"}
            </p>
          </div>
          <div className="actions">
            {!logs && <button onClick={()=>setModal("report")}>Daily report</button>}
            <button
              aria-label="Refresh"
              title="Refresh"
              disabled={busy}
              onClick={refresh}
            >
              <RefreshCw className={busy ? "spin" : ""} />
            </button>
            <button className="primary" onClick={() => setModal("import")}>
              <Upload />
              Import logs
            </button>
          </div>
        </div>
        {(error || notice) && (
          <div role="status" className={"notice " + (error ? "bad" : "")}>
            {error || notice}
            {!error && (
              <button
                className="icon"
                aria-label="Dismiss"
                onClick={() => setNotice("")}
              >
                <X />
              </button>
            )}
          </div>
        )}
        {!logs && (
          <>
            <div className="metrics">
              {cards.map(([Icon, label, value], i) => (
                <div className={"card metric m" + i} key={label}>
                  <i>
                    <Icon />
                  </i>
                  <div>
                    <span>{label}</span>
                    <Metric recent={recent} value={value} index={i} data={data}/>
                  </div>
                </div>
              ))}
            </div>
            {data ? <Charts data={data} /> : !error && <div className="shimmer loading-panel" aria-label="Loading overview"/>}
          </>
        )}
        {data && (
          <Queue
            key={String(logs)}
            logs={logs}
            alerts={data.alerts}
            open={setModal}
            version={data.time}
          />
        )}
        </>}
        <footer>
          Sentra · SOC triage console <span>All timestamps in UTC</span>
        </footer>
      </main>
      </div>
      {modal && (
        <Modal
          label={modal === "report" ? "Daily report" : modal === "import" ? "Import logs" : "Source evidence"}
          wide={typeof modal === "object"}
          close={() => setModal(null)}
        >
          {modal === "report" ? <Report alerts={data?.alerts ?? []}/> : modal === "import" ? (
            <Import
              done={(msg) => {
                setModal(null);
                setNotice(msg);
                refresh();
              }}
            />
          ) : (
            <Evidence item={modal.raw_log?modal:data?.alerts.find(a=>a.id===modal.id)??modal} onSaved={refresh} />
          )}
        </Modal>
      )}
    </>
  );
}
createRoot(document.getElementById("root")).render(<Session api={api}>{(user, logout, signingOut) => <App {...{user, logout, signingOut}} />}</Session>);

import React, { useEffect, useState } from "react";
import { Cpu, Database, Layers, RefreshCw, Server } from "lucide-react";
import "./system-health.css";

function Panel({ icon: Icon, name, status, warn, rows }) {
  return (
    <section>
      <div className="panel-label">
        <Icon />
        <h2>{name}</h2>
      </div>
      <strong data-warn={warn}>{status}</strong>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function SystemHealth({ api, date }) {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(true);
  const [refresh, recheck] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer;
    async function check() {
      setBusy(true);
      try {
        const result = await api("health/system", {
          signal: controller.signal,
        });
        setData(result);
        setFailed(false);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      } finally {
        if (!controller.signal.aborted) {
          setBusy(false);
          timer = setTimeout(check, 30000);
        }
      }
    }
    check();
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [api, refresh]);
  const { ollama, ingestion, queue } = data ?? {};
  const last = ingestion?.last;
  const count = (n) => (n == null ? "Unknown" : n.toLocaleString("en-US"));
  const model =
    ollama?.installed == null
      ? "Unknown"
      : ollama.installed
        ? "Installed"
        : "Not installed";
  return (
    <div className="system-health">
      <div className="heading">
        <div>
          <h1>System health</h1>
          <p>
            {data
              ? "Last checked " + date(data.checkedAt) + " UTC"
              : "Checking local services..."}{" "}
            · Updates every 30 seconds
          </p>
        </div>
        <button disabled={busy} onClick={() => recheck((n) => n + 1)}>
          <RefreshCw />
          Check now
        </button>
      </div>
      {failed && (
        <p role="alert">
          Health check failed. {data ? "Showing the previous result." : ""}{" "}
          Check the console server.
        </p>
      )}
      {!data && busy && <div className="shimmer loading-panel" role="status" aria-label="Checking services"/>}
      {data && (
        <div className="health-panels">
          <Panel
            icon={Cpu}
            name="Local AI"
            status={
              ollama.reachable ? "Ollama reachable" : "Ollama unavailable"
            }
            warn={!ollama.reachable || !ollama.installed}
            rows={[
              ["Configured model", ollama.model],
              ["Installation", model],
              [
                "Memory",
                ollama.loaded == null
                  ? "Unknown"
                  : ollama.loaded
                    ? "Loaded"
                    : "Not loaded",
              ],
            ]}
          />
          <Panel
            icon={Database}
            name="Database"
            status={ingestion ? "Ready" : "Unavailable"}
            warn={!ingestion}
            rows={[
              ["Storage", "SQLite"],
              ["Events stored", count(ingestion?.events)],
            ]}
          />
          <Panel
            icon={Layers}
            name="Ingestion"
            status={
              !ingestion
                ? "Unknown"
                : last
                  ? "Import completed"
                  : "No recorded import"
            }
            warn={!ingestion}
            rows={[
              [
                "Last successful import (UTC)",
                last ? date(last.at) : "Not recorded",
              ],
              ["Events added", count(last?.inserted)],
              ["Duplicates skipped", count(last?.skipped)],
            ]}
          />
          <Panel
            icon={Server}
            name="Investigation queue"
            status={
              !queue
                ? "Unknown"
                : queue.running
                  ? "Processing"
                  : queue.waiting || queue.retries
                    ? "Pending"
                    : "Idle"
            }
            warn={!queue}
            rows={[
              ["Waiting", count(queue?.waiting)],
              ["Running", count(queue?.running)],
              ["Retry pending", count(queue?.retries)],
            ]}
          />
        </div>
      )}
    </div>
  );
}

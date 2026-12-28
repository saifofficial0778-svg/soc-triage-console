import React, { useState } from "react";
import {
  ShieldCheck,
  ShieldAlert,
  HelpCircle,
  LockKeyhole,
} from "lucide-react";
import "./reputation.css";

export function Reputation({ item, rows, error, api, date, title }) {
  const [choice, setChoice] = useState("");
  const [result, setResult] = useState(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  if (!rows) return <p>{error || "Loading evidence…"}</p>;
  const addresses = [...new Set(rows.map((e) => e.source_ip).filter(Boolean))];
  if (!addresses.length)
    return (
      <div className="rep-empty">
        <HelpCircle />
        <strong>No source IP in this alert</strong>
        <p>Only IPs recorded in direct evidence can be checked.</p>
      </div>
    );
  const ip = choice || addresses[0];
  async function check() {
    setPending(true);
    setMessage("");
    setResult(null);
    try {
      setResult(
        await api(
          "alerts/" + item.id + "/reputation?" + new URLSearchParams({ ip }),
        ),
      );
    } catch (e) {
      setMessage(e.message);
    } finally {
      setPending(false);
    }
  }
  const Icon =
    result?.reputation === "suspicious"
      ? ShieldAlert
      : result?.reputation === "trusted"
        ? ShieldCheck
        : HelpCircle;
  return (
    <section className="rep">
      <p>
        <LockKeyhole size={15} /> Local list only · No external requests
      </p>
      <div className="rep-controls">
        <label>
          Source IP from evidence
          <select
            disabled={pending}
            value={ip}
            onChange={(e) => {
              setChoice(e.target.value);
              setResult(null);
              setMessage("");
            }}
          >
            {addresses.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <button className="primary" onClick={check} disabled={pending}>
          {pending ? "Checking…" : "Check reputation"}
        </button>
      </div>
      {message && <p role="alert">{message}</p>}
      {result && (
        <div role="status" className={"rep-result " + result.reputation}>
          <div>
            <Icon />
            <strong>{title(result.reputation)}</strong>
          </div>
          <p>{result.reason}</p>
          <small>
            {result.evidence.file} · line {result.evidence.line} · Event #
            {result.evidence.eventId}
          </small>
          {result.listed && (
            <small>Local entry updated {date(result.updatedAt)} UTC</small>
          )}
        </div>
      )}
      <p>
        Reputation is one clue. Review the original activity before deciding.
      </p>
    </section>
  );
}

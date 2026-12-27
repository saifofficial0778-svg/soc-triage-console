import React, { useState } from "react";
function label(t) {
  return new Date(t).toISOString().slice(5, 13).replace("T", " ") + ":00";
}
export function Charts({ data }) {
  const [range, setRange] = useState(48),
    [hover, setHover] = useState(null);
  const end = data.activity.at(-1)?.hour;
  const points =
    end == null
      ? []
      : Array.from({ length: range }, (_, i) => {
          const hour = end - (range - 1 - i) * 3600000;
          return (
            data.activity.find((x) => x.hour === hour) || {
              hour,
              success: 0,
              failed: 0,
            }
          );
        });
  const max = Math.max(
    4,
    Math.ceil(
      Math.max(...points.map((p) => Math.max(p.success, p.failed))) / 4,
    ) * 4,
  );
  const x = (i) => (i * 720) / (range - 1),
    y = (n) => 160 - (156 * n) / max;
  function line(field) {
    return points.map((p, i) => x(i) + "," + y(p[field])).join(" ");
  }
  const selected = points[hover];
  const linux = data.platforms.find((p) => p.platform === "linux")?.n || 0;
  const total = data.stats.events;
  return (
    <div className="charts">
      <section className="trend card">
        <div className="spread">
          <h2>Login activity</h2>
          <select
            aria-label="Login activity period"
            value={range}
            onChange={(e) => {
              setRange(Number(e.target.value));
              setHover(null);
            }}
          >
            {[12, 24, 48, 72].map((n) => (
              <option key={n} value={n}>
                {n} hours
              </option>
            ))}
          </select>
        </div>
        <div className="legend">
          <span>Successful</span>
          <span>Failed</span>
        </div>
        {points.length ? (
          <>
            <div
              className="plot"
              onPointerLeave={() => setHover(null)}
              onPointerMove={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                setHover(
                  Math.max(
                    0,
                    Math.min(
                      range - 1,
                      Math.round(
                        ((e.clientX - r.left) / r.width) * (range - 1),
                      ),
                    ),
                  ),
                );
              }}
            >
              {[0, 1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="axis"
                  style={{ bottom: n * 24.375 + "%" }}
                >
                  <span>{(n * max) / 4}</span>
                </div>
              ))}
              <svg
                viewBox="0 0 720 160"
                preserveAspectRatio="none"
                role="img"
                aria-label="Hourly login counts ending at the latest recorded login"
              >
                <defs>
                  <linearGradient id="area" x1="0" x2="0" y1="0" y2="1">
                    <stop stopColor="#26dfc2" stopOpacity=".35" />
                    <stop offset="1" stopColor="#26dfc2" stopOpacity=".02" />
                  </linearGradient>
                </defs>
                <polygon
                  points={"0,160 " + line("success") + " 720,160"}
                  fill="url(#area)"
                />
                {["success", "failed"].map((f, i) => (
                  <polyline
                    key={f}
                    points={line(f)}
                    fill="none"
                    stroke={i ? "#ffb775" : "#42dfc4"}
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                ))}
              </svg>
              {selected && (
                <div
                  className="cursor"
                  style={{ left: (hover * 100) / (range - 1) + "%" }}
                >
                  <div style={hover > range / 2 ? { right: 5 } : { left: 5 }}>
                    {label(selected.hour)} UTC
                    <br />
                    {selected.success} successful
                    <br />
                    {selected.failed} failed
                  </div>
                </div>
              )}
            </div>
            <div className="ticks">
              {[0, 1, 2, 3].map((n) => (
                <span key={n}>
                  {label(points[Math.round((n * (range - 1)) / 3)].hour)}
                </span>
              ))}
            </div>
          </>
        ) : (
          <p className="empty">No login activity yet</p>
        )}
      </section>
      <section className="card sources">
        <h2>Event sources</h2>
        <div
          className="ring"
          style={{
            background: total
              ? "conic-gradient(#13b39f " +
                (linux / total) * 100 +
                "%, #6175e8 0)"
              : "#edf1f6",
          }}
        >
          <div>
            <strong>{total.toLocaleString("en-US")}</strong>Events
          </div>
        </div>
        {[
          ["Linux", linux],
          ["Windows", total - linux],
        ].map(([name, n]) => (
          <div className="split" key={name}>
            <span>{name}</span>
            <strong>{n.toLocaleString("en-US")}</strong>
            <small>{total ? +((n * 100) / total).toFixed(1) : 0}%</small>
          </div>
        ))}
      </section>
    </div>
  );
}

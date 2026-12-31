import React, { useState } from "react";
function label(t) {
  return new Date(t).toISOString().slice(5, 13).replace("T", " ") + ":00";
}
export function Charts({ data }) {
  const [range, setRange] = useState(72),
    [hover, setHover] = useState(null);
  const [hidden, toggle] = useState({});
  const [active, setActive] = useState(null);
  const series = ["success", "failed"].filter((f) => !hidden[f]);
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
  const peak = Math.max(1, ...points.flatMap((p) => series.map((f) => p[f])));
  const magnitude = 10 ** Math.floor(Math.log10(peak / 5));
  const step = Math.max(
    1,
    [1, 2, 5, 10].find((n) => 5 * n * magnitude >= peak) * magnitude,
  );
  const max = step * 5;
  const x = (i) => (i * 720) / (range - 1),
    y = (n) => 160 - (156 * n) / max;
  function line(field) {
    return points.map((p, i) => x(i) + "," + y(p[field])).join(" ");
  }
  const selected = points[hover];
  const linux = data.platforms.find((p) => p.platform === "linux")?.n || 0;
  const total = data.stats.events;
  const sources = [
    ["Linux", linux],
    ["Windows", total - linux],
  ];
  const share = total ? (100 * linux) / total : 0;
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
          {["success", "failed"].map((f) => (
            <button
              key={f}
              data-series={f}
              aria-pressed={!hidden[f]}
              onClick={() => toggle((prev) => ({ ...prev, [f]: !prev[f] }))}
            >
              {f === "success" ? "Successful" : "Failed"}
            </button>
          ))}
        </div>
        {!series.length ? (
          <p className="empty">Select a series to display login activity.</p>
        ) : points.length ? (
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
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <div
                  key={n}
                  className="axis"
                  style={{ bottom: n * 19.5 + "%" }}
                >
                  <span>{n * step}</span>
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
                    <stop stopColor="#00ead2" stopOpacity=".34" />
                    <stop offset="1" stopColor="#26dfc2" stopOpacity=".02" />
                  </linearGradient>
                </defs>
                {!hidden.success && (
                  <polygon
                    points={"0,160 " + line("success") + " 720,160"}
                    fill="url(#area)"
                  />
                )}
                {series.map((f) => (
                  <polyline
                    key={f}
                    points={line(f)}
                    fill="none"
                    stroke={f === "failed" ? "#ff7064" : "#00ead2"}
                    data-series={f}
                    strokeWidth="2.8"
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
                  {series.map((f) => (
                    <b
                      key={f}
                      data-series={f}
                      style={{ top: y(selected[f]) / 1.6 + "%" }}
                    />
                  ))}
                  <div
                    style={{
                      transform:
                        hover > (range - 1) * 0.6
                          ? "translateX(calc(-100% - 14px))"
                          : "translateX(14px)",
                    }}
                  >
                    {label(selected.hour)} UTC
                    {series.map((f) => (
                      <span key={f} data-series={f}>
                        {f === "success" ? "Successful" : "Failed"}{" "}
                        <strong>{selected[f]}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <div className="ticks">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <span key={n}>
                  {label(points[Math.round((n * (range - 1)) / 5)].hour)} UTC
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
        <div className="ring">
          <svg viewBox="0 0 120 120" aria-label="Event source proportions">
            <circle
              cx="60"
              cy="60"
              r="48"
              stroke="#263847"
              fill="none"
              strokeWidth="14"
            />
            {sources.map(([name, n], i) => {
              const size = i ? 100 - share : share;
              const gap = Math.min(0.75, size / 3, (100 - size) / 3);
              return (
                n > 0 && (
                  <circle
                    key={name}
                    className="arc"
                    cx="60"
                    cy="60"
                    r="48"
                    fill="none"
                    pathLength="100"
                    strokeWidth="14"
                    transform="rotate(-90 60 60)"
                    stroke={i ? "#799dbe" : "#00ead2"}
                    strokeDasharray={size - gap + " " + (100 - size + gap)}
                    strokeDashoffset={-(i ? 0 : 100 - share) - gap / 2}
                    data-active={active === i}
                    onPointerEnter={() => setActive(i)}
                    onPointerLeave={() => setActive(null)}
                  />
                )
              );
            })}
          </svg>
          <div>
            <strong>
              {(sources[active]?.[1] ?? total).toLocaleString("en-US")}
            </strong>
            {sources[active]?.[0] ?? "Events"}
          </div>
        </div>
        {sources.map(([name, n], i) => (
          <div
            className="split"
            key={name}
            tabIndex={0}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            onPointerEnter={() => setActive(i)}
            onPointerLeave={() => setActive(null)}
          >
            <span>{name}</span>
            <strong>{n.toLocaleString("en-US")}</strong>
            <small>{total ? +((100 * n) / total).toFixed(1) : 0}%</small>
          </div>
        ))}
      </section>
    </div>
  );
}

function escapeText(value) {
  return String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
}
function label(value) {
  return value ? escapeText(value.replaceAll('_',' ').replace(/^./, c=>c.toUpperCase())) : '&mdash;';
}

export function dailyReport(db, req, res) {
  const day = req.query.date;
  const start = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day)
    ? Date.parse(day+'T00:00:00Z') : NaN;
  if (!Number.isFinite(start) || new Date(start).toISOString().slice(0,10)!==day)
    return res.status(400).json({error:'Choose a valid UTC date (YYYY-MM-DD).'});

  const rows = db.prepare(`SELECT a.id,a.detected_at_ms,a.title,a.severity,
    c.id AS case_id,c.status,c.ai_verdict,c.human_verdict
    FROM alerts a LEFT JOIN cases c ON c.alert_id=a.id
    WHERE a.detected_at_ms>=? AND a.detected_at_ms<?
    ORDER BY a.detected_at_ms,a.id`).all(start,start+86400000);
  const closed = rows.filter(r=>r.status==='closed').length;
  const reviewed = rows.filter(r=>r.status==='reviewed').length;
  const counts = {Alerts:rows.length,Pending:rows.length-reviewed-closed,Reviewed:reviewed,Closed:closed};
  if (req.query.download==='1') res.attachment('sentra-'+day+'.html');
  res.set('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
  res.type('html').send(`<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Sentra | Daily security report | ${day}</title>
<style>
body{margin:4% auto;padding:0 4%;max-width:1040px;font:15px/1.55 system-ui;color:#162438}
header{border-top:5px solid #007b70;padding-top:18px}strong{color:#00685f;letter-spacing:.1em}
h1{line-height:1.2;margin:12px 0}p{color:#47596c}
dl{display:grid;grid-template-columns:repeat(4,1fr);border-block:1px solid #ccd9df;padding:18px 0}
dd{margin:0;font-size:26px;font-weight:650}section{overflow:auto}table{width:100%;border-collapse:collapse;text-align:left;font-size:14px}
td,th{padding:12px 8px;border-bottom:1px solid #dce6ea;vertical-align:top;overflow-wrap:anywhere}
th{color:#00685f}tr{break-inside:avoid}@media(max-width:550px){dl{grid-template-columns:1fr 1fr}table{min-width:650px}}
@media print{body{padding:0;margin:0}section{overflow:visible}table{font-size:10px;min-width:0}}
</style>
<header><strong>SENTRA / SECURITY OPERATIONS</strong><h1>Daily security report</h1>
<b>${day} UTC</b><p>Alerts detected on this date. Status and verdicts as of ${new Date().toUTCString()}.</p></header>
<dl>${Object.entries(counts).map(([name,count])=>`<div><dt>${name}</dt><dd>${count}</dd></div>`).join('')}</dl>
<p>Pending includes alerts awaiting a case or an analyst decision. AI suggestions are provisional.</p>
${rows.length ? `<section><table><thead><tr><th>Time (UTC)</th><th>Alert</th><th>Severity</th><th>Case</th><th>Status</th><th>AI suggestion</th><th>Analyst verdict</th></tr></thead>
<tbody>${rows.map(r=>`<tr><td>${new Date(r.detected_at_ms).toISOString().slice(11,19)}</td>
<td>#${r.id} &middot; ${escapeText(r.title)}</td><td>${label(r.severity)}</td>
<td>${r.case_id?'#'+r.case_id:'&mdash;'}</td><td>${label(r.status||'awaiting_case')}</td>
<td>${label(r.ai_verdict)}</td><td>${label(r.human_verdict)}</td></tr>`).join('')}</tbody></table></section>`
: '<p>No alerts detected on this date.</p>'}</html>`);
}

# Sentra local SOC console

Run from D:\DESKTOP\soc-triage-console in PowerShell. Use Node 24 and synthetic data only.
For a fresh checkout, install the locked dependencies once.

~~~powershell
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
~~~

Start the combined Express API and Vite production build.

~~~powershell
npm.cmd --prefix frontend start
~~~

Open http://127.0.0.1:4173 and choose Import logs, then Load sample data.
Use Refresh to pick up changes from another session. Counts cover the whole
database. Login activity ends at the latest login hour in the dataset.
Open an alert to inspect its evidence. Events searches the raw text,
event type and file name. The console has no analyst login yet.

To run the browser smoke test with Chrome installed, keep the sample
console running and use a second terminal from the repository root.

~~~powershell
node frontend/tests/smoke.mjs
~~~

For hot reload, keep the combined server running and start
`npm.cmd --prefix frontend run dev` in another shell. The Vite proxy
forwards API requests to the combined server.

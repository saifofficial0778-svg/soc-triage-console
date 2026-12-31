# Sentra frontend

For Docker, initial account setup and sample data, follow the [project guide](../README.md). Run the commands below from the repository root with Node.js 24 and both sets of dependencies installed.

## Combined console

```powershell
npm.cmd --prefix frontend start
```

Open [the local console](http://127.0.0.1:4173). Create the first analyst or sign in. The server serves the built React application, API and investigation queue. Restart this command after changing the built application.

## Frontend development

Keep the combined console running and start Vite in a second terminal.

```powershell
npm.cmd --prefix frontend run dev
```

Open [Vite](http://127.0.0.1:5173). It proxies API calls to the combined console. Port numbers come from [config.json](../config.json).

## Browser checks

Install Google Chrome, then build the UI and run these isolated checks. They start temporary servers with synthetic data and do not require a running analyst console.

```powershell
npm.cmd --prefix frontend run build
node frontend/tests/setup.mjs
node frontend/tests/smoke.mjs
node frontend/tests/case-view.mjs
```

The checks cover first-account setup, login, alert evidence, search, upload validation, case actions and responsive layout. Other scripts may require Ollama or a prepared console with saved investigations.

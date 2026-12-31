# Sentra SOC triage console

Sentra helps an analyst investigate Windows and Linux alerts on one machine. It stores the original log lines in SQLite, applies detection rules, then asks a local Ollama model to review the evidence. The analyst makes the final decision. Sentra does not block IP addresses, run commands from logs or terminate processes.

[Install](#install-with-docker) · [First investigation](#first-investigation) · [Configuration](#configuration) · [Troubleshooting](#troubleshooting) · [Uninstall](#stop-and-uninstall) · [Changelog](CHANGELOG.md)

**Quick tour without installation** — [Open the synthetic reviewer demo](https://sentra-reviewer-demo.onrender.com/). You can inspect evidence without a key. Running an investigation requires your own tool-capable model ID and restricted OpenRouter or NVIDIA NIM key. The demo server forwards the key and synthetic context to the selected provider. Charges may apply. The free host may take time to wake up. [Demo scope and key handling](docs/reviewer-demo.md)

**Full local console** — Use Docker below for login, imports, case editing, investigation history and daily reports. The local console uses Ollama and requires no hosted provider key. Use synthetic data for the walkthrough.

## Install with Docker

1. Install Docker Desktop in Linux containers mode or Docker Engine with the Compose plugin. Start Docker.
2. Extract the complete project archive or clone the repository. Open a terminal in the folder containing `docker-compose.yml`. For a fresh install, leave `.env` absent. No host Node.js, Ollama or data folder is required.
3. Run one command and leave the terminal open.

```sh
docker compose up
```

The first run needs internet access for images, packages and **about 4.7 GB** of Qwen 2.5 7B weights, plus disk space for images, build cache and data. Download time depends on the connection. Ollama starts first. The `model-init` container checks the model volume, pulls missing weights and exits with code 0 on success. Then the console starts.

Open **[http://127.0.0.1:4175](http://127.0.0.1:4175)**. Only the console is published on the host loopback interface. In a second terminal, `docker compose ps -a` should show Ollama and the console healthy after startup, with `model-init` exited successfully.

[Docker installation check](docs/install-check.md) covers cached startup times, data persistence and model timeouts.

## First investigation

1. **Create first analyst** on a trusted machine. There is no default password. Use 1–48 letters, digits, underscores, dots or hyphens for the username and a 15–256 character passphrase. Setup closes after the first account.
2. Open **Health**. Check the database and model installation. A model can be installed but unloaded until the first investigation.
3. Select **Import logs → Sample data for demonstrations → Load sample data**. An empty database should now show **20,000 events and 3 alerts**. Loading the same files again skips duplicates. Existing events are retained.
4. Select **Possible brute force** in the alert queue. Review five failed SSH logins followed by a success. Check the host, IP, UTC timestamps and source lines. Follow **AI Investigation** for progress and the saved trace. The agent can search logs, check local IP reputation, trace a process and consult past cases. Tool availability depends on the evidence.
5. In **Case overview**, compare the cited events with the original detection. Assign or comment as needed. **Accept** agrees with the suggestion. **Override** requires a reason. If no suggestion is available, use **Record decision** with a reason. Confirm only when ready, as the decision is final. Close a reviewed case with a closing reason.
6. Open **Daily report** and select the UTC date when the alert was detected, which may differ from the original event date. Preview the report or download HTML.

**Reading the dashboard.** KPI totals cover the database. The Events and Unique hosts mini charts describe the latest 15 records at most. Login activity ends at the latest recorded login hour. Click a legend label to hide or show a series. Alert age uses detection time. Model confidence is a suggestion, not a measured accuracy score.

## Import formats and detection coverage

Choose one UTF-8 file up to 10 MiB under **Import logs**. Select the matching format before upload. For traditional Linux syslog without a year, provide the year and UTC offset. For Windows, export JSON with event ID, computer, timestamp with offset and event data. Use the [Linux](samples/incidents/linux-incidents.log) and [Windows](samples/incidents/windows-incidents.json) samples as format examples.

| Rule | Evidence that triggers it |
| --- | --- |
| BF001 | Five failed logins within five minutes for the same platform, host, username and IP. A success resets the sequence. |
| ADM001 | Windows 4732 adds a member to the local Administrators group, identified by SID. |
| PS001 | Windows 4688 records a PowerShell process with an encoded command argument. |
| WD001 | Defender 1116 records a high or critical detection. A matching 1117 updates remediation on the same alert using host and detection ID. |

A successful import can generate zero alerts. Use **Events** to inspect individual records. The three-incident fixture excludes WD001, which has separate synthetic unit tests.

## Configuration

Edit [config.json](config.json) before startup. After changes run `docker compose down` followed by `docker compose up`. Use `docker compose up --build` after source changes.

| Setting | Default | Effect |
| --- | --- | --- |
| `agent.model` | `qwen2.5:7b` | Use `qwen2.5:3b` for a smaller model. Bundled mode downloads missing weights. |
| `agent.deadlineMs` | 300000 | Per-investigation deadline in milliseconds (5 minutes by default), allowed range 1000–1800000. |
| `sessionHours` | 8 | Session lifetime in hours, allowed range 1–168. |
| `rateLimits.windowMs` | 60000 | In-memory rolling window. Counters reset when the server restarts. |
| `rateLimits.login / upload / sampleLoad` | 5 / 10 / 3 | Limits for sign-in, file uploads and sample loads. Upload and sample limits are separate per analyst. |
| `ports.console / api / dev / ollama` | 4173 / 3000 / 5173 / 11434 | Native ports. The combined console serves the UI and API together. |

For Docker, set `SOC_DOCKER_PORT=4176` in a local `.env` if 4175 is occupied. The container still listens on 4173. Default storage uses named volumes `soc-data` and `models`. To reuse an installed model or select a dedicated Windows folder, follow the [Docker overrides guide](docs/docker.md) **before starting**. Host mode skips the bundled Ollama download. Changing storage does not migrate data.

## Native development

Use Node.js 24, npm and local Ollama. Run these PowerShell commands from the repository root. If Ollama is already running, skip the first terminal.

```powershell
ollama serve
```

In a second terminal, check `ollama list`. Run `ollama pull qwen2.5:7b` only if the configured model is missing.

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
npm.cmd --prefix frontend start
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). This builds the frontend, applies migrations and starts the combined server and queue. The native database is `data/soc.sqlite`. Keep it separate from Docker storage. See [frontend development](frontend/README.md) for hot reload and browser tests.

## Verify the installation

With native dependencies installed, run these commands from the repository root. The detection evaluator uses an isolated synthetic database and needs no model.

```powershell
node backend/src/evaluate.js
npm.cmd --prefix frontend run build
Push-Location backend
try { node --test } finally { Pop-Location }
```

Expected detection results are **20,000 events, 3 matches, 0 extra alerts and 0 misses**. These numbers describe this fixture only. For a separate live model run, start native Ollama and run `node backend/src/evaluate-triage.js`. See the [baseline](docs/triage-accuracy.md) and [follow-up results](docs/day5-evidence.md). The labels evaluate detections, not analyst verdicts.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Console does not open | Run `docker compose ps -a` and `docker compose logs --tail=60 console model-init ollama` in bundled mode. Wait for model initialization. Check the host port with `docker compose port console 4173` once running. |
| Model download fails | Check connectivity and free disk space. Run `docker compose logs model-init`, then retry `docker compose up`. An init exit code of 0 is normal. |
| Host Ollama unavailable | Run `ollama list` on the host and verify the model name and port. Host mode uses `host.docker.internal`. Check the active services with `docker compose config --services`. |
| Investigation times out | Check **Health** and the saved trace. If the model needs more than 5 minutes, increase `agent.deadlineMs` in `config.json` or choose the smaller model. Restart Compose after editing. Review the evidence manually if needed. |
| Upload rejected | Confirm the format, file size and timestamp fields. Fix the first reported parse error before uploading again. For HTTP 429, wait the indicated retry interval. |
| UI and API disagree after an update | Rebuild Docker with `docker compose up --build`. For native mode stop the old process and rerun `npm.cmd --prefix frontend start`. Refresh the browser. |

## Stop and uninstall

- **Stop** a foreground run with Ctrl+C. To remove the Compose containers and network while preserving data, run `docker compose down` in the same project folder with the same overrides. Start again with `docker compose up`.
- **Uninstall and preserve records** by running `docker compose down`, then archiving the project configuration and storage details. Back up the stopped database directory before removing any local project files. Keep evidence, account data, traces and reports under your retention policy.
- **Permanent removal only** — `docker compose down --volumes` removes the stack's managed volumes, including accounts, cases, evidence and bundled model weights in the default setup. Use it only after verifying backups and authorizing deletion. Bind-mounted directories and host Ollama models remain separate.
- **Native mode** — Stop the console with Ctrl+C. Preserve `data/` before removing the checkout. Stop host Ollama separately if you started it for this session.

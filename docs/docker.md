# Sentra on Docker Desktop for Windows

Use Linux containers and the existing Windows Ollama installation. The image builds the React UI and runs Express as the unprivileged Node user. Docker Desktop routes host.docker.internal to the same laptop. The installer never pulls an Ollama image or model. The first application build needs access to the Node base image and npm registry. No host Node installation is required for a fresh database.

## Start

From PowerShell in the repository root run:

~~~powershell
.\scripts\install.ps1
~~~

Open http://127.0.0.1:4175 and sign in. A fresh database prompts for the first analyst. Use a passphrase of 15 to 256 characters. If setup was interrupted, run the same command again. The installer starts Docker Desktop and the local Ollama process if needed. It checks for the configured model and preloads it when idle. An absent model stops the installer without downloading it.

Use the Import logs button for synthetic samples, or run the installer with -LoadSamples. A duplicate batch is skipped. To stop only this stack run:

~~~powershell
.\scripts\stop.ps1
~~~

The database, native Ollama service and other projects remain in place. To restart an already built container with Docker Desktop and Ollama running, use docker compose up -d --no-build --wait.

## Persistence and configuration

- The Windows folder D:\Docker volume\soc-triage-console\data is mounted read-write at /app/data. Keep it on a local disk. Protect this directory with Windows account permissions. Never edit SQLite files directly or point two live backends at the same SQLite file.
- For a different dedicated folder set SOC_DATA_DIR to an absolute Windows path in the PowerShell environment. Set SOC_DOCKER_PORT to change the loopback-only published port. Keep overrides consistent when restarting.
- config.json is mounted read-only. Edit it on the host and rerun setup. The Docker listener uses port 4173 inside the container. The host Ollama port follows config.json. Do not expose Ollama to the LAN. If host.docker.internal fails, check Docker Desktop and the existing Windows service.
- Optional one-time migration from the native project requires Node 24 on the host. Before first launch only, finish queued work and run .\scripts\install.ps1 -ImportNative to take a consistent SQLite backup. The installer refuses to replace an existing database. The copied users and cases are independent after migration. Native and Docker sessions have separate cookies.
- Check docker compose ps and the Health page after sign-in. A healthy container means the HTTP server and authentication gate respond. The Health page separately checks SQLite and the configured Ollama model. Use docker compose logs --tail 30 console for startup errors.

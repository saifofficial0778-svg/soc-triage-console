# Sentra SOC triage console

## Run on a clean machine

Install Docker with the current Compose plugin (Linux containers). Start Docker Desktop or the Docker engine. From the repository root run:

~~~sh
docker compose up
~~~

No local Node.js, Ollama, .env, pre-created data directory or account is required.
The first start needs internet for container images, npm dependencies and the model.
The default Qwen 2.5 7B model is approximately **4.7 GB** (4.36 GiB), in addition to the Docker images and build cache.
The console starts after Ollama is healthy and model-init finishes. A successful init exits with code 0.
Open **http://127.0.0.1:4175** and create the first analyst in the browser (15-256 character passphrase). There is no default password. Complete setup on a trusted machine before allowing other local users access.

Choose Import logs, then Load sample data for the synthetic demo. Use Health to verify Ollama connectivity and model installation. The model enters memory on first inference. No Ollama port is published. Only the console port is published on loopback.

## Storage and restart

Docker manages two named volumes: soc-data for SQLite and models for Ollama. The init service checks the configured model on every start and skips the download when present. Restart with docker compose up. Stop with Ctrl+C or docker compose down. Do not use down -v unless you intend to erase both volumes, including cases, accounts and evidence. Keep evidence under your retention and archival policy.

For model or timeout changes edit config.json, then run docker compose down and docker compose up. Changing the model pulls its weights if missing. Use docker compose logs model-init for download errors. After fixing connectivity retry docker compose up. Use docker compose up --build after source changes.

## Optional local overrides

[Windows host Ollama and D drive storage](docs/docker.md). Leave .env absent for reviewer defaults.

## Evaluation

See the [synthetic detection and triage baseline](docs/triage-accuracy.md) for measured results, interpretation and reproduction commands.

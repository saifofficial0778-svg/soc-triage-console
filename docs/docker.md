# Optional Docker Desktop overrides

The default docker-compose.yml starts the entire stack. No override is required. To reuse a Windows Ollama service instead, create an untracked .env at the repository root with these lines:

~~~dotenv
COMPOSE_PATH_SEPARATOR=,
COMPOSE_FILE=docker-compose.yml,compose.host.yml
SOC_DATA_DIR=D:/Docker volume/soc-triage-console/data
~~~

The first two lines select the host-only override. The third line independently selects a dedicated SQLite bind directory. Omit the third line to keep a named database volume. Use only the third line for a Windows bind directory with bundled Ollama. Optionally set SOC_DOCKER_PORT to change host port 4175.

Stop the old stack with docker compose down **before** changing modes. Run docker compose config --services to check the selection. The default lists ollama, model-init and console. Host mode lists only console. In host mode start your existing Ollama and ensure the model in config.json is already installed. Run docker compose up. The container connects to host.docker.internal on the configured Ollama port. It never pulls a model in host mode. Keep Ollama local.

The console runs as an unprivileged user. Use a writable folder dedicated to this stack. Do not share a live SQLite file with another process on the host. Switching storage does not migrate existing data. For a one-time copy to a new bind directory, stop native investigations, then run .\scripts\install.ps1 -ImportNative with Node 24 installed on the host. It refuses to overwrite a database. Native and Docker copies are independent.

Optional PowerShell wrappers: .\scripts\install.ps1 builds and starts the selected stack. .\scripts\stop.ps1 stops it without removing data. Host Ollama is not stopped. Never commit .env or a database.

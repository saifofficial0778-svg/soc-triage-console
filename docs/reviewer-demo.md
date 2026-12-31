# Isolated reviewer demo

From the repository root run docker build -f Dockerfile.demo -t sentra-demo:local . then docker run --rm -p 127.0.0.1:4180:4180 sentra-demo:local. Open http://127.0.0.1:4180. Never mount console data into the demo.

The only data source is a fresh, temporary SQLite fixture built from synthetic events. The server exposes the three fixture alerts and a bounded agent review. There is no login, case editing, import endpoint, arbitrary prompt or user-defined provider URL. The normal console does not call these providers.

Choose OpenRouter or NVIDIA NIM, enter a tool-capable chat model ID and a restricted reviewer key. The server receives the key for that run and forwards it to the selected provider for multiple calls. It does not persist request bodies, keys or traces. Provider billing and retention depend on the reviewer account. Do not use a personal production key. Never put keys in Git, environment files for the demo, or hosting settings.

[Open the hosted reviewer demo](https://sentra-reviewer-demo.onrender.com/). The free service may take time to wake up. For a separate deployment, use Dockerfile.demo, a dynamically assigned PORT and /demo/alerts as the readiness check. Disable request body logging and tracing at the hosting layer.

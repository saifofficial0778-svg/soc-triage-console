# Docker installation check

Tested revision `7e80d73` in a fresh checkout on Windows with Docker Desktop, Linux containers and Compose v5.6.1. The test used a separate Compose project, an empty database volume, no .env file and only the bundled synthetic samples.

## What the timing covers

The 15-minute target was met for opening evidence with cached dependencies. Docker was already running. Base images were cached and the isolated model volume was preloaded with existing Qwen 2.5 7B weights. The initializer recognized the model. The missing-model download path and total time on a machine with empty caches remain unverified.

The first build reached sample import in about 27 seconds. After sign-in the browser check looked for alerts on Health. The corrected check selected Overview explicitly and ran again with a fresh database and the built image.

| Elapsed from docker compose up on the repeat run | Observation |
| --- | --- |
| 14 s | First-user setup appeared |
| 17 s | Sample alerts appeared |
| 19 s | Health and sign-in checked |
| 20 s | BF001 evidence opened |

## Data and investigation checks

- Sample import produced 20,000 events and 3 alerts. Reloading inserted 0 events and skipped 20,000 duplicates.
- After docker compose down and docker compose up, both services were healthy. The database retained 1 analyst, 20,000 events, 3 alerts and 1 case. First-user setup stayed disabled.
- Ollama loaded the model and responded to chat requests. An investigation timed out after 120,043 ms at the default 120,000 ms deadline. Evidence was available independently of the AI verdict.
- With agent.deadlineMs set to 300000 in the disposable checkout, a retry completed in 153,503 ms with a true_positive verdict. The project subsequently adopted this five-minute deadline as the default.

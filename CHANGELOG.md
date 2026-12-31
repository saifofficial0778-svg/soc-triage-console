# Changelog

## v1.0.1

- Raise the reviewer demo response budget to 2,048 tokens. Request structured verdicts and retry with a schema in the prompt when a provider rejects the format.
- Flag incomplete tool arguments for correction and report provider HTTP errors without returning private response bodies.
- Supply editable model defaults for OpenRouter and NVIDIA NIM. The local console and its investigation loop are unchanged.

## v1.0.0

First local console release. The default investigation deadline is five minutes.

### Local console

- Import Linux authentication logs and Windows JSON into SQLite. Preserve source lines and skip repeated imports.
- Detect login bursts, Administrators group changes, encoded PowerShell and Windows Defender threats. Match remediation to an existing Defender detection by host and detection ID.
- Investigate alerts through a local Ollama model and scoped read-only tools. Save tool results, model traces, evidence citations and fallback cases for manual review.
- Support analyst sign-in, assignment, comments, final decisions, case closure, audit history and daily HTML reports.
- Show model, database, ingestion and queue health. Apply configurable rolling request limits to login and ingestion.
- Add a dark console with interactive charts, severity filters, confidence indicators, source-line copying and reduced-motion support.

### Packaging and review

- Start the local console, Ollama and model initialization with Docker Compose. Persist data and models in named volumes and support an optional host Ollama override.
- Provide an isolated, synthetic-only reviewer demo with per-run provider credentials.
- Document the [installation and analyst workflow](README.md), optional Windows setup, diagnostic commands and data-preserving removal.

### Evaluation and limitations

- The baseline covers three planted incidents in 20,000 synthetic events. Defender coverage is tested separately. See [detection and triage results](docs/triage-accuracy.md).
- Include verified Administrators membership and encoded-command indicators in model assessments. The [follow-up evaluation](docs/day5-evidence.md) records the blocked attempt and targeted retest.
- AI suggestions can remain uncertain or unavailable. Review the underlying evidence before making a decision.

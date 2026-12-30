# Synthetic detection and triage baseline

One local run of Qwen 2.5 7B on synthetic-office-v1, with a 120 second deadline per alert.
The evaluator loads 20,000 synthetic events into a separate SQLite database, investigates each alert once without retries, then reads the evaluation key. It does not open the console database or pass labels to the model.

| Scenario | Expected rule and incident lines | Detection | AI suggestion | Confidence | Direct citation | Seconds |
|---|---|---|---|---:|---|---:|
| SSH failures followed by success | BF001, linux-incidents.log 1-6 | Matched | True positive | 90% | Yes | 71.506 |
| Administrators group addition | ADM001, windows-incidents.json 2 | Matched | Uncertain | 70% | Yes | 63.909 |
| Encoded PowerShell | PS001, windows-incidents.json 3 | Matched | Uncertain | 70% | Yes | 52.413 |

## What the numbers mean

Three exact matches, zero extra alerts and zero missed detections give rule precision, recall and F1 of 100% on this fixture only. Each match requires the rule and complete set of source file and line pairs. A duplicate counts as an extra. Wrong evidence can cause both a miss and an extra.

The AI supported one detection and deferred two for review. No run timed out. All three suggestions cited at least one validated event directly linked to the corresponding alert. That check does not establish that every claim in a summary is supported. Confidence is reported by the model.

- The SSH sequence supports the detection pattern. It does not establish account compromise.
- The group change is recorded, but the evidence does not establish whether it was authorized.
- The PowerShell summary mentioned process creation but omitted the encoded-command indicator. The fixture payload is an inert Get-Date example. The verdict input in agent/verdict.js contains limited event and process fields, so review what the model can see before changing its instructions.

The ground truth labels expected detections only. There are no independent analyst verdict labels. AI verdict accuracy and false-positive rates for malicious intent cannot be estimated from these three examples. Uncertain is a completed assessment, distinct from an untriaged model failure or a missed detection.

## Reproduce from the repository root

Use Node 24 with backend dependencies installed. For the second command run local Ollama with the configured model available. The CLI uses the native loopback service. The first command needs no model.

~~~powershell
node backend/src/evaluate.js
node backend/src/evaluate-triage.js
~~~

The second command prints the observed suggestions and durations. These can vary across runs. A detection mismatch, missing assessment or absent direct citation sets a nonzero exit code. An uncertain assessment with a direct citation is a valid result.

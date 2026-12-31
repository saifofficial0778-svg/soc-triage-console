# Day 5 evidence review

Local Qwen 2.5 7B, 120 seconds per alert, isolated synthetic-office-v1 database.
Compare with the [original baseline](triage-accuracy.md). The evaluation key labels detections only.

- BF001 retained true positive at 90% in 76.718 seconds.
- ADM001 remained uncertain at 50% in 61.010 seconds. The summary identified the Local Administrators group. Authorization is unknown.
- PS001 initially stopped with a blocked tool call after 66.010 seconds. After removing the additional process lookup instruction, a separate PS001 retest completed in 74.134 seconds. The summary identified an encoded PowerShell command and remained uncertain at 60%.

Each completed assessment cited direct evidence. These observations combine the first run and one targeted retest. They do not establish improved verdict accuracy or latency. No payload was decoded or executed.

Run node backend/src/evaluate-triage.js from the repository root with local Ollama available to repeat the three scenarios. Results can vary.

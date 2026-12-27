# Synthetic office logs

Run `node scripts/generate-linux.mjs` from the repository root. It regenerates
`samples/synthetic/linux-normal.log` in UTF-8 with one event per line, UTC
timestamps and LF endings. The generated log is ignored by Git.

| Source | Normal events | Incident events | Total |
| --- | ---: | ---: | ---: |
| Linux | 9,994 | 6 | 10,000 |
| Windows | 9,998 | 2 | 10,000 |

Step 3A generates only the Linux baseline. The six reserved Linux events are
five failed logins followed by a success. Windows fixtures cover an administrator
group addition and suspicious PowerShell activity.

The baseline uses seed 42, fictional hosts and documentation IPs. It includes
one password typo every 30 minutes to exercise false-positive checks.
Each record is 30 seconds apart. This simplified fixture tests parsing and
detection, not real office traffic volume. Use final merged file line numbers
for incident references because inserting events changes line positions.

Run `node scripts/generate-windows.mjs` to regenerate the ignored file
`samples/synthetic/windows-normal.json` using seed 43. This is a simplified
Security export fixture with two ordinary account creations and 1,666
sessions. Each session contains six records including sign-in, processes
and sign-out. Every tenth session starts with an isolated failed login.
The JSON array starts on line 1 and each subsequent event occupies one
line starting at line 2. Windows paths inside records are simulated text.

## Complete dataset

From the repository root run `node backend/src/load-samples.js` or use
`POST /api/samples/load`. Both generate the baselines in memory and read
the two tracked files under `incidents/`. Repeating a load skips unchanged
records. The complete dataset contains 10,000 events per platform.

`ground-truth.json` is an evaluation key. Its line numbers are one-based
within each incident file, including the opening JSON bracket on line 1.
The three labels describe expected detections, not confirmed compromises.
The PowerShell record contains an inert example of an encoded Get-Date
invocation. No commands in the logs are executed. The loader does not read
the key or insert alerts. Compare actual rule output to the key separately.

## Detection evaluation

Run `node backend/src/evaluate.js` from the repository root. The command
loads the fixtures in a fresh in-memory SQLite database and reads the
answer key after detection. It leaves the local console database unchanged.

| Scenario | Rule | Expected file and lines | Observed |
| --- | --- | --- | --- |
| Failed SSH logins followed by success | BF001 | linux-incidents.log 1–6 | Matched |
| Local Administrators membership | ADM001 | windows-incidents.json 2 | Matched |
| Encoded PowerShell indicator | PS001 | windows-incidents.json 3 | Matched |

The baseline run produced three matches, no extra alerts and no misses.
Precision, recall and F1 were each 100% on these three planted scenarios.
Each expected incident matches one alert with the same rule and exact
evidence references in any order. Extra alerts (including duplicates) count
as false positives. Unmatched expectations count as misses. A wrong evidence
set can therefore produce both an extra alert and a miss. The command exits
with code 1 on a mismatch.

These are rule detection scores on a small synthetic dataset. The harmless
PowerShell example tests a review indicator. This evaluation does not
measure malicious intent, AI verdict quality or performance on unseen logs.

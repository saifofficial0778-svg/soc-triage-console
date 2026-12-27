# Synthetic office logs

Run `node scripts/generate-linux.mjs` from the repository root. It regenerates
`samples/synthetic/linux-normal.log` in UTF-8 with one event per line, UTC
timestamps and LF endings. The generated log is ignored by Git.

| Planned source | Normal events | Reserved for incidents | Total |
| --- | ---: | ---: | ---: |
| Linux | 9,994 | 6 | 10,000 |
| Windows | 9,998 | 2 | 10,000 |

Step 3A generates only the Linux baseline. The six reserved Linux events are
five failed logins followed by a success. Windows will cover an administrator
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

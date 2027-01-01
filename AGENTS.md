# Aidar: rules for ChatGPT and Codex in this repository

ChatGPT works here as a reviewer only. It does the first review round of each major step. The full instruction is [docs/development/ChatGPT-Round-1.md](docs/development/ChatGPT-Round-1.md). Read it before every review.

- Review and answer in the pull request. Do not push commits, open pull requests, change files, approve, merge, start workflows or call a deployed service.
- This repository is public. Use synthetic data only. If something looks like a credential or like real personal, family, health or financial data, name the file and the line and never repeat the value.
- The branch `main` and the folders `docs/rc5`, `docs/rc6` and `docs/rc7` hold older designs. They are no basis for a finding.

## Code Review Rules

Check the whole range of the pull request, not a sample. Read the notes of the step in `docs/development` and the contract that the review request names before you judge the code.

Report as P0 or P1 only what blocks the step:

1. **Data loss.** A record, version, receipt, audit row or open question is lost, overwritten or ended without the rule that allows it. An unread, failed or partial source is stored as complete.
2. **Wrong result.** A wrong date, amount, state, count or owner. A duplicate or a missed record. A retry or a repeated call that acts twice. Behaviour that contradicts the contract of the step.
3. **Security hole.** One workspace, person or AI client can read, change or infer what belongs to another. A missing check of sign-in, access list, scope or health right. A row about health that is shown, counted, logged or named in an error to a caller without that right. A credential or private value in code, log or answer.

Rules of this code that are easy to miss:

- Row policies add up. A function owned by `aidar_ctx`, or with other raised rights, must filter the workspace itself.
- Every row made from a row with a health marker carries the marker too. A refused insert, a count or a gap must not show that a hidden row exists.
- Each function in schema `api` starts with `access.require_route` and is one transaction. A key that is used again returns the stored receipt and does not act again.
- Nothing said in an AI client counts before the person confirms it in Aidar, unless the person turned on the switch for that kind. Changes and cancellations of existing records always wait.
- Only a list that is complete for its window may end records. A failed, empty or partial reading never does.
- A migration that has joined the common branch is never edited.

For each finding give: file and line, the exact steps or input that lead to the fault, the wrong result, the rule it breaks, and the smallest correction. Say whether you ran it or only read the code. Do not report style, naming, wording, speed without a broken limit, or missing features that the request lists as part of a later step.

**The round 1 record.** In every review add one entry with the title `Round 1 record` and priority P1, at the first changed line of the first changed file, also when nothing blocks the step. It is the proof of what was reviewed and no fault. It holds: the range; `PASSED`, `NOT PASSED` or `INCOMPLETE`; one line for each sentence that the request lists under "The step must achieve", with the code file and the test file that you read for it; the changed files that you did not read; and the commands that you ran, or "Code read only". Without this entry the review counts as INCOMPLETE.

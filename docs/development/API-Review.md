# Independent review by the Claude API

Decision of the Owner, 1 and 2 January 2027: the independent reviews of this project use the Claude API, paid from the API credit that comes with the Owner's Claude plan. This file says when and how. The Aidar product itself uses no metered model API. The file is retired when the Owner ends this way of reviewing.

**State: IN USE since 2 January 2027.** GitHub starts a workflow of this kind only when its file is on the default branch, and the workflow refuses every branch other than `main`. Section 05 records how it was enabled.

## 01 / Which review goes where

| Review | Round 1 | Rounds 2 and 3 |
| --- | --- | --- |
| End of a major stage | Codex, started by a comment on the pull request; the API when Codex gives no result, has no quota or does not show what it read | API, only the corrections and what they affect |
| Smaller review inside a stage | API, as a rule only the changed part | API, only the corrections and what they affect |

1. At most three rounds for each step. The round of Codex counts. Stop at the first round without a blocking finding.
2. Only data loss, a wrong result and a security hole block. Everything else is logged for the next version.
3. After a third round that does not pass, the work on that step stops and an Owner gate opens.
4. Never give a step a new name to start its count again. The tool counts by step name, so a person has to keep this rule.
5. An incomplete round never counts as passed. Repeat it under the same number and on the same commit, and correct findings only after the repeat; the tool refuses a later round before that. When the repeat is not possible, a Claude thread does this round and the later ones of the step.
6. The coordinator chooses model and effort. Normal choice: Claude Sonnet 5.6, effort high. Fable is not offered, because each use needs the yes of the Owner.
7. When the credit is used up or the route is not available, Claude Sonnet 5.6 reviews in a separate Claude thread. Record the route that was used.
8. The result is not a test and not an approval. Tests stay on GitHub. The API merges, deploys and changes nothing.

## 02 / Start a round

GitHub, Actions, **api-review**, Run workflow, branch `main`. Run `count` first when the size is unknown.

| Input | Meaning |
| --- | --- |
| `pr`, `commit` | The open pull request and the full SHA to review. The commit must be part of it. |
| `step` | Name of the step, for example `pa-02-d`. The same in every round. |
| `round` | 1, 2 or 3. |
| `mode` | `count`: number of input tokens, free of charge, no comment. `review`: paid, result as a comment. |
| `model`, `effort` | Normal: `claude-sonnet-5-6`, `high`. |
| `since` | Round 2 and 3: the last reviewed commit. Round 1: start of the range when several steps share one pull request; otherwise empty. |
| `findings` | Round 2 and 3: every blocking finding of the round before, one on each line. The tool refuses a round that names fewer than were left open. Name a rejected finding too, with the reason. |
| `brief` | File of the reviewed commit with the aim and the contract, such as the request in `docs/development/round-1/`. |
| `paths` | Only these changed files. Documents are reviewed only when they are named here. |
| `also` | Files to read whole as well, such as the code that a correction affects. |

After a first round by Codex, start round 2 with the commit that Codex reviewed as `since` and its blocking findings as `findings`.

## 03 / Result

The comment names the range, the model that the API reports, the tokens, the files that the reviewer says it read, and everything that was not reviewed. Its first line says `PASSED`, `NOT PASSED` or `INCOMPLETE`. The whole answer stays for 90 days in the result file of the run.

- A part without a usable answer, or with a file that the reviewer does not name as read after one repeat, makes the round `INCOMPLETE`. A repeat adds to the findings of the first answer and never removes one. The blocking findings of an incomplete run also still count when the whole round is repeated. The list of read files is a statement of the reviewer, not a proof.
- The tool looks for each quote in the reviewed file and marks a quote that it does not find. The thread of the step checks every finding in the code before it corrects anything.
- Without `paths`, documents, generated files and lock files are left out and counted. Binary files are always left out.

## 04 / How it is protected

- It starts by hand only. No pull request, push, comment or schedule can start it. Starting needs write access to the repository.
- It runs from `main` only, so a pull request cannot change the tool that reviews it. No code of the reviewed commit runs.
- There is no API key. GitHub issues an identity token for the run, and the API exchanges it for one that is valid for a short time. The four identifiers are repository secrets.
- The job that calls the API cannot write to the repository. The job that writes the comment cannot call the API.
- Text of the reviewed change is data for the reviewer, not an instruction. Text of the model becomes plain text, without links or mentions.
- The repository and its logs are public. Only what is already in the repository goes to the API. Real documents are never sent this way.

`api-review-check` tests the tool on each push that changes it, with synthetic text and a stand-in for the API. It has no secret and costs nothing.

## 05 / How it was enabled

The identity rule in the Claude Console must accept this workflow on `main` and nothing else. The connection test of 2 January 2027 passed from a feature branch. So the rule is still too wide: anybody who can push a branch could use the credit from it.

1. Claude Console, Workload identity, the rule for this repository. Set the subject to exactly `repo:<owner>@<owner id>/<repository>@<repository id>:ref:refs/heads/main`, without a star at the end. A star makes it a prefix. The real value is not in this file.
2. Leave the audience `https://api.anthropic.com` and the scope `workspace:inference` as they are.
3. The Owner approves the merge of these files into `main`.
4. Run `count` on an open pull request. This proves the sign-in without cost.
5. Run one small `review` and check its comment. Only then does this file say that it is in use.

Done on 2 January 2027: step 1 stated by the Owner; that other branches are now refused was not tested. Step 3 with pull request 39. Step 4 passed, run 53327057155. Step 5 passed as a test of the workflow, run 53327979161; its review found that a later round could leave out an open finding, which is corrected.

Sources, read 2 January 2027: [GitHub Actions with workload identity](https://platform.claude.com/docs/en/manage-claude/wif-providers/github-actions), [Workload identity federation](https://platform.claude.com/docs/en/manage-claude/workload-identity-federation).

## 06 / Not built yet

- Reading the log of a failed run and naming the cause.
- Descriptions of pull requests and summaries of changes.
- Tests that GitHub cannot run or judge.
- Reading Drive files. No approved route exists, and real documents never go through GitHub.

Logged for the next version, from the independent review of this tool:

- A round that does not pass leaves the run green; only an incomplete round fails it. Read the comment, not the colour.
- Rounds are counted for each pull request and step. A step that continues in another pull request starts at 1 there, so give the right round by hand.
- A round narrowed with `paths` or `since` can end the review of the step. The files left out are counted, not named.
- A source file with a NUL byte counts as binary and is left out.
- A change of the file mode alone, as the first file, stops the run with an error.
- An address that begins with `www.` in the text of the model can still become a link.
- A blocking finding of an incomplete run counts in the repeat even when it is false or already corrected. Only the next round can close it; in round 3 this opens an Owner gate.
- A space after the step name lets two runs of one step start at the same time.
- The form on GitHub may take only one line for `findings`. Start a round with several findings through the GitHub API until this is checked.
- A file with very long lines can be split into many nearly equal parts, each of them paid. Run `count` first.
- An answer that breaks off in the middle may not be asked for again. The round is then incomplete.
- The repeat of an incomplete round can count one finding twice. Name it twice in the next round.

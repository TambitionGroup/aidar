# Private-data gate

Decision of the Owner, 2 January 2027: put the gate in now, while the project holds no real data. The repository, its history and its Actions logs are public. This file says what the gate finds, where it stands and what it cannot do. It is retired when the repository is no longer public.

## 01 / Three places

| Place | When | What it can do |
| --- | --- | --- |
| Pre-push check in a clone | Before a push leaves the computer | **Prevents.** The only one of our checks that acts before the value is public |
| `private-data-gate` on GitHub | Every pull request, also when its text is edited | **Detects**, and keeps the change out of `main` once the Owner requires the check (section 04). The value is already public in the branch |
| Secret scanning and push protection of GitHub | Every push, once the Owner enables it (section 04) | **Prevents**, for keys of known providers only. It does not look for personal data |

All of ours run one tool, `ops/checks/forbidden-content.ts`. It needs Node 22.18 or later and no package. It names the place and the kind, never the value.

```
node ops/checks/forbidden-content.ts                           files of the working tree
node ops/checks/forbidden-content.ts --commits HEAD --not origin/main   every line and message these commits add
sh ops/checks/install-pre-push.sh                              put the pre-push check into this clone
```

The pre-push check takes the tool from `origin/main`, so it works on branches that do not hold it. In a Claude session that loads the project settings of this repository, `.claude/settings.json` installs it at the start. In any other clone, run the command once. `git push --no-verify` passes it by; do that only for a finding that is wrong, and add it to the list of section 03.

## 02 / What it finds

| Group | Rules |
| --- | --- |
| Person | `mail-address`, `government-id`, `health-card`, `phone-number`, `postal-code` |
| Money | `account-ending` (the last four digits), `account-number`, `card-number`, `bank-with-figure` |
| Secret | `access-token`, `assigned-secret`, `private-key`, `database-password` |
| Running system | `provider-id` (Neon, Claude Console), `provider-host`, `deployment-id` (Worker version, tenant), `account-id`, `private-link` |
| State of production, in documents and messages | `production-status`: backup results, record counts, incidents |
| Files | `private-file-type` (mail, Office, database, log, key files), `binary-file` (pictures, PDF, archives: the scan cannot read them) |

Tests and examples use values that the scan knows as invented: endings `0000`, `1111`, `1234`, `4111`; telephone numbers with `555`; addresses at `example.com` or `.example`; postal code `A1A 1A1`; Neon names that end in `a1b2c3d4` or `12345678`. Any other sample is put together at run time, as in the tests of the scan.

**What it cannot find:** names of people, a street address without its postal code, a telephone number of ten digits without separators and without `+1`, an amount without a bank, a diagnosis, and anything inside a picture or a PDF. A pattern cannot know that such a text is real. So the rule stays: real data never comes into this repository, and a passed check is no proof that a text is harmless. Comments on pull requests and logs of other workflows are not scanned.

## 03 / When it finds something

1. Real value: treat it as public from the moment of the push. Renew a key first. Then take the value out of the commit, not only out of the file, because the gate reads each commit. Removing it from history that is already pushed needs the Owner.
2. Wrong finding: change the sample to an invented value of section 02, or add a line to `ops/checks/accepted-findings.txt` with the rule, the exact path and the reason. Name the commit when the value stands only in history. Never write the value into that file.
3. New picture or PDF: open it, then add it to the same list. A later version under an accepted name is not reported, so open that too.

## 04 / Settings of the Owner

Neither is done by this change. Both are free for a public repository.

**Make the check block a merge.** Without this, a red check is only a warning. GitHub offers a check only after it passed here in the last seven days, so do it after the first pull request on which it ran.

1. Repository, **Settings**, **Rulesets**, **New ruleset**, **New branch ruleset**.
2. Name `main`, enforcement status **Active**. Target branches: **Add target**, the default branch.
3. Select **Require status checks to pass**, add `private-data-gate`, and **Create**.

**Stop known keys before they arrive.** Repository, **Settings**, **Advanced Security**: enable **Secret Protection**, then **Push protection**. Everybody with write access can pass it by with a reason, which makes an alert. On 2 January 2027 both were off.

Sources, read 2 January 2027: [rulesets](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository), [required checks](https://docs.github.com/en/pull-requests/how-tos/merge-and-close-pull-requests/troubleshooting-required-status-checks), [secret scanning](https://docs.github.com/en/code-security/how-tos/secure-your-secrets/detect-secret-leaks/enable-secret-scanning), [push protection](https://docs.github.com/en/code-security/concepts/secret-security/push-protection), [`pull_request_target`](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target).

## 05 / Development branches

GitHub runs the check on a pull request only when the files stand in its branch or its target. The development branches still hold the first version of the scan, which their `fast` workflow runs, and not for a push that changes documents only. When development goes on, the common branch takes `main` in; where both sides added `ops/checks/forbidden-content.ts` and its test, the version of `main` is the right one. Until then the pre-push check covers these branches.

# Aidar | Capability and Cost Matrix

AIDAR-CCM-1.0-RC1 • 30 December 2026 • Public technical draft

Companion to AIDAR-TA-1.0-RC7. Required by the RC8 project launch directive, "Supporting controls and release evidence". Every limit and price below was read from the publisher's own document on 30 December 2026. Nothing here is deployment evidence.

## 01 / How to read this matrix

| Status | Meaning in this document |
| --- | --- |
| TESTED_INCLUDED | Tested in the Owner-designated account, device or subscription, and included at no charge beyond the existing ChatGPT and Claude subscriptions. Needs a dated evidence reference. |
| UNPROVEN | The publisher documents it as available at no extra charge, or does not say. Not yet tested for Aidar. |
| BLOCKED_COST | Works only with a paid tier, add-on, fee or billing enrolment that is not authorized. |
| BLOCKED_POLICY | Needs a provider review, verification, consent, plan rule or legal check that is not complete. |
| UNAVAILABLE | The publisher states it is not offered for this plan or platform, or documents no such function. |

Rules applied:

1. A document review never produces TESTED_INCLUDED. The statuses in the tables below are those of the document review. The first real-provider results of 30 December 2026 are listed apart in section 03. They cover the Owner pilot on a test environment with synthetic data, and prove only what each row says.
2. The "Documented" column records what the publisher says. The status columns record what Aidar may rely on.
3. **Owner pilot** means one workspace for the Owner with family subjects, two external operators, one iPhone, one iPad and the optional widget, on free hosting tiers. **Public users** means unrelated registrants who bring their own cloud accounts and their own paid AI subscription.
4. The proof step names the Development Plan step that can change a status. Steps starting with CP need resources, devices or providers that only the Owner can authorize.
5. Usage figures for Aidar are estimates. The usage ledger in TA OPS-05 replaces them with measurements.

## 02 / Summary

| Area | Owner pilot | Public users | Deciding constraint |
| --- | --- | --- | --- |
| Cloudflare Workers Free: requests, CPU, Cron, Static Assets | UNPROVEN | UNPROVEN | 10 ms CPU per invocation must be measured per route |
| Custom hostname in the designated account | UNPROVEN | UNPROVEN | The zone must be in the same account as the Worker (OD-A1) |
| Neon Free: storage, transfer, extensions | UNPROVEN | UNPROVEN | 1 GB storage and 5 GB transfer per project a month |
| Neon Free: compute | UNPROVEN, estimated 45 to 72 of 100 CU-hours a month | BLOCKED_COST beyond a few active users | 100 CU-hours per project a month, five-minute idle tail |
| Neon Free: recovery point | UNPROVEN, 24-hour export interval | BLOCKED_COST for a 15-minute target | Six hours of restore history, one manual snapshot |
| Sign-in with Google or Microsoft | UNPROVEN | UNPROVEN | None found |
| Google Drive browser upload | UNPROVEN | UNPROVEN | Client must be In production |
| Google Drive direct-placement discovery | UNPROVEN, access decision (OD-A5) | BLOCKED_POLICY | Restricted scope needs verification |
| OneDrive read-only discovery | UNPROVEN | UNPROVEN | None found |
| ChatGPT or Claude operator, interactive | UNPROVEN | UNPROVEN | Each user installs a custom connector |
| Operator, unattended writes | UNPROVEN | UNPROVEN | A scheduled run may pause for approval |
| Gmail event route | UNPROVEN | UNPROVEN | Documented for ChatGPT paid plans only |
| Outlook 15 hourly slots and 06:00 edition | UNPROVEN | UNPROVEN | Hourly is the fastest documented schedule |
| Granola through an operator | UNPROVEN | UNPROVEN | Basic plan: 30 days, no transcripts, low rate limits |
| Granola direct API | BLOCKED_COST | BLOCKED_COST | Business or Enterprise plan only |
| Apple Health through iPhone Shortcuts | UNPROVEN | UNPROVEN | Needs an unattended run on a physical iPhone |
| Scriptable widget, live figures | UNPROVEN | BLOCKED_COST beyond the pilot | Each refresh wakes Neon |
| Installed PWA on iPhone and iPad | UNPROVEN | UNPROVEN | Physical-device evidence |
| Hybrid search with pgvector and a browser encoder | UNPROVEN | UNPROVEN | Storage budget |
| CI on GitHub Actions | UNPROVEN | not applicable | Standard runners are free for a public repository |
| Independent encrypted recovery copy | UNPROVEN, runner decision (OD-A3) | UNPROVEN | No public destination |
| Metered AI API, paid connector, paid distribution | not used | not used | Outside the authorized cost boundary |
| Public registration as a whole | not applicable | BLOCKED_POLICY and BLOCKED_COST | TA SAFE-05 review and Neon compute |

## 03 / Read-only checks on 30 December 2026

Run at about 05:10 UTC with the connections available to the project. No resource was created, changed or deployed. Account names and identifiers are kept in private project memory, never in this repository.

| Check | Observed | Result |
| --- | --- | --- |
| Design branch head | Branch docs/rc7-health-meetings-photos-wiki at ede85bf8f26d721188772ea8c5f21d46859f93b4 | Matches the recorded baseline |
| main | Untouched | As required |
| Acceptance register | 83 rows, all NOT_RUN | As expected |
| Migration mapping | 111 rows, all UNVERIFIED | As expected |
| Cloudflare connection | Reaches one account that holds Workers and KV namespaces of other products, no Hyperdrive configuration and no Aidar Worker. The connector cannot list or switch accounts. | **Cannot confirm that it reaches the designated Aidar account.** It appears to be the account of the other products. A deployment prerequisite, reported as OD-A1. |
| Neon connection | Reaches one organization on the Free plan with five projects of other products, all in AWS US East 2, and no Aidar project | Reaches the account the launch directive names. A separate Aidar project and a separate test project fit the plan. |
| Granola connection | Basic plan, one workspace, 30-day history, no transcript access | Matches the published Basic limits. This connection belongs to the operator side, never to Aidar. |

### Real-provider results on the test environment, 30 December 2026

The Owner approved a test environment at no cost for OD-A1, OD-A6 and OD-A9 on 30 December 2026. The test-environment track ran steps CP-01 and CP-02 and publishes the record in its own pull request (Aidar-Test-Environment-Evidence-CP01-CP02). It is a self-check of that track, to be audited in IV-08. Status here is for the Owner pilot only. Public users stay as in the tables.

| Capability | Result | Status, Owner pilot | Not covered |
| --- | --- | --- | --- |
| A Worker on the workers.dev address of the designated account, plan Free | PASSED, CP-01 | TESTED_INCLUDED | Custom hostname, schedules, static assets |
| Neon project on the Free plan in AWS US East 2, PostgreSQL 18.7 | PASSED, CP-02 | TESTED_INCLUDED | Restore, snapshots, transfer |
| Extensions btree_gist, pgcrypto, pg_trgm and pgvector | PASSED, CP-02 | TESTED_INCLUDED | Behavior on the real schema, step F-03 |
| Serverless HTTP driver from the Worker, transaction-local context | PASSED, CP-02 | TESTED_INCLUDED | Row security under a separate login, step F-03. Adapter conformance suite. |
| Compute per isolated wake | 323 seconds awake, 0.0224 CU-hours | Confirms the five-minute tail used in section 06 | A month of real use |
| CPU per request | Without the database p99 0.49 ms. With one transaction and one further query p50 1.89 ms and p99 5.05 ms. 30 requests each. | UNPROVEN for Aidar's handlers | The base cost uses up to half of the 10 ms, so about 5 ms remain for a real handler. Supports the one-round-trip rule ARC-11. Steps W-01 to W-07 measure their own handlers. |

A database key that is limited to one project cannot list projects. Deployment and recovery tools therefore read the project reference from private configuration.

## 04 / Hosting on Cloudflare Workers Free

Limits apply per account. A separate Aidar account has its own allowance. If Aidar shared an account with other products it would share the daily requests and the five Cron Triggers.

| Capability | Documented on 30 December 2026 | Aidar use, Owner pilot (estimate) | Owner pilot | Public users | Proof step | Source |
| --- | --- | --- | --- | --- | --- | --- |
| Dynamic requests | 100,000 a day per account, reset at 00:00 UTC | Under 1,500 a day | UNPROVEN | UNPROVEN | CP-01 | C1 |
| CPU time | 10 ms per HTTP request and per Cron invocation | One Neon round trip per request (TA ARC-11) | UNPROVEN | UNPROVEN | W-02, CP-02 | C1 |
| Memory | 128 MB per isolate | No import, OCR or inference in handlers | UNPROVEN | UNPROVEN | W-02 | C1 |
| Subrequests | 50 per invocation, six simultaneous connections | One to three per request, bounded pages in the sweep | UNPROVEN | UNPROVEN | W-04 | C1 |
| Cron Triggers | Five per account, UTC, up to 15 minutes to propagate | Two | UNPROVEN | UNPROVEN | CP-01 | C1 |
| Static Assets | 20,000 files and 25 MiB each per version. Requests for static assets are free and unlimited | PWA shell, optional encoder assets | UNPROVEN | UNPROVEN | W-05, CP-12 | C2 |
| Workers KV | 100,000 reads and 1,000 writes a day, 1 GB | Under 200 writes a day, only if OD-A4 is approved | UNPROVEN | UNPROVEN | F-04 | C2 |
| Hyperdrive | Included on Free, 100,000 queries a day | Not adopted | not used | not used | none | C2 |
| Custom Domain | Needs an active zone in the Worker's account | One hostname | UNPROVEN | UNPROVEN | CP-01 | C3 |
| Child zone for one hostname in another account | Enterprise only | Not available to Aidar | UNAVAILABLE | UNAVAILABLE | none | C4 |
| Workers Paid | USD 5 a month minimum | Not authorized | BLOCKED_COST | BLOCKED_COST | none | C2 |

## 05 / Database on Neon Free

| Capability | Documented on 30 December 2026 | Aidar use, Owner pilot (estimate) | Owner pilot | Public users | Proof step | Source |
| --- | --- | --- | --- | --- | --- | --- |
| Projects | 100 per account | Two more: production, and test with rehearsal | UNPROVEN | UNPROVEN | CP-02 | N1 |
| Compute | 100 CU-hours per project a month, up to 2 CU, suspend after five idle minutes, cannot be disabled | 45 to 72 CU-hours a month at a fixed 0.25 CU | UNPROVEN | BLOCKED_COST beyond a few active users | CP-02, section 06 | N1 |
| Storage | 1 GB per project, 20 GB per account | Under 400 MB in year one (TA EDGE-08) | UNPROVEN | UNPROVEN, per-tenant budget | MG-03 | N1 |
| Public transfer | 5 GB per project a month. Compute is suspended above it | Under 4 GB including exports (TA OPS-06) | UNPROVEN | UNPROVEN | CP-13 | N1 |
| Instant restore | Six hours, up to 1 GB of changes | Used before migrations and for operator error | UNPROVEN | UNPROVEN | CP-13 | N1 |
| Snapshots | One manual. Scheduled snapshots are not on Free | Before each migration and before cutover | UNPROVEN | UNPROVEN | CP-13 | N1 |
| Branches | Ten per project. Branch compute draws on the project allowance | Short-lived restore inspection only | UNPROVEN | UNPROVEN | CP-13 | N1 |
| Serverless HTTP driver | Supported on Workers. Non-interactive transactions over HTTP | Every request | UNPROVEN | UNPROVEN | CP-02 | N2 |
| pg_trgm, btree_gist, pgcrypto | Supported extensions | Search, two-clock exclusion constraints, context signing | UNPROVEN | UNPROVEN | F-03 | N3 |
| pgvector | Available on every plan with no add-on | Optional semantic channel | UNPROVEN | UNPROVEN | KD-06 | N4 |
| Consumption metrics API | Not available on Free, returns 403 | Replaced by the internal usage ledger | UNAVAILABLE | UNAVAILABLE | DD-07 | N5 |
| Spending notifications, monitoring beyond one day | Not on Free | Console review monthly | UNAVAILABLE | UNAVAILABLE | none | N1 |
| Region | No Canadian region. AWS US East 1 and 2, US West 2, Frankfurt, London, Singapore, Sydney, São Paulo. Azure regions are deprecated | AWS US East 2 proposed (OD-A9) | UNPROVEN | BLOCKED_POLICY until residency is reviewed per market | CP-02 | N6 |
| Launch plan | Usage based. USD 0.106 per CU-hour, USD 0.35 per GB-month | Not authorized | BLOCKED_COST | BLOCKED_COST | none | N1 |

## 06 / Neon compute budget

This is the constraint that shapes the architecture. Assumptions: compute fixed at 0.25 CU, a 730-hour month, and a five-minute idle tail after every wake.

| Quantity | Value |
| --- | --- |
| Included compute | 100 CU-hours a month, equal to 400 running hours, about 13.1 hours a day |
| Always on | 182.5 CU-hours a month, 82% over the allowance |
| Warning and deferral thresholds | 70 and 85 CU-hours |

### Cost of a timer with nothing else running

| Interval | Running time a day | CU-hours a month | Share of allowance |
| --- | --- | --- | --- |
| 5 minutes | 24 h | 182.5 | 183%, exhausted in about 17 days |
| 15 minutes | about 8.3 h | about 63 | 63% |
| 60 minutes, all day | about 2.2 h | about 16 | 16% |
| 60 minutes, 06:00 to 23:00 local | about 1.6 h | about 12 | 12% |
| Once a day | about 6 min | under 1 | under 1% |

### Owner pilot, estimated day

| Source of wakes | Count a day | Minutes if nothing overlaps | Minutes when hourly work shares a wake |
| --- | --- | --- | --- |
| Hourly sweep in the active window | 18 | 99 | 17 outside 08:00 to 22:00 |
| Outlook slot reports from the operator | 15 | 90 | 150 for the 15 shared hourly windows |
| Widget refreshes, hourly floor | 16 | 83 | inside the shared windows |
| Apple Health slots | 4 | 22 | inside the shared windows |
| Gmail events | 20 | 120 | 120 |
| 06:00 edition and closing Watch | 2 | 16 | 16 |
| PWA in the foreground | 90 minutes of use, 10 sessions | 140 | 140 |
| **Total** | | **570 min, 9.5 h** | **443 min, 7.4 h** |
| **CU-hours a month** | | **about 72** | **about 56** |

Further overlap between PWA use, Gmail events and the hourly windows brings the expected figure to about 45 to 60. The worst case of 72 is above the 70 CU-hour warning line, so the pilot starts with the hourly floor for the widget and the sweep. Shortening any interval is a quota decision.

### More than one active user

| Scenario | Expected running time a day | CU-hours a month | Status on Free |
| --- | --- | --- | --- |
| Owner only | 6 to 9.5 h | 45 to 72 | Fits, close to the warning line in the worst case |
| Owner and two lightly active family users without operators | 8 to 12 h | 60 to 90 | Fits with deferral risk |
| Five users, each with operators and Gmail events | 14 to 18 h | 105 to 135 | Exceeds the allowance |
| Twenty-five active users | near 24 h | about 180 | Exceeds the allowance |

Activity from unrelated users does not coincide, so the database approaches always on. **Public multi-user operation on one Free project is BLOCKED_COST.** Alternatives, none adopted: a paid plan at about USD 19 a month if always on at 0.25 CU, or one Free project per small group of tenants, which multiplies migration and recovery work and is not recommended for V1.0.

## 07 / Identity and Drive

| Capability | Documented on 30 December 2026 | Owner pilot | Public users | Proof step | Source |
| --- | --- | --- | --- | --- | --- |
| Google sign-in with openid, email, profile | Non-sensitive scopes. No seven-day expiry when only these are requested | UNPROVEN | UNPROVEN | F-04, CP-07 | G1 |
| Microsoft sign-in, personal and organizational accounts | Read on 31 December 2026: no charge is stated for a sign-in with openid alone. Exact callback address, at most 100 of them. An organization can forbid the consent of its people. | UNPROVEN, waits for a registered test address and the client secret | Closed by the access list (OD-A7) | F-05, CP-08 | ACS 08 |
| Access list as a setting of the Worker | 64 variables and secrets for one Worker, 5 KB each, on Free | UNPROVEN | UNPROVEN | F-05 | ACS 08 |
| Google client in Testing status | 100 test users. Authorizations expire seven days after consent when other scopes are requested | BLOCKED_POLICY for Drive bindings until In production | BLOCKED_POLICY | CP-07 | G1 |
| Google Drive browser upload with drive.file | Non-sensitive scope. The app sees files it created or the user opened with it | UNPROVEN | UNPROVEN | KD-02, CP-07 | G2 |
| Google Drive direct placement seen by Aidar | Needs drive.readonly or drive.metadata.readonly, both restricted. Verification is required for a public app, and a security assessment when restricted data is stored or sent through a server. The fee is not stated | UNPROVEN on the Owner's own client with the unverified-app notice, and an access decision (OD-A5) | BLOCKED_POLICY, and BLOCKED_COST if an assessment fee applies | KD-03, CP-07 | G2, G3 |
| Unverified production client | Capped at 100 new users for sensitive or restricted scopes | UNPROVEN | BLOCKED_POLICY above 100 users | CP-07 | G3 |
| OneDrive personal, read-only discovery | Delegated Files.Read works for personal accounts with no admin consent. The shared registration does not have it (OD-A12). | UNPROVEN | UNPROVEN | KD-04, CP-08 | M1, M2 |
| OneDrive writable Inbox | Files.ReadWrite.AppFolder is in preview for personal accounts | UNPROVEN, not in the first release | UNPROVEN | later | M2 |
| OneDrive Personal Vault | Excluded absolutely by design (TA 10B) | excluded | excluded | KD-01 | TA 10B |

## 08 / External operators

Aidar holds no mail or calendar scope. Each row needs separate evidence for interactive use and for unattended use (TA 07B, MCP-06). The Owner's plan tier decides the task limits.

| Capability | Documented on 30 December 2026 | Owner pilot | Public users | Proof step | Source |
| --- | --- | --- | --- | --- | --- |
| ChatGPT custom MCP connector, interactive read | Supported on the web. Streaming HTTP and SSE. OAuth, dynamic registration or client metadata documents. The plans that include it are not stated in the page read | UNPROVEN | UNPROVEN | CP-03 | O1 |
| ChatGPT custom MCP connector, interactive write | Write actions need confirmation by default. Approval can be remembered for one conversation | UNPROVEN | UNPROVEN | CP-03 | O1 |
| ChatGPT scheduled tasks | All plans. Active tasks: 5 on Plus, 15 on Pro. Paid plans repeat at most hourly, within about five minutes of the set time. A task pauses when an action needs approval. Use of custom connectors inside a task is not stated | UNPROVEN | UNPROVEN | CP-03, CP-06 | O2 |
| ChatGPT Gmail event trigger | Paid plans. Up to 30 runs an hour and 720 a day | UNPROVEN | UNPROVEN | CP-05 | O2 |
| Claude custom connector, interactive | Pro, Max, Team and Enterprise, one on Free. Brokered from Anthropic's cloud. An always-allow setting exists per tool | UNPROVEN | UNPROVEN | CP-04 | A1 |
| Claude scheduled tasks | Paid plans. Cloud tasks run with the computer off. Hourly, daily, weekly, weekdays or manual. A tool set to ask may make the task wait. Missed-run behavior is not stated | UNPROVEN | UNPROVEN | CP-04, CP-06 | A2, A3 |
| Claude task started by a press in Aidar | Read on 31 December 2026: a research preview. An address and a token for each task, 30 starts an hour for a task, 100 for an account. Uses the subscription. With paid extra usage switched on a run can cost money, so it stays off. | UNPROVEN | UNPROVEN | CP-14 | XOC X1 |
| ChatGPT task started by a press in Aidar | Read on 31 December 2026: described only for workspace agents of Business and Enterprise, paid with credits | BLOCKED_COST | BLOCKED_COST | none | XOC X2, X3 |
| Direct reading of mail by Aidar | Not chosen (OD-A11). Mail.Read at Microsoft, a restricted scope with a repeated security assessment at Google | excluded | excluded | none | XOC X4 |
| ChatGPT Gmail trigger for sent mail, for junk and for a change range | Not stated. The page names new messages and filters by sender or subject, and says that several events may be grouped | UNPROVEN | UNPROVEN | CP-05 | O2 |
| Claude event trigger on new Gmail | Not documented in the pages read | UNAVAILABLE on the evidence read | UNAVAILABLE on the evidence read | CP-05 | A2, A3 |
| Outlook, 15 local slots 08:00 to 22:00 | One hourly task that skips outside the window fits both platforms. Fifteen separate daily tasks do not fit Plus | UNPROVEN | UNPROVEN | CP-06 | O2, A2 |
| 06:00 edition and one closing Watch | One daily task | UNPROVEN | UNPROVEN | CP-06 | O2, A2 |
| Unattended write into Aidar from a scheduled run | Not guaranteed by either publisher. May pause for approval | UNPROVEN | UNPROVEN | CP-03, CP-04 | O1, O2, A2 |
| Tasks used by Aidar's design | Three: hourly Outlook, daily 06:00, Gmail trigger | Fits Plus (5) and Pro (15) | Fits | CP-06 | O2 |
| Health data through an operator | Each provider's policy must allow it. Real clinical use needs Owner authorization | UNPROVEN, synthetic only | BLOCKED_POLICY | OP-08 | TA 08, 13B |
| Automatic drafts, posting, approval, payment or filing in a financial system | Paused by the inherited rule and by BRD DOM-04 (TA LIFE-05) | BLOCKED_POLICY | BLOCKED_POLICY | none | TA 12 |
| Metered model API as a substitute | Not authorized | BLOCKED_COST | BLOCKED_COST | none | launch directive |

## 09 / Granola

| Capability | Documented on 30 December 2026 | Owner pilot | Public users | Proof step | Source |
| --- | --- | --- | --- | --- | --- |
| Granola MCP through an external operator | Streamable HTTP with browser OAuth. No API keys or service accounts | UNPROVEN | UNPROVEN | CP-09 | R1 |
| Basic plan scope | Personal and public notes from the last 30 days. Transcript and edit tools need a paid plan | UNPROVEN, sufficient because Aidar takes no transcript | UNPROVEN | CP-09 | R1, R2 |
| Basic plan rate limits | About 10 meeting reads and 15 queries an hour | UNPROVEN, the brief degrades when throttled | UNPROVEN | CP-09 | R1 |
| Constrain a query to one workspace and folder | Folder tools exist. A hard scope limit is not stated | UNPROVEN, else exact note only (TA 08B step 1) | UNPROVEN | CP-09 | R1 |
| Granola API from Aidar | Business or Enterprise plan, from USD 14 a user a month | BLOCKED_COST | BLOCKED_COST | none | R2, R3 |
| Cron in Aidar acting as a Granola client | Excluded by design (TA 08B step 5) | excluded | excluded | none | TA 08B |

## 10 / Apple Health, widget and PWA on Apple devices

| Capability | Documented on 30 December 2026 | Owner pilot | Public users | Proof step | Source |
| --- | --- | --- | --- | --- | --- |
| Time of Day personal automation that runs without asking | Listed among triggers that can run automatically | UNPROVEN | UNPROVEN | CP-10 | P1 |
| Run while the iPhone is locked | A setting exists to allow running when locked. Whether Health samples are readable while locked is not stated in the pages read | UNPROVEN | UNPROVEN | CP-10 | P1 |
| Find Health Samples and Get Contents of URL in an unattended run | Details were not found in the pages read | UNPROVEN | UNPROVEN | CP-10 | P1 |
| Secret handling for the upload credential | Not documented. Needs device evidence (TA 13E step 2) | UNPROVEN, BLOCKED for AT-66 until shown | UNPROVEN | CP-10 | TA 13E |
| Scriptable helper | Free app at the last RC6 check, not re-read today. iOS decides the refresh time | UNPROVEN | UNPROVEN for the launcher. Live figures are BLOCKED_COST beyond the pilot | CP-11 | TA S15, S16 |
| Installed PWA, iPhone and iPad | Web apps added to the Home Screen | UNPROVEN | UNPROVEN | CP-12 | P2 |
| Web Push | iOS and iPadOS 16.4 or later, Home Screen web apps only, permission after a user gesture, no developer membership | UNPROVEN, optional and not required by RC8 | UNPROVEN | later | P2 |
| Native app, WidgetKit extension, paid distribution | Excluded from this release | BLOCKED_COST | BLOCKED_COST | none | TA 15C |

## 11 / Search, charts and client assets

| Capability | Documented | Owner pilot | Public users | Proof step | Source |
| --- | --- | --- | --- | --- | --- |
| PostgreSQL full-text search, pg_trgm and a CJK fallback | Part of PostgreSQL and Neon | UNPROVEN | UNPROVEN | KD-05 | N3 |
| pgvector, 384 dimensions | 1,536 bytes a vector before overhead. 100,000 rows are about 146 MiB | UNPROVEN, opt-in and bounded | UNPROVEN, per-tenant budget | KD-06 | N4, TA EDGE-04 |
| Browser encoder with ONNX Runtime Web | Licences carried from TA RC6 S23 and S24, not re-read today | UNPROVEN | UNPROVEN | KD-06 | TA 21A |
| Apache ECharts and Cytoscape.js bundled | Licences carried from TA RC6 S25 and S26, not re-read today | UNPROVEN | UNPROVEN | UX-04 | TA 21A |
| Hosted vector, graph or embedding service | Excluded | not used | not used | none | TA KG-01 |

## 12 / Development, CI and recovery

| Capability | Documented on 30 December 2026 | Owner pilot | Proof step | Source |
| --- | --- | --- | --- | --- |
| GitHub Actions, public repository | Standard hosted runners are free | UNPROVEN | F-01 | H1 |
| GitHub Actions, private repository on GitHub Free | An included monthly allowance, 500 MB of artifact storage | UNPROVEN, only if OD-A3 chooses it | CP-13 | H1 |
| Local Workers runtime and a PostgreSQL container in CI | Open-source tools, no account needed | UNPROVEN | F-01 | TA 17A |
| Recovery export to a public repository or its artifacts | Never, even encrypted (TA REC-05) | excluded | none | TA 18 |
| Recovery export to a private destination | Depends on OD-A3 | UNPROVEN | CP-13 | TA 18 |
| Recovery point of 15 minutes | Not reachable on Neon Free | BLOCKED_COST | none | N1 |
| Recovery point of 24 hours with six hours of instant restore | Reachable in principle | UNPROVEN | CP-13 | N1 |

## 13 / Paid alternatives, for information only

None of these is authorized or recommended. They are listed so that a later decision has current figures.

| Item | Published price on 30 December 2026 | What it would remove |
| --- | --- | --- |
| Neon Launch | USD 0.106 per CU-hour and USD 0.35 per GB-month, no minimum. About USD 19 a month if always on at 0.25 CU | The 100 CU-hour ceiling, the six-hour history limit, the lack of a usage API |
| Cloudflare Workers Paid | USD 5 a month | The 10 ms CPU ceiling and the daily request ceiling |
| Granola Business | USD 14 a user a month | The 30-day window and the lack of an API |
| Google restricted-scope assessment | Not stated by Google | The block on direct-placement discovery for public users |

## 14 / Owner decisions with a usage, quota, cost or access effect

Each item is also a row in TA RC7 section 20. Work that does not depend on an item continues.

| ID | Question | Current and projected use and cost | Options | Recommendation | Work that waits |
| --- | --- | --- | --- | --- | --- |
| OD-A1 | Which Cloudflare account runs Aidar, and which account holds the zone of the target hostname? | No Aidar resource exists. The available connection reaches the account of other products. Cost zero in every option | Zone and Worker together in the designated account. Worker in the zone's account, sharing 100,000 daily requests and five triggers. A workers.dev hostname for the pilot | Confirm privately, then keep Aidar in its own account if the zone can be there | CP-01 and any deployment plan |
| OD-A2 | Which operator performs unattended writes if ChatGPT pauses them for approval? | Subscriptions already held | Claude as unattended writer. ChatGPT with manual approval of paused runs. Both | Decide after CP-03 and CP-04 | Unattended Gmail, Outlook and 06:00 routes |
| OD-A3 | Which runner and private destination hold the encrypted recovery exports? | About one database wake a day and under 2.5 GB of transfer a month | A scheduled workflow in a private repository within GitHub Free, writing to a private Drive folder. A manual export from the Owner's computer | The private workflow | CP-13 |
| OD-A4 | May Aidar use one Workers KV namespace for MCP authorization state? | Projected under 200 of 1,000 free writes a day. No charge is possible on Free | A maintained library with KV. Authorization state in Neon with in-repository endpoints | The maintained library with KV | F-04 chooses its store, behind one interface either way |
| OD-A5 | May the Owner's own Google client request a restricted read scope so that Aidar can see direct deposits? | No fee. Wider access than drive.file | Approve for the Owner's account. Decline and accept limited coverage for direct deposits | Approve for the Owner's account only | KD-03 real-provider proof, CP-07 |
| OD-A6 | May the project create a Neon test project and a test Worker in the designated accounts? | No charge. Separate Free allowances | Approve. Stay local and CI only | Approve after OD-A1 | CP-01, CP-02 and every real-provider proof |
| OD-A7 | Answered for now on 31 December 2026: only accounts of the access list may enter. The question comes back when Aidar is to be opened. Does public registration stay closed on the Free plan? | Several active users exceed 100 CU-hours | Keep closed and invite only. Fund a paid plan | Keep closed | Nothing in the pilot |
| OD-A8 | Is a 24-hour recovery point acceptable for the pilot? | Free keeps six hours of history. After a loss of the project, stored content that a user withdrew, excluded or asked to forget in their own workspace during the last export interval can return (Migration, Recovery and Test Approach 06). Credentials, other people's access and reading from a drive cannot. As long as the project can still be read, nothing of this is lost. | Accept. Accept, and also export only the restricting tables and the revocation journal on more of the existing hourly wakes, which adds runner runs and a little transfer and no compute wake. Fund longer history | Accept for the pilot. The journal option is a later choice once CP-13 has measured a run | REC targets in the release record |
| OD-A9 | Which Neon region holds Aidar data? | No Canadian region exists | AWS US East 2. AWS US East 1 | AWS US East 2 | CP-02 |
| OD-A10 | Which AI connections may reach the Aidar production database once it holds real data? | No cost. The Neon connection checked on 30 December 2026 covers the whole organization in write mode, and an administrator role bypasses row security | Authorize AI connections for other projects only. Accept organization-wide reach | Exclude Aidar production before live migration. Keep the test project reachable | Live data migration only |
| OD-A11 | Who reads the mail when the person presses Outlook or Gmail on Home? | One run of a subscription already held for each press. Extra cost zero while paid extra usage is off | A: the press wakes the external AI. B: Aidar reads the mailbox itself | Decided by the Owner on 31 December 2026: A | XO-08, CP-14 |
| OD-A12 | May the shared Microsoft registration get the permission Files.Read, so that Aidar can read a OneDrive? | No cost. It changes a registration that three projects share, and each person consents once more | Approve. A registration of its own for Aidar with it. No OneDrive in V1.0 | Decide before CP-08 reads a real OneDrive | Only the OneDrive part of CP-08. KD-04 works on the simulator. |

## 15 / Sources read on 30 December 2026

| Ref | Publisher and page |
| --- | --- |
| C1 | Cloudflare. Workers limits. https://developers.cloudflare.com/workers/platform/limits/ |
| C2 | Cloudflare. Workers pricing, including KV, Hyperdrive and Static Assets. https://developers.cloudflare.com/workers/platform/pricing/ |
| C3 | Cloudflare. Custom Domains. https://developers.cloudflare.com/workers/configuration/routing/custom-domains/ |
| C4 | Cloudflare. Subdomain setup availability. https://developers.cloudflare.com/dns/zone-setups/subdomain-setup/ |
| N1 | Neon. Plans, last updated 23 December 2026. https://neon.com/docs/introduction/plans |
| N2 | Neon. Serverless driver. https://neon.com/docs/serverless/serverless-driver |
| N3 | Neon. Supported Postgres extensions. https://neon.com/docs/extensions/pg-extensions |
| N4 | Neon. The pgvector extension. https://neon.com/docs/extensions/pgvector |
| N5 | Neon. Querying consumption metrics, last updated 22 December 2026. https://neon.com/docs/guides/consumption-metrics |
| N6 | Neon. Region list returned by the Neon API on 30 December 2026, and https://neon.com/docs/introduction/regions |
| G1 | Google. OAuth audience and testing status. https://support.google.com/cloud/answer/15549945 |
| G2 | Google. Drive API scopes, last updated 3 September 2026. https://developers.google.com/workspace/drive/api/guides/api-specific-auth |
| G3 | Google. OAuth production readiness and verification, updated 18 November 2026. https://developers.google.com/identity/protocols/oauth2/production-readiness/overview and https://support.google.com/cloud/answer/13807380 |
| M1 | Microsoft Graph. driveItem delta. https://learn.microsoft.com/graph/api/driveitem-delta |
| M2 | Microsoft. OneDrive and Graph permissions reference. https://learn.microsoft.com/onedrive/developer/rest-api/concepts/permissions_reference and https://learn.microsoft.com/graph/permissions-reference |
| O1 | OpenAI. Developer mode and MCP connectors. https://developers.openai.com/api/docs/guides/developer-mode |
| O2 | OpenAI. Tasks in ChatGPT. https://help.openai.com/en/articles/10291617-tasks-in-chatgpt |
| A1 | Anthropic. Custom connectors using remote MCP. https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp |
| A2 | Anthropic. Schedule recurring tasks. https://support.claude.com/en/articles/13854387-schedule-recurring-tasks-in-claude-cowork |
| A3 | Anthropic. Scheduled tasks reference. https://claude.com/docs/cowork/scheduled-tasks |
| R1 | Granola. MCP. https://docs.granola.ai/help-center/sharing/integrations/mcp |
| R2 | Granola. Plans compared. https://www.granola.ai/blog/granola-free-vs-paid-features-each-plan |
| R3 | Granola. Subscriptions and billing. https://docs.granola.ai/help-center/managing-your-account/subscriptions-and-billing |
| P1 | Apple. Shortcuts User Guide, personal automations. https://support.apple.com/guide/shortcuts/apdfbdbd7123/ |
| P2 | WebKit. Web Push for web apps on iOS and iPadOS, and Apple. Sending web push notifications. https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ and https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers |
| H1 | GitHub. Actions billing. https://docs.github.com/en/billing/concepts/product-billing/github-actions |

Sources read on 31 December 2026: AIDAR-ACS-1.0-RC1 section 08 (marked ACS) and Operator Contracts 11 (marked XOC).

Pages that could not be read on 30 December 2026: the OpenAI help article on developer mode plan availability, and Apple pages that describe Find Health Samples and Get Contents of URL in detail. The affected rows are UNPROVEN.

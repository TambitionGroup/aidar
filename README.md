# Aidar

**A private personal assistant that opens on the iPhone and answers, before any other app: what matters now, what changed, what is at risk and what needs a decision.**

30 December 2026 · RC9 design candidate · Design documents, plus one test-environment proof · Not a released product

[Start here with Claude](docs/rc9/Aidar-Claude-Start-Here-v1.0-RC9.md) · [Change summary RC8 to RC9](docs/rc9/Aidar-Change-Summary-RC8-to-RC9.md) · [Business requirements RC9](docs/rc9/Aidar-Business-Requirements-v1.0-RC9.md) · [Project launch directive](docs/rc8/Aidar-Claude-Project-Launch-iPhone-First.md)

Some RC9 links open only after their pull request is merged. [Documents](#documents) names the pull request for each file.

## What Aidar is

Aidar is a multi-user web app in English and Simplified Chinese, installed on the iPhone Home Screen. It brings work, daily life, private documents, knowledge, long-term memory and health records into one place that belongs to one person or one permitted household. It replaces two systems that are in live use today, called PAA and OPH, and keeps every function of both.

| Entrance | Use |
| --- | --- |
| Aidar on the iPhone, also on iPad and desktop | The first and main entrance: orientation, search, evidence, decisions and follow-up |
| ChatGPT and Claude | Conversation, and approved work with mail, calendar and tasks, through the same records and permissions |
| Aidar AI Project | Development and maintenance, kept apart from access to personal data |

```mermaid
flowchart LR
  P["iPhone, iPad, desktop"] --> A["Aidar on Cloudflare Workers"]
  C["ChatGPT and Claude"] -->|"API and MCP"| A
  H["iPhone Shortcuts: Apple Health"] --> A
  A <--> N["Neon PostgreSQL"]
  C <-->|"approved actions"| M["Mail, calendar, tasks"]
  A -->|"references only"| D["Google Drive, OneDrive: originals stay there"]
```

Home, stored records, search and evidence must keep working when both AI services are unavailable.

## What it covers

The 13 services are Morning Brief, travel and rewards, banking and cards, home insurance, health and family, vehicle and transport, shopping and memberships, home and utilities, government services, education and family, Balnexa, TaxFinanceAI and cloud documents. Work appears across agenda, actions, cases and evidence.

| Added or kept in RC8 | What it gives the user | Requirements | Acceptance cases |
| --- | --- | --- | --- |
| Temporal knowledge, on the Graphiti model | What was true on a date, and what was known at that time, each with its source | BRD 13H | AT-36, AT-83 to AT-85, AT-90, AT-91 |
| Personal Wiki | One page per person, organization or project, built from permitted facts | BRD 13G | AT-76, AT-77, AT-86, AT-90, AT-91 |
| Granola meetings | A brief before the meeting and reviewed decisions after it | BRD 09C | AT-70 to AT-72, AT-87 to AT-89, AT-91 |
| Apple Health through iPhone Shortcuts | Approved readings, sent from the phone without a separate app | BRD 15E | AT-66, AT-68, AT-69 |

Graphiti is a design model here. No Python service and no graph server is installed.

## Where the project stands

Checked on 30 December 2026. The pull requests show the current state.

| Area | State | Where |
| --- | --- | --- |
| Requirements, traceability, acceptance, migration mapping | Complete as a draft, in independent review | [Pull request 1](https://github.com/TambitionGroup/aidar/pull/1) |
| Architecture, data, API and MCP, capability and cost, development plan | Complete as a draft, in independent review | [Pull request 2](https://github.com/TambitionGroup/aidar/pull/2) |
| Test environment proofs | First two proofs run on synthetic data | [Pull request 3](https://github.com/TambitionGroup/aidar/pull/3) |
| iPhone-first screens and mockups | Complete as a draft, in independent review | [Pull request 4](https://github.com/TambitionGroup/aidar/pull/4) |
| Application code | Not started. It starts after the design review | Development Plan, tracks F and W |
| Acceptance cases | All 83 are NOT_RUN | Acceptance Register |
| Production, real data, DNS, retirement of PAA and OPH | Not authorized | [Limits](docs/rc9/Aidar-Claude-Start-Here-v1.0-RC9.md#03--what-needs-the-owner) |

## Documents

RC8 is the baseline in force. RC9 is its proposed revision. It takes over when its reviews have passed and its pull requests are merged into the design branch. Links to RC9 files open once the pull request named beside them is merged. Until then, read the file in that pull request.

| Document | RC8 baseline in force | RC9 candidate | Pull request |
| --- | --- | --- | --- |
| Project launch directive, highest document in this repository | [Launch](docs/rc8/Aidar-Claude-Project-Launch-iPhone-First.md) | Unchanged | |
| Business requirements, product charter, service catalogue | [BRD RC8](docs/rc8/Aidar-Business-Requirements-v1.0-RC8.md) | [BRD RC9](docs/rc9/Aidar-Business-Requirements-v1.0-RC9.md) | 1 |
| Acceptance register | [83 cases](docs/rc8/Aidar-Acceptance-Register-v1.0-RC8.csv) | [The same 83, plus baseline parity checks](docs/rc9/Aidar-Acceptance-Register-v1.0-RC9.csv) | 1 |
| Baseline traceability | None | [Matrix](docs/rc9/Aidar-Baseline-Traceability-Matrix-v1.0-RC9.csv) and [gap register](docs/rc9/Aidar-Baseline-Gap-and-Conflict-Register-v1.0-RC9.csv) | 1 |
| Shared IDs and synthetic test data | None | [Shared IDs and fixtures](docs/rc9/Aidar-Shared-IDs-and-Fixtures-v1.0-RC9.md) | 1 |
| Technical architecture | [TA RC6](docs/rc8/Aidar-Technical-Architecture-v1.0-RC6.md) | [Architecture index](docs/rc9/Aidar-Architecture-Track-Index-v1.0-RC1.md), which lists the seven other files | 2 |
| Development plan | TA RC6, section 19 | [Development Plan](docs/rc9/Aidar-Development-Plan-v1.0-RC1.md) | 2 |
| Screens and mockups | BRD RC8, section 04 | [UX index](docs/rc9/ux/README.md) | 4 |
| Migration plan | [Plan RC3](docs/rc6/Aidar-One-Time-Migration-Plan-v1.0-RC3.md) | Unchanged | |
| Migration mapping | [Mapping RC1](docs/rc6/Aidar-Migration-Mapping-v1.0-RC1.csv) | [Mapping RC2](docs/rc9/Aidar-Migration-Mapping-v1.0-RC2.csv) | 1 |

Everything else in `docs/rc5`, `docs/rc6` and `docs/rc7`, including the PDF and ZIP files, is history. The RC8 baseline can be reproduced from commit `ede85bf8f26d721188772ea8c5f21d46859f93b4` of branch `docs/rc7-health-meetings-photos-wiki`. The name of that branch is historical: reading photo collections is not part of the scope. The `main` branch still holds an older design and is not a baseline.

## Limits that hold for every contributor

| Subject | Rule |
| --- | --- |
| Privacy | This repository is public. It holds synthetic data only. No real personal, family, medical or financial data, account identifiers, credentials, or PAA and OPH source files. |
| Cost | Free tiers of Cloudflare and Neon, and the ChatGPT and Claude subscriptions already held. No other paid service, no metered AI API. |
| Status | NOT_RUN, BLOCKED, FAILED or PASSED. A simulation, a real provider, an unattended run and a physical device are separate kinds of evidence. |
| Authority | A document, a passed test or a merge into the design branch does not authorize deployment, live data or a change to PAA or OPH. |

Licence: [Apache 2.0](LICENSE).

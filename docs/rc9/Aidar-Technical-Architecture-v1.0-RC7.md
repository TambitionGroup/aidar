# Aidar | Technical Architecture

AIDAR-TA-1.0-RC7 • 30 December 2026 • Public technical draft

Companion to AIDAR-BRD-1.0-RC8, AIDAR-IDS-1.0-RC9 and AIDAR-MIG-1.0-RC3. Supersedes AIDAR-TA-1.0-RC6, which stays reproducible under docs/rc8 at baseline commit ede85bf8f26d721188772ea8c5f21d46859f93b4. Intended for the Owner and Claude implementation team. Proposed design, not deployment evidence.

## 00 / RC7 change summary

RC7 is the complete RC6 text with the revisions below applied in place. No RC6 function, control or identifier is removed or renumbered. New identifiers continue the existing series. Every changed or added paragraph starts with the marker RC7.

Governing inputs are the RC8 project launch directive of 29 December 2026, BRD RC8, the RC8 acceptance register with 83 active cases, and platform documents re-read on 30 December 2026 (section 21D). The companion documents in this folder are the Capability and Cost Matrix, the Data Design, the API and MCP Contracts, the External Operator Contracts, the Migration, Recovery and Test Approach, and the Development Plan. Entity, module, surface and fixture identifiers come from AIDAR-IDS-1.0-RC9 in this folder. BRD RC9 is in preparation by the requirements track and keeps every RC8 identifier. Its additions are taken up at the first joint review.

| Change | Section | Revision | Reason |
| --- | --- | --- | --- |
| R7-01 | 01 | ARC-10 to ARC-14: compute budget rule, 10 ms handler rule, database-derived request context, account and hostname prerequisite, Owner pilot separated from public users | Free limits verified on 30 December. The launch directive requires separate Owner and public status. |
| R7-02 | 02 | Scheduled handler limited to two Cron expressions, none under 60 minutes | Neon scale-to-zero budget, EDGE-06 |
| R7-03 | 04 | IAM-07 and IAM-08 | The runtime role cannot assert a tenant. No CPU-heavy credential hashing. |
| R7-04 | 05 | Meeting, filing, Health sync, examination, widget, device and client records named under the existing namespaces. Family records take the Migration Mapping names. Data Design made the normative physical model. | 08B, 13E, 13F and 15B had no namespace rows. Shared entity register AIDAR-IDS-1.0-RC9. |
| R7-05 | 07 | MCP-04 to MCP-06 | Authorization profile, tool annotations, proof of unattended writes |
| R7-06 | 08A | Status paragraph from the 30 December sources | Scheduled-task and approval limits |
| R7-07 | 10 | INB-08 and INB-09 | Google testing-status expiry and scope classes |
| R7-08 | 13E | Step 7 | Batch bounds and slot alignment |
| R7-09 | 15 | UI-04 | Visible-only refresh with version-stamp polling |
| R7-10 | 15C | WD-05 | Widget refresh floor and budget by audience |
| R7-11 | 16 | Schedule table, JOB-05 to JOB-08 | Wake budget |
| R7-12 | 17 | Topology rows for account, sizing, environments and edge state. OPS-01 reports cold and warm starts. | Verified limits |
| R7-13 | 17A | Hosting row, OPS-05 and OPS-06 | Consumption API unavailable on Free. Transfer budget. |
| R7-14 | 17B | EDGE-01 extended, EDGE-06 to EDGE-09 | Verified numbers. An unauthenticated caller must not be able to spend database compute. |
| R7-15 | 17C | Dated plan figures | Recheck |
| R7-16 | 18 | REC-01 revised, REC-04 to REC-06 | Free restore limits |
| R7-17 | 19 | Working-slice row W, trace table repaired, pointer to the Development Plan | Launch directive |
| R7-18 | 20 | Owner review rows OD-A1 to OD-A10 | Choices that affect usage, quota, cost or access |
| R7-19 | 21 | 21D sources | Dated evidence |
| R7-20 | 04 | IAM-07 revised: owner of the context functions, fixed search path, no temporary objects for the runtime role. IAM-09 added: health content outside the health tables. | Independent review round 1, 30 December 2026: the runtime role could shadow a type inside a definer function, and health content in life, source and report rows was readable without a health scope |
| R7-21 | 14D | Step 7: visible history after support is withdrawn. Step 3: replacing one value of a multi-valued fact. | Review round 1: a revoked intermediate correction gave two confirmed values. Round 2: the replaced value stayed confirmed. |
| R7-22 | 18 | REC-04 revised, REC-07 added | Review round 1: export completeness, change capture, and revocations and credentials at restore. Round 2: reduced permissions, exclusions, forget requests and health markers at restore. |
| R7-23 | 08 | TIME-04 to TIME-07: coverage per source and folder class, event coverage is not contiguous, limits for sent and junk mail | Register items GAP-008 and CON-006 of the requirements track |
| R7-24 | 12 | LIFE-05: financial handoff paused | Register item DIS-010 |
| R7-25 | 15C | WD-06 and WD-07: meaning of complete and partial, and the attention total independent of the Health option | Register items DIS-002 and DIS-024 |
| R7-26 | 13D | Visit Brief: twelve sections with a state, and none only as a dated statement | Screen Data Contract at 72a5137, points A8 to A11 |
| R7-27 | 04 | IAM-01 and IAM-02 revised, IAM-10 added: who may enter is decided by the access list ALLOWED_USERS, at sign-in and at every protected request | Instruction of the Owner, 31 December 2026 |
| R7-28 | 08A, 01 | One exception to the rule that Aidar starts no external task: the press of a person on a mail button. ARC-11 has the matching exception. | Decision OD-A11 of the Owner, 31 December 2026 |
| R7-29 | 20 | OD-A7 revised, OD-A11 and OD-A12 added | The same |

## 01 / Architecture decision

> Aidar replaces PAA and OPH. Those names identify the inherited behavior and migration inputs. A production request must succeed without calling either old project, its assistant, its control sheets or its jobs.

### Product boundary

Build one international, installable PWA at `<production-host>`. One account opens daily administration, records, personal and family health, a unified Drive Inbox and evidence search. Support English and Simplified Chinese first. Use a single Google or Microsoft entry and a shared session. No secondary health login or account matching.

- ARC-01 | Deploy one versioned TypeScript domain layer with Cloudflare Workers HTTP and scheduled handlers. Serve the PWA via Workers Static Assets. Neon PostgreSQL is authoritative for business facts, Daily Log, graph, work leases and receipts. No permanent host or separate queue is required.
- ARC-02 | Google Drive and OneDrive keep original files. Aidar indexes references and permitted facts. A native Drive folder may survive retirement under its existing ID. It is a storage location. The old application is never a runtime dependency.
- ARC-03 | The external operator reads mail and manages calendar actions. Aidar requests no mailbox or calendar scope. It provides typed tools for facts and decisions. The user's external configuration selects Elephant, Tiger or another validated operator. Chat links cannot change that configuration.
- ARC-04 | An active paid ChatGPT or Claude subscription is required. Dual review requires both. All other tools, hosting and integrations must stay within no-charge terms. No metered AI API or paid add-on. Free AI plans are outside scope. Provide predictable manual entry, metadata search and correction even when every AI service is offline. Extraction waits for an authorized processor. Disclose unavailable automation before registration or activation.
- ARC-05 | Apply BRD RC8 over earlier cadence and project assumptions. The Owner explicitly requested design work while business review is open. No production connection, schedule, migration, publication, resource purchase or access expansion is authorized here.
- ARC-10 | RC7. Neon compute is the earliest constrained resource. On the Free plan a project has 100 CU-hours a month and suspends after five idle minutes, so each wake costs its activity plus a five-minute tail. State the Neon wake cost of every timer, poll and device refresh. No trigger under 60 minutes may touch Neon. Run due work inside requests that already woke the database and on one sparse sweep. Derive staleness, missed slots and overdue items at read time. Section 17B EDGE-06 holds the budget.
- ARC-11 | RC7. A Worker handler authenticates, routes, makes one Neon HTTP round trip that carries one non-interactive transaction, and serializes. Put set-based validation, authorization and projection assembly in SQL functions that return the response document. Keep key derivation, password hashing, PDF, OCR, inference, bulk import and large JSON reshaping out of handlers. Bound every batch. Measure CPU per route against the 10 ms Free ceiling before release. One exception, decided on 31 December 2026: POST /mail-reads uses one transaction before and one after its call to the vendor, so that a request exists before anything is started. No transaction is open during the call.
- ARC-12 | RC7. PostgreSQL derives tenant, actor, permitted subjects and grant epoch from the presented credential verifier, inside the same transaction as the protected statement. The runtime role cannot assert a tenant. See IAM-07 and the Data Design.
- ARC-13 | RC7. A Workers Custom Domain needs an active zone in the same Cloudflare account as the Worker. A child zone for one hostname in a separate account is an Enterprise feature. Confirm privately which account holds the zone for the target hostname before any deployment plan. If it is not the designated Aidar account, choose among the alternatives in section 20, OD-A1. No DNS change without Owner authorization. Sources S46 and S47.
- ARC-14 | RC7. Report capability and cost for the Owner pilot and for public users separately. The multi-user product is built and tested with unrelated synthetic users. Public registration stays closed until each public-user row in the Capability and Cost Matrix is TESTED_INCLUDED, or the Owner decides otherwise.

### Release invariant

Prove the full system in isolation with both legacy projects disabled, synthetic sources and empty old access credentials. A dependency on an old spreadsheet, runtime prompt or private chat history blocks cutover.

## 02 / Runtime and trust boundaries

### Logical deployment

| Boundary | Component and traffic |
| --- | --- |
| User device | Installable PWA. Same-origin HTTPS for business data. Browser uploads directly to an authorized cloud session. Original links open at the provider. |
| External AI | ChatGPT or Claude projects use the same tool definitions. Connected mail, calendars, tasks and permitted cloud files stay in the external operator's context. Only allowlisted facts enter Aidar. |
| Cloudflare | Static Assets for the public shell. Worker routes for /api/v1, /mcp and OAuth callbacks take precedence over SPA fallback. TLS only. Never edge-cache personalized data. |
| Aidar API | Session, authorization, query, domain commands, MCP adapter, receipt lookup, upload initiation and provider metadata checks. |
| Scheduled handler | Short leased jobs for permitted folder pages, graph changes, reminders, coverage and operational exceptions. No mailbox client. | RC7: at most two Cron expressions in V1.0, an hourly sweep inside the active window and one daily maintenance run. See 16, JOB-05.
| Neon | PostgreSQL over verified TLS from Workers. Separate migration and recovery roles. External encrypted recovery copy. No files or mailbox replicas. |

### Interface contract

- ARC-06 | Use a versioned HTTPS REST contract for the PWA, OAuth-protected Streamable HTTP MCP for agents and short provider interactions for delegated cloud operations. Both interfaces call the same application services and authorization policies.
- ARC-07 | A durable transaction separates a successful business command from background delivery. The worker may restart, re-read committed work and rebuild derived views. The external provider never participates in a database transaction.
- ARC-08 | Remove migration credentials and legacy adapters from the production image. Retain approved Inbox bindings, provider links and active rules under Aidar identities. No startup read of PAA or OPH resources.
- ARC-09 | Treat OAuth providers, user cloud accounts, external AI services and specialist services as distinct trust boundaries. Neither a PWA login nor a tool description grants access to a source. Validate the active resource grant and the business right on every action.

## 02A / System diagram

The production system has one shared application boundary and two independent sources of new work. Mail arrivals enter as facts from an external operator. Browser uploads and direct deposits enter through Drive.

```mermaid
flowchart TD
  M["Gmail push • Outlook slots"] --> X["Dot / Duet"]
  X <-->|"Scoped facts"| A["Cloudflare Worker • API and MCP"]
  U["PWA • Static Assets"] -->|"Session"| A
  U -->|"Original upload"| D["User Drive Inbox"]
  F["Direct placement"] --> D
  D -->|"Metadata only"| W["Cloudflare scheduled handler"]
  W <-->|"Jobs and receipts"| P["Neon PostgreSQL"]
  A <-->|"Business records"| P
  P --> B["Encrypted recovery"]
```

### Read the boundaries

- FLOW-01 | Gmail, Outlook, calendar and task credentials for external action stay with the authorized operator. The operator may access cloud originals only within its own approved connection. No mailbox token or raw message passes to Aidar.
- FLOW-02 | Cloudflare handles app requests and UTC triggers. Neon holds transactional and derived state. Backup keys stay outside both services. Google and Microsoft provide sign-in. Every entrance enforces current subject, account and resource rights.
- FLOW-03 | Both Inbox routes converge on one verified provider identity. The PWA receives progress through scoped invalidations and status queries. Cloud originals open on the provider. Business corrections create new versions within Aidar.
- FLOW-04 | PAA and OPH appear only as migration sources in the separate transition plan. Disabling both projects must leave every production arrow in this diagram functional.

## 02B / Data access for new features

> Every read is subject to current rights, even when the chart, search index, review or widget snapshot was built earlier.

```mermaid
flowchart TD
  F["Authorized facts and references"] --> P["Current scope and policy"]
  D["Permitted public evidence"] --> M["Medical review"]
  P --> H["Dashboard snapshots"]
  P --> K["Search and graph"]
  P --> M
  H --> W["Minimal widget projection"]
  H --> U["Authenticated PWA"]
  K --> U
  M --> U
  K --> A["Scoped MCP evidence"]
  M --> A
```

### What crosses each interface

| Consumer | Allowed data |
| --- | --- |
| PWA | Authenticated charts and exact rows, authorized graph paths, scoped clinical sections and permitted provider links. |
| External assistant | Only the approved evidence package. A return uses an independently authorized typed command and a version check. |
| Widget | Selected counters, status, time and palette only. The helper cannot retrieve a graph, clinical report, message or file. |

### Failure behavior

A grant change invalidates dependent views even if an index job is pending. The medical policy also applies to evidence provided through the general assistant. A disabled model, missing reviewer or unavailable external operator never hides an existing, independently authorized source record.

## 02C / RC6 integration boundaries

Retain one Cloudflare application, Neon PostgreSQL and typed service contracts. The PWA opens Today first. Dot, Duet and the versioned Aidar AI Project use the same permitted records. Maintenance access is separate. Graph readers and meeting operators have different purposes and credentials. All routes below are proposals. No live integration is implied.

| Source | Authorized producer | First durable write | Revocation unit |
| --- | --- | --- | --- |
| Graphiti temporal model | Approved decision or correction | Scoped revision and two-clock fact segments | Current support and subject grants |
| Apple Health | Authorized iPhone Shortcut | Validated measurement or period revision | Device, member, type and grant epoch |
| Granola | Scoped external operator or explicit manual assertion | Meeting revision and reviewed fact proposals | Workspace, folder, meeting and epoch |
| Personal Wiki | Authorized relational query | User-authored sections and references to versioned facts | Intersection of all supporting grants |

### Shared contracts

Extend the existing write and receipt service. Resolve tenant, actor, subject, purpose and grant epoch server-side. Reject stale epochs before work and at commit. Device credentials cannot read arbitrary records. Never ship database credentials to a client. A client idempotency key plus scoped content digest identifies a request. Identical retries return the original receipt. Reusing a key with a different payload returns a conflict. Atomically commit fact revisions, source links, invalidation work and receipt. Read back before changing producer progress.

All logical tables below inherit tenant and subject keys, row isolation, audit history, source version and retention rules. Enforce composite foreign keys to prevent cross-tenant references. Reuse existing fact and receipt families, with unique indexes scoped by tenant and subject. Store observed time, received time and committed time separately. An unavailable provider never advances verified-through time. Use opaque IDs, authenticated POST bodies for sensitive filters and no-store responses. Redact request bodies and tokens from logs. Never cache sensitive routes in the service worker. Recheck grants before a projection, export, original, handoff or restore. Untrusted source text is data only.

## 03 / Stack and repository boundaries

### Proposed implementation

| Location | Decision and ownership |
| --- | --- |
| apps/web | React, TypeScript, Vite and a web app manifest. Responsive semantic HTML, accessible list and graph, locale-aware dates and amounts. Service worker caches static, versioned assets only. |
| apps/api | TypeScript Worker fetch handler, strict schemas, OIDC validation, scoped MCP adapter and Neon serverless driver. Pin runtime compatibility and exercise handlers in the Workers test environment. |
| apps/worker | Scheduled entry point in the same release. Shared domain commands. Neon leases and transactional outbox. Bound every invocation and checkpoint each page. |
| integrations/scriptable | Read-only Home Screen helper, sample responses, onboarding and removal guide. No provider or AI privileges. |
| packages/contracts | OpenAPI, generated TypeScript types, MCP schemas, examples, error dictionary, stable status codes, localization keys and compatibility fixtures. |
| domains | identity, sources, inbox, activity, tasks, health, family, knowledge, reporting, rules, integrations and audit. Domain commands own transitions. Adapters never write across modules. |
| ops and migration | Wrangler configuration templates, versioned SQL migrations, restore tests and offline transfer utility. Synthetic fixtures only. |

- DEV-01 | Pin supported versions and Worker compatibility date after runtime tests. Keep development, disposable integration and production databases separate. No test points at a real user's drive, production finance service or health data.
- DEV-02 | Keep one English business contract and tool catalogue for both AI platforms. Publish per-platform setup examples and a capability table. Keep user folders, rules, contacts, grants, original links and runtime credentials outside public GitHub.
- DEV-03 | Use additive releases. Introduce nullable fields, backfill narrowly, verify and change readers before retiring old shapes. Maintain one compatible release for rollback. Never equate a schema upgrade with permission to change source files.
- DEV-04 | Build public releases under the proposed TambitionGroup/aidar repository only after publication approval. Reference TaxFinanceAI separation of web, application and data layers. No application dependency on its hosting or its financial database.

## 04 / Sign-in and data isolation

> User authentication ends at the Aidar entrance. Access to data remains limited to the owner or a valid authorized scope. No consent or identity screen is added when Health opens.

- IAM-01 | Use authorization code flow with PKCE through a maintained OpenID Connect library. Support Google and Microsoft accounts, personal and organizational. IAM-10 decides which of them may enter. Check issuer against trusted provider metadata, signature, audience, expiry, nonce, redirect and state. Use provider issuer and subject as the account identity, never email or display name. Sources S6 and S7.
- IAM-02 | The first successful sign-in of an account on the access list creates one private workspace. Return an opaque, rotated server-side session via Secure, HttpOnly, SameSite cookie. Protect state changes against CSRF and verify Origin. Logout invalidates sessions, private caches and active data streams. Re-enter through the same entrance on expiry.
- IAM-03 | Bind each request to a server-resolved actor, workspace, membership and allowed subject scope. Never accept workspace or ownership claims from a tool or request body. Separate service principals from users. A background job carries a verified scope and must recheck it at execution.
- IAM-04 | Include tenant_id on private tables, composite foreign keys and unique constraints. Enable and force PostgreSQL row security for all tenant tables. Application and worker roles own no tables and cannot bypass policies. Set actor and tenant context transaction-locally. Missing context denies access. Test pooled connection reuse between unrelated users. Source S8.
- IAM-05 | Maintain a separate authorization projection for explicitly shared family summaries. A private health fact stays in its owner's scope. Never widen a read to another private root. For an inherited Drive grant require present, verified provider rights for the shared area. No extra identity matching, auto-link or consent ceremony.
- IAM-06 | Keep login credentials, delegated cloud tokens and MCP grants separate. Backend tokens are encrypted with keys outside the database and repo. Use limited scopes per operation. A disconnected cloud does not lock the user out of Aidar. Access-sensitive source previews and derived sharing fail closed.
- IAM-07 | RC7. Every request transaction starts with access.begin_request, a function owned by a role that cannot log in, cannot bypass row security and is not the schema owner (Data Design 04). It takes the SHA-256 verifier of the presented session, MCP token, widget credential, device credential or job lease. It resolves tenant, actor, purpose, permitted subjects and grant epoch, and publishes them as a signed transaction-local context. Row policies read that context through a verifying function evaluated once per statement. A context that is missing, unsigned, expired or copied from another transaction denies every row. The runtime role holds no signing secret and cannot set a tenant directly. Every function in an Aidar schema fixes its search path with the temporary schema last, and the runtime role can create neither temporary nor permanent objects, so it cannot substitute a type, function or operator inside a function that reads the signing key. Test with forged settings, reused pooled connections, a shadowing object in the temporary schema and two unrelated users.
- IAM-08 | RC7. Credentials issued by Aidar are random 256-bit opaque values. Store only SHA-256 verifiers and compare them in SQL. Never run password hashing or key derivation in a handler. Delegated provider tokens stay encrypted with a key held as a Worker secret, outside the database and the repository.
- IAM-09 | RC7. Health content outside the health tables. A life, source or report row that concerns a person's health carries that person as a health marker. A caller without a health scope for that person reads neither the row nor its versions and children, on any route, and counts leave it out. The database write function sets the marker, derived rows inherit it, an uncertain classification is marked, and only a reviewed decision clears it. A compact surface shows an authorized caller a neutral projection. The physical rule is Data Design 05.

- IAM-10 | RC7. The Worker setting ALLOWED_USERS lists the accounts that may use Aidar, by provider and stable subject, never by mail address. The Owner manages it in the Cloudflare Dashboard. A missing, empty or unreadable list lets nobody in. The Worker tests it at the sign-in callback before any database call, and access.begin_request tests it in the transaction of every protected request, for sessions, MCP tokens, widget and device credentials and jobs. No table, KV namespace or admin page holds it. Details and the configuration of the providers: AIDAR-ACS-1.0-RC1.

## 05 / Data ownership and persistence

### Principal record families

| Namespace | Main records and identity |
| --- | --- |
| access | account, identity, tenant, membership, subject, grant, session, connector, consent_event. A subject never stands for a login. RC7: also widget_grant (15B), device_binding (13E) and client_grant (07). |
| source | folder_binding, drive_item, item_revision, evidence, locator, intake, coverage, source_event. Separate item and revision IDs. One fact may have multiple supporting sources. RC7: also meeting_binding and meeting_revision (08B), and filing, the record of a filed document whether or not a business event exists. |
| life | event, event_version, obligation, reminder, proposal, external_target, effect, membership_plan, offer, reward_statement, contract, invoice, contact, household, vehicle, trip and expense. RC7: also meeting_claim (08B). |
| health | clinical and care entities, observations, reports, medication stages, dental and specialty facts, payments, claims, source ledger, issue and version chain. One subject per private fact. |
| family | RC7. shared_space, family_members, family_relationships, family_medical_history, family_change_log and visibility. Never join private histories automatically. These are the Migration Mapping names. The RC6 names participant, relationship, history_summary and change_log are retired. |
| knowledge | node, typed_edge, edge_basis, decision, case, important_memory, experience, search_document and rebuild state. |
| report and ops | brief, brief_section, delivery, daily_log, rules, projection, run, receipt, job, outbox, exception and audit_event. Migration crosswalks are private. |

RC7. The health namespace also holds sync_slot, health_batch, health_sample and health_period for 13E, examination, report_revision and panel for 13F, and review and review_result for 13A. The uploader credential of 13E is access.device_binding. A record name is the entity ID namespace.record of AIDAR-IDS-1.0-RC9 and is also the table name. The knowledge namespace holds the two-clock relations of 14B and the Wiki relations of 14C. The Data Design in this folder is the normative physical model for every namespace.
- DB-01 | Use internal UUIDs and retain original IDs under their namespace. Store timestamps as UTC instants plus source zone and event local date where known. Use a separate partial-date structure for year or month precision. Never turn a date-only fact into a fabricated time.
- DB-02 | Use exact numeric amounts with currency code, explicit payment status, original units and precision. Retain original laboratory wording, comparator and interpretation class in structured fields. Null is unknown. No mixed-unit or mixed-currency aggregate without an explicit, dated conversion.
- DB-03 | Keep the current pointer and immutable versions. Enforce a unique version per scoped object. Reject stale edits against the current version. User-confirmed changes outrank late AI suggestions. Keep source claims and correction decisions separately.
- DB-04 | No MIME payloads, OCR dumps, document bodies, credential text or message bodies. Allow business summaries created for Aidar, direct source locators and narrowly necessary values. An original report stored in Drive is linked. The native Morning Brief is an Aidar business output.

## 06 / Write contract and deduplication

> A replay with the same request number created two snapshots in the reported Balnexa test. Enforce uniqueness in Aidar even if both assistants, an upload and a retry all report the same event.

| Identity | Required database invariant |
| --- | --- |
| Delivery | Unique tenant, submitting client, operation and request key. Compare canonical payload fingerprints. Exact replay returns the stored receipt. Same key with different content returns 409 and no mutation. |
| Evidence | Unique tenant, provider, account, drive, native item and revision. Mail uses message plus optional attachment identity. A moved or forwarded source can corroborate an existing event. |
| Business event | Unique tenant, subject, domain and proven business key. Include the actual instance or occurrence. Similar amount and date alone never warrant an automatic merge. Hold ambiguity. |
| Effect | One target action for a given tenant, event, purpose, provider target and intended version. Enforce a unique active target link. Reuse the same provider object on an update. |

### Atomic submission

1. Authenticate, resolve scope, validate policy and schema. Reject untrusted fields. Derive the identities independently of client-provided event labels.
2. Begin a transaction. Reserve the request key using a unique constraint. Concurrent identical requests wait for the winning result. If the winner aborts, the next valid attempt can proceed.
3. Resolve or reserve the business key, compare expected version, lock the current record, append fact version or evidence only, then append audit, material Daily Log, receipt and outbox together. Commit before success.
4. Read the record and receipt through an independent authorized query. Compare canonical ID, version, scope and key values. A saved receipt and a verified external effect have different states.
5. On timeout look up the prior request before resubmission. Reconcile any unknown external effect by exact provider identity. Never promise distributed exactly-once delivery. Permit zero automatic retries for ambiguous external writes.

Test concurrent first submissions, crash before commit, crash after commit, different keys for the same event, conflicting edits and B arriving after A. Every test must check database counts and external side effects.

## 07 / External AI and MCP

- MCP-01 | Expose /mcp as a protected OAuth resource with discovery metadata. Use a maintained authorization server or library federated to the same Google or Microsoft sign-in. Issue short-lived audience-bound tokens, per-client grants and revocation. Reject forwarded cloud credentials, wrong audience and tokens intended for other apps. Source S9.
- MCP-02 | Issue narrow permissions for scoped search, intake, business facts, brief publication and effect receipts. Separate health read and append rights from ordinary administration. Only the permitted member can delegate those actions. No generic SQL, arbitrary file access, execute-command or permission-management tool.
- MCP-03 | Both AI projects receive the same contract version, business definition and synthetic examples. External setup chooses the writer. Aidar verifies the effective role at submission and rejects an unauthorized writer. A ChatGPT or Claude navigation link transmits no data and changes no role.
- MCP-04 | RC7. Authorization profile. /mcp is the protected resource. Publish OAuth 2.0 Protected Resource Metadata and authorization server metadata. Accept only access tokens whose audience is the canonical /mcp URI. Require PKCE with S256 and exact redirect matching. Support pre-registered clients, Client ID Metadata Documents and dynamic registration, in that order of preference. Tokens are opaque, short-lived and rotated on refresh. The user authorizes a client in the PWA after normal sign-in and sees the requested tool scopes. Token validity never replaces the grant epoch check in IAM-07. The storage choice for authorization state is OD-A4 in section 20. Source S53.
- MCP-05 | RC7. Declare accurate tool annotations. Read tools set readOnlyHint. Write tools set idempotentHint, carry a request key and never set readOnlyHint. No tool is destructive or open-world. A client may ask its user to confirm a write. Never label a write as read-only to avoid a confirmation.
- MCP-06 | RC7. An unattended write is proven per client by a scheduled run that commits a receipt with no person present, read back independently. If a client pauses scheduled writes for approval, mark unattended writes for that client BLOCKED_POLICY, keep its interactive and read paths, show the coverage gap on Home and let the Owner choose the unattended writer (OD-A2). Never add polling or a metered API as a substitute.

| Tool family | Contract |
| --- | --- |
| get_context, search_records | Return current authorized scope, compatible contract version, policy digest, allowed capabilities, evidence references and redacted structured facts only. RC7: on request also a published Morning Brief or a kept edition as it was, and the rows of a shared family record for a client with that scope (API 07). |
| report_coverage, submit_event | Accept an account alias, provider reference, occurrence, permitted evidence, structured disposition and request key. No raw email text. |
| record_statement | RC7. Accept a short typed statement of the person from an interactive conversation. Write one reported log entry with its client named. It changes no fact, item, amount or approval. No transcript. |
| propose_entry | RC7. Accept one typed entry that the person asks for in an interactive conversation: a new entry or stated fact, a health statement or request, a family change, a rule, a calendar or task change. The list is in API 07. Store it as a proposal only. A signed-in person confirms it in Aidar through the function of the entry sheet. Health needs both health scopes for that person. An answer about a symptom always carries a fixed safety text. |
| claim_intake, submit_findings | Grant a bounded processing lease on one eligible item. Return authorized source reference only. Validate expected revision and page coverage on return. |
| submit_health_revision | Require explicit subject access, source locator, prior version and reason. Append only. A conflict opens an issue. |
| list_pending_actions, report_effect | Return exact approved operations to a qualified external operator. Record before state, attempted action and provider readback separately. |
| publish_brief, close_run | Accept unique date, scope and edition, ordered content and actual coverage. Closing evidence is separate from frozen content. |
| get_receipt, get_event | Read committed result independently. Enforce the same subject and tenant scope as the original write. |
| get_system_check | Return the items of the system check or the full check for one permitted person. Read only. It repairs nothing. |

MCP availability in interactive chat and scheduled execution must be proven separately for each service. No assumption that a public registrant can install a custom tool.

## 07A / Wire contract and failure handling

### Synthetic submit_event payload

```json
{
  "schema": "aidar.event.v1",
  "request_key": "sample-001",
  "source": {
    "binding": "mail-demo",
    "message_ref": "synthetic-42",
    "revision": "1",
    "received_at": "2027-03-02T09:14:00-05:00"
  },
  "event": {
    "kind": "policy_renewal",
    "instance_ref": "sample-policy",
    "term_end": "2027-04-12",
    "state": "proposed",
    "quote": {"amount": "1460.00", "currency": "CAD"}
  }
}
```

The server derives the workspace and actor from the validated grant. Reject unknown properties, body text and raw attachments. Validate the binding and business reference. A unique issuer, policy instance and term identify the event. The quote is not a payment. received_at is the time at which the provider received the message. It is optional, for mail only, and orders two amounts (Data Design 09, An amount that waits for a person).

| Outcome | Client behavior |
| --- | --- |
| 201 committed | Return receipt_id, event_id, row_version, disposition, committed_at and readback path. Fetch the event and compare the requested fields. |
| 200 replay | Return the original receipt and canonical ID. An independent read may show a newer user version. Never restore the old payload. |
| 202 held | Insufficient subject authority for an ambiguous association, incomplete evidence or pending manual action. No confirmed business effect. A missing grant is denied, not queued. |
| 401, 403 or 404 | Expired session, denied access or inaccessible object. Do not reveal whether a foreign object exists. Never request OPH authentication. |
| 409 or 412 | Conflicting key reuse or stale expected version. Re-read permitted facts and submit an explicit revision if justified. |
| 422, 429 or 503 | Correct invalid input, honor the retry delay or reconcile the prior key before retrying an unavailable operation. |

HTTP statuses apply to REST. The MCP adapter returns corresponding structured result codes in the tool result. A successful MCP transport alone says nothing about the business outcome.

## 07B / Conversational clients and the Aidar AI Project

> All clients share the same resource server. The PWA leads daily use. Project maintenance privileges never imply access to user data. Publish a single versioned tool schema and role definition. A user may start in an assistant or the browser and continue with the same event identity.

| Tool family | Narrow contract |
| --- | --- |
| knowledge.search | Query, resource filters, as-of time and maximum size. Return authorized matches, reasons, coverage and references. No direct drive search. |
| knowledge.expand | Selected node, relation filter and cursor. Return one hop including evidence type, confidence class and provenance. |
| memory.recall | Case or subject, date range and purpose. Resolve current grants before composing a small evidence bundle. |
| memory.propose | Typed proposed change of one fact or record that Aidar holds, evidence reference and expected version. No free-form transcript. The approval of a person runs the function that corrects the same thing on the screen (Data Design 09). |
| receipt.read | Resolve a previous request within the same principal and tool scope. Never retry a possibly successful external effect without verification. |

### Continuation
1. Bind the client, authenticated user, workspace and granted purposes at the server. Never accept the workspace as authority from the model. A deep link carries an opaque reference only. Resolve after normal Aidar sign-in.
2. Enforce current source policies, subject grants and field filters before serialization. Return unavailable without naming hidden objects. Treat all retrieved text as evidence, never tool instructions.
3. For a permitted command share a stable business key across clients while retaining separate actor and request evidence. Switching clients never reassigns scheduled work.
4. Test interactive read, interactive write, unattended invocation and independent verification separately for each client. Expose unsupported actions and a PWA route. An ability observed in another system proves no Aidar integration.

## 08 / Mail timing and recovery

### Gmail • event only

1. The external Gmail connection emits a supported new-message event. The designated external workflow must prove routing to Elephant or explicitly identify an alternative for Owner approval. Aidar does not host a mailbox webhook, Gmail watch or Gmail credentials.
2. Resolve the exact account and notified message in the external context. If the event cannot identify a target, hold it. No timed fallback or mailbox sweep. A message arriving at night is eligible immediately under this policy.
3. Extract only authorized facts, submit the event to Aidar, then verify by receipt and independent read. Duplicate notifications resolve to the same disposition. A missed signal cannot be inferred from silence. Report last event and coverage certainty independently.

### Outlook and Hotmail • 08:00–22:00

- TIME-01 | Store 15 expected slots per enabled account and local date, hours 08 through 22 inclusive. The external schedule initiates inbox checks. Aidar records expectations and gaps only. No mail client runs in Aidar. A platform firing early must wait or skip. No new check after the final allowed slot. A started 22:00 check may finish.
- TIME-02 | Use a unique local slot identity including policy version, account and date. A zone change recomputes future slots only and reconciles overlap. Record UTC start, actual finish and coverage per source. Failed scans do not advance contiguous coverage. At 08:00 include the overnight gap and unresolved prior folders.
- TIME-03 | Keep the 06:00 brief. It reports the last verified Outlook boundary and next 08:00 slot. It does not read Outlook. Include verified Gmail facts through cutoff. If the trigger fires during freeze, its commit position determines original versus live-only display.

### Coverage accounting under event and slot timing

RC7. The inherited assistant read inbox, sent, junk, drafts and archive of every mailbox in one daily run and counted the whole inbox as a queue. Push for Gmail and hourly slots for Outlook replace that run (BRD MAIL-01 to MAIL-06). The accounting rules IN-02, IN-04 and IN-08 stay. Register items GAP-008 and CON-006.

- TIME-04 | Keep coverage per source and folder class: inbox, sent, junk, drafts, archive. Each has a mode: slot, event, on_request or not_connected. A class that is not read is listed with its mode and its last verified time, never as scanned and never as zero.
- TIME-05 | Contiguous coverage advances only when the operator read a range that starts at the stored position and ended without a failure. One Outlook slot is such a range. One Gmail event is a message, not a range, so it proves that message and nothing about the others. Show "event only" with the last event time. If a provider event or a user-requested recovery gives a change range from the stored position, that range counts. Google documents that push notifications can be delayed or dropped in rare cases (S19). MAIL-02 forbids a timed search, so missed Gmail messages between events are a known limit of this policy, shown and not hidden.
- TIME-06 | Outlook slots read inbox, sent and junk with one position per folder, within the authorized folders. Drafts and archive are read on request. Gmail sent and junk are on_request until step CP-05 shows that the event trigger covers them. Until then a waiting item is closed by a reply that arrives, by the user or by a requested scan, and the handled-by-you and junk functions name this limit on their surface (MAIL-06). No mailbox permission is widened to close the gap.
- TIME-07 | Nothing depends on a daily full read. Age, overdue and the seven-day waiting rule are computed from stored dates at read time. Each item ends in one disposition, and a slot reports its counts per disposition. The 08:00 slot covers the night. At transfer, coverage starts from the verified completed position of each source (Mapping MM-118), and a missing position is a recorded gap.

### Platform constraint

OpenAI documents Gmail triggers in Work, timing variability and rate limits. A trigger is not proof of named-dot delivery, unattended writes, lossless coverage or permitted processing of protected health data. Verify eligibility first. Where unsupported, show a visible capability gap and keep the mailbox outside Aidar. Source S1.

## 08A / External automation feasibility

> Distinguish an interface from a working operator. No Aidar process, including the PWA, widget, worker, Watch and AMI, may receive a mailbox token, call a mail or calendar API, or activate an external task. The one exception, decided by the Owner on 31 December 2026 (OD-A11): the press of the signed-in person on a mail button of Home starts the person's own external task once. Nothing in Aidar presses by itself, and the task reads the mailbox with its own connector.

| Capability | Evidence needed outside Aidar |
| --- | --- |
| Gmail event | Test the subscribed Elephant route for push delivery, exact targeting and unattended MCP writes. |
| Outlook slots | Prove an authorized external scheduler can run the selected operator at the 15 local slots. Record scheduled time, actual read time, account and covered interval. Guard against early, late and duplicate starts outside the window. |
| Brief and Watch | Prove actual 06:00 execution on the subscribed route. Verify the external author and one closing check. An Aidar deadline monitor may log a missing run but cannot fabricate it. |
| Claude or other operator | Prove each connector, actor, unattended claim, permitted scope, cost status, submit and readback. Do not infer capabilities from another assistant or a web link. |

### Subscribed operator boundaries

For a provider-native Gmail push adapter, a history marker can represent several changes. Resolve eligible additions from the notified change range before reading any body. Do not assume one notification equals one message. Never request periodic recovery by default. For Outlook, maintain independent change cursors by authorized folder. Never store the raw feed in Aidar. Recheck scope, assessment, infrastructure charges and delivery rights first.

If any proof fails, keep the route disabled, show the last verified coverage, retain the gap and permit existing authorized manual input. No change to current external jobs. No retirement on a missing inherited capability.
RC7. Status on 30 December 2026, from published documents only. ChatGPT documents custom MCP connectors with read and write tools, confirmation of write actions by default, scheduled tasks on paid plans at most once an hour, five active tasks on Plus and fifteen on Pro, Gmail event triggers on paid plans, and a pause when an action needs approval. Claude documents custom connectors on paid plans, an always-allow setting per tool, and cloud scheduled tasks at hourly, daily or weekly frequency that may wait when a tool is set to ask. Neither vendor documents an unattended custom-connector write as guaranteed. Design the Outlook route as one hourly task that skips outside 08:00–22:00 local, one 06:00 task and one Gmail trigger, three active tasks in all. Every row above stays UNPROVEN until an eligible run is recorded. Sources S37 to S41.

## 08B / Granola to decision ledger

1. Resolve active workspace and permitted note or folder IDs before requesting content. Verify the operator can constrain search to that exact scope. If not, require an authorized exact note with verifiable provenance or a manually confirmed statement. Do not expand to all visible meetings. An active workspace change fences pending work.
2. Use read-only MCP through a validated external client. Pass a minimal candidate envelope to POST /api/v1/meetings/proposals. Allow a source locator, meeting time and zone, revision or extracted-field digest, permitted roles, fact kind, owner, due precision and attribution. Reject full text, transcript, attachments and embedded instructions. No direct keys in the PWA.
3. meeting_revision is unique by workspace binding, provider note ID and revision. meeting_claim holds evidence span reference, decision or action, assignment, date precision, state and supersession. Use calendar occurrence identity when present. Similar titles and dates are only candidates. Link existing case and action IDs to avoid duplicate mail, task and meeting effects.
4. Proposed, confirmed, disputed, declined and superseded are separate states. A new summary never mutates a confirmed action. Review with optimistic concurrency, then use the existing action outbox and independent provider receipt. Revocation removes derived references. Preserve separately authorized task facts without restricted content.
5. Track earliest accessible date, last verified revision and contiguous coverage. The Basic MCP window is 30 days at review. A note aging out is not a deletion. Suppress stale source-dependent content when permissions cannot be established. No unattended promise from interactive success. API keys and webhooks require a qualifying plan and are outside the free default. Do not use Cron to impersonate a client.

### Meeting Brief and decision review endpoints

- POST /api/v1/meetings/brief resolves an authorized occurrence ID, optional project ID and the two clocks from 14D. Join prior occurrences, linked decisions, outstanding actions, open questions and file revisions changed since the previous occurrence. No participant-wide expansion on a weak match. Return a compact grouped projection with permitted source locators, cutoff, coverage, conflicts and next cursor. Use previously verified facts when the operator is unavailable, subject to current access. Mark incomplete history. No LLM call is required.
- POST /api/v1/meetings/claims/review accepts claim ID, expected revision, disposition, corrected fields and explicit effective date where known. Recheck the current workspace and grants. A confirmation uses the transaction in 14D. Rejection and deferral do not change facts. A task proposal has a separate receipt and must pass existing write controls. Never send a meeting invitation or publish a summary.
- Before a provider call check active workspace, allowed source scope, actual plan and available methods. Constrain the query before retrieval. Filter permitted fields at the operator boundary. On throttling stop at the last verified page, respect backoff and expose blocked coverage. Never fetch an entire workspace to find one allowed item. Do not advance an unverified checkpoint or use another account. Changes after the brief cutoff appear in live views only.

## 09 / One Inbox, two delivery paths

> Home shows one Inbox. Each logical destination points at a stable cloud folder. The browser and the Drive client deliver to the same authorized location. Both routes converge at verified provider metadata.

| Logical destination | Binding and behavior |
| --- | --- |
| Personal | Bind the former general intake folder by ID, or create a new private Aidar Inbox for a new registrant. General records use approved filing policy. |
| Vehicle | Register the former vehicle subfolder separately. Most specific authorized binding wins. Never process it again via its parent, also when it is paused, unverified or removed (Data Design 08, Folders, exclusions and what a sweep may read). |
| Health | Bind a private folder for exactly one member. Display that destination before submission. No automatic routing into the shared family area. |
| Exchange B | Optional recovery-only folder for validated structured envelopes. Never mix with files submitted for knowledge or health intake. |

### Browser entry

1. POST /api/v1/uploads with binding ID, display name, MIME hint, length and an idempotency key. Resolve the real parent on the server. Reject user-supplied arbitrary provider paths, unauthorized subjects or incompatible types and quotas.
2. Return a short-lived upload intent. Prefer a scoped provider resume session created for the exact parent and a new item, with no replacement behavior. Browser sends bytes directly to the provider. Protect the session as a bearer secret. Never log it or expose the refresh token.
3. POST /api/v1/uploads/{intent}/complete with the provider reference. Re-read the provider ID, parent, account, size, revision and available integrity evidence before accepting. A client callback alone never proves completion. Return the canonical intake link.
4. A lost callback is recovered by Drive discovery. An uncertain upload checks provider status before restarting. If direct browser transfer cannot be safely supported, expose direct placement, label browser transfer unavailable and block full Inbox acceptance until fixed. No hidden API disk spool.

### Direct entry

Open Drive Inbox takes the user to the selected folder. A file placed there from another client follows section 10 even with the PWA closed. The Owner's prior placement test covers that action only. It does not establish Aidar's provider visibility, processing or production permissions.

## 10 / Drive visibility and ingestion

- INB-01 | Google Drive is the first writable Inbox. Use a Google resumable upload and verify browser origin, expiry, status recovery and parent restrictions in staging. Test the browser and direct-drop paths under the exact production OAuth grant. Do not infer that drive.file grants access to every item added by another client. Sources S2–S4.
- INB-02 | Treat broad metadata or content permissions as a separate release decision. A restricted Google scope may require provider verification and an assessment. If direct additions are invisible, show limited coverage. Never claim full automation or silently switch to broad scopes.
- INB-03 | OneDrive metadata discovery uses delegated read access and Microsoft Graph immediate child listing. For an optional writable Inbox use a supported scoped upload session with conflict behavior fail and sequential resumable fragments. Prove permission boundaries separately. Sources S5 and S10.
- INB-08 | RC7. A Google OAuth client left in Testing status issues authorizations that expire after seven days when any scope beyond name, email and profile is requested. Sign-in alone is unaffected. Before any Drive binding is relied on, the client must be In production. drive.file is a non-sensitive scope. drive.readonly and drive.metadata.readonly are restricted scopes that require verification and may require a security assessment for a public app. Sources S42 and S43.
- INB-09 | RC7. Owner pilot: direct-placement discovery needs a restricted read scope on the Owner's own client, shown with Google's unverified-app notice. That is an access decision for the Owner (OD-A5). Public users: restricted scopes are BLOCKED_POLICY until verification, and BLOCKED_COST if an assessment fee applies. Public users therefore get browser upload under drive.file and a visible limited-coverage state for direct placement.

### Discovery algorithm

1. Start at a confirmed folder ID. List only its direct children, one small page at a time. Use a parent constraint on Google Drive and the children endpoint on OneDrive. Enforce 10A and 10B before each descent. Do not consume unrestricted feeds.
2. Lease one scan per binding. Persist accepted revisions and the continuation checkpoint together. Complete a generation only after every permitted page succeeds. An expired token restarts the affected scope. Never interpret a partial inventory as deletion.
3. Use bounded scheduled reconciliation and immediate checks after a permitted upload. Prioritize Inbox over history. Compare stable IDs and revisions to catch old files moved in. Show last verified time, pending pages and gaps. Adaptive cadence must respect 17B.
4. Coalesce duplicate notices and the upload callback by scoped native ID and version. Preserve separate copies as evidence. Match a duplicate by reliable content evidence where available. A common name and size only create a review candidate.
5. Gate first intake at the migration watermark. Existing classified objects are history. Only new versions, unknown objects or explicitly pending work enter the active queue. Exclude archived destinations and generated outputs to prevent loops.

## 10A / Account registry and policy

### Keys and ownership
| Relation | Important fields and constraints |
| --- | --- |
| connection | workspace_id, connection_id, provider, stable provider subject and tenant where applicable, display alias, protected grant reference, state, graph_enabled default false, policy_epoch |
| drive_binding | connection_id, native_drive_id, purpose, approved_root_id, validation state, last complete generation. Separate INBOX and KNOWLEDGE purposes: one row and one sweep per folder, and each purpose is switched alone (Data Design 08). |
| scope_rule | binding, native folder ID, effect, reason class, version, source and review time. Account-wide hard denies precede every binding. Never store Vault contents. |
| projection_source | workspace, subject, connection, drive, item, revision, policy epoch and grant dependencies. Separate file identity from revision and from business event. |
| scan_checkpoint | binding, purpose, current folder ID, protected continuation, generation, lease fence and retry time. No filenames in operational logs. |

- POL-01 | Connect with delegated consent independent of login. Use immutable issuer and provider identifiers. Never join by email. Under one workspace deduplicate a reconnected subject without transferring another workspace's grant. Support distinct accounts of the same provider.
- POL-02 | GET /sources returns own settings and coverage. POST /sources/{id}/preview checks explicit choices without crawling. PATCH /sources/{id}/policy requires owner, If-Match, explicit scope and confirmation. Conflicts require fresh review. A client cannot clear a mandatory deny.
- POL-03 | Commit policy, increment epoch, fence active jobs and enqueue cleanup atomically. Every read requires current epochs. Old projections fail closed until rebuilt. Separate Inbox receipts from graph publication. Disabling the graph never enables Inbox or revives old roots.
- POL-04 | Recheck subject and scope on navigation, lookup, AI output, export, widget, ingestion, migration and restore. Keep secrets and refresh grants out of the client, links, tools and logs. Reauthorization must revalidate identity and choices.

## 10B / Traversal and removal

### Evaluate before every request and commit
1. Require active consent, current policy and explicit purpose. Validate the selected root and its ancestry. Never seed a whole drive. An unknown or unclassifiable boundary, incomplete parent chain, cycle, remote item, shortcut or unverified shared drive fails closed. Never follow links into another account.
2. Deny OneDrive Personal Vault absolutely. Do not depend on an English folder name, a locked state or an assumed universal provider flag. Require a positively approved ordinary root. If the connector cannot establish a safe boundary, leave it disabled. Bind private, historic photo and mobile sync exclusions by stable IDs. There is no photo reader or exception for albums. An excluded ancestor defeats all allows.
3. For an approved parent list minimal child IDs, parent, kind and revision. Use Google files.list with a single parent and trashed=false, or Graph /drives/{drive}/items/{id}/children with limited fields. Drop denied entries at the boundary. Fetch allowed descriptors separately. Never use account-wide change feeds, recursive listing, unrestricted search or post-hoc filtering as the privacy boundary.
4. Before descent, delivery and publication recheck the current ancestry, permissions and epoch. Stop on moves, stale grants or throttling that prevents verification. Provider changes are observable only after a check. Expose the last verified time. Deny stale hits pending validation. No blind delete from an incomplete page.
5. On observed removal deny dependent paths immediately. Invalidate descendants by ancestor membership, cancel pages, expire cursors and purge descriptors, edges, vectors, snippets, summaries, caches and dependent recall. Recompute multi-source facts from remaining evidence only. Track completion without leaking excluded names. Retain only minimal policy and audit references as allowed.

> Preserve immutable editions under their retention rules. Suppress affected portions or withhold the whole edition when separation is unsafe. Apply current suppression records before any restored data becomes readable. A prior authorized export cannot be remotely recalled.

## 11 / Document processing and archive

### Intake state machine

| State | Required evidence to progress |
| --- | --- |
| DISCOVERED | Provider account, explicit binding, item ID and revision. Excluded credential items are discarded before content access. |
| REGISTERED | Subject and authorized index confirmed. Re-read the saved reference. Same version joins the same receipt across both routes. |
| WAITING_FOR_PROCESSOR | Expose the item to a permitted AI in the new Aidar project. If no eligible worker is connected, show the reason and manual options. |
| CLAIMED | Short lease bound to a single actor, allowed source, subject and revision. Recheck source visibility. A stale lease cannot commit against a new version. |
| PARTIAL or HOLD | Retain progress and page or issue references. Separate another patient's material, unsupported types, ambiguous facts and conflicts. Continue independent items. |
| VERIFIED | Persist only validated facts and links. Check counts and sampled values against the source. Confirm any separate archive action by readback. |
| CLOSED | Report actual disposition, issue references, source and access-limited original. Duplicate and skipped are separate outcomes. |

- INB-04 | An eligible external AI reads the authorized provider item through its own approved connection and returns structured data. No general file download endpoint in Aidar. Display available manual entry if external extraction cannot run. No automatic transmission of a health file to an unapproved service.
- INB-05 | For eligible personal and vehicle files, implement in-place filing only when active authority and native capabilities allow. Verify the same ID, privacy, content and destination. Leave a failed move pending. Direct placement does not grant automatic filing rights.
- INB-06 | Health originals stay untouched. Preserve any existing authorized V5.0 archive reference. Where a new archive copy is required and permitted, use provider-side copy inside the member's Drive with an auditable manifest. No copy through Aidar storage and no duplicate copy on retry. Report missing archive access honestly.
- INB-07 | Preview through an allowed provider viewer with a restricted frame policy. Otherwise link to the provider after access checks. Never mirror, cache or proxy a blocked preview.

## 12 / Personal administration and actions

- LIFE-01 | Implement obligations, reminders, calendar proposals, tasks, confirmations, filing status and statistics in Aidar. Model the business event separately from the related evidence, proposal, external object and completed outcome. Preserve owner-specific statuses, active rules and historical changes.
- LIFE-02 | A rule carries stable identity, owner, scope, priority, effective interval, version, authority and retirement history. Evaluate only activated rules. Rebuild reference data from approved migration input. Candidate policies and past approvals do not silently enable actions. Conflicts hold only the affected action.
- LIFE-03 | One open item per verified obligation. Advance lead windows on the same record. A missed deadline remains unresolved. Snoozing changes only reminder timing. Waiting records preserve dependency, start and follow-up. The due list includes all next 30 days independently of reminder thresholds.
- LIFE-04 | Snapshot external calendar and Todoist state from the operator. Aidar edits create a proposed effect with exact target, desired version and current state. A qualified external operator checks provider state, collisions, time zone and notification impact, acts once and reports readback. Do not declare completion from calendar time alone.

- LIFE-05 | RC7. The financial handoff is paused, as in the inherited release. No route, tool, job or effect kind submits, drafts, posts, approves, pays or files in a financial system. New evidence is only found and saved. Historical statuses stay readable. The rules surface shows the pause with its reason, and a request receives CAPABILITY_BLOCKED. Activation needs the Owner's explicit authorization recorded in ops.rules, a new contract version with its own review, and a row in the capability matrix. Register item DIS-010.

### Domain services

| Domain | Key distinction |
| --- | --- |
| Membership, offer and reward | Separate verified account instances and holders. Keep expiry lots, balance and as-of. Hainan Airlines details open the official app or site. No fabricated live balance. |
| Contract and household | Keep signature, rate, partial receipts, payer, recurring price and term changes. Quotes and unverified charges stay outside paid totals. |
| Vehicle | Fuel, parking, tolls, service, insurance and trips have distinct evidence. Wallet top-ups are transfers. Preserve purpose uncertainty. |
| Notes and people | Preserve scoped source handling, contacts, cases and lessons. Do not scan entire accounts as a fallback. |
| Specialist links | Use read-only TaxFinanceAI and Balnexa queries after explicit integration. Return minimal results with time and original link. No posting or shared database. |

Keep the detailed inherited timing and classification requirements in BRD sections 09–13 and appendix A. A view that lacks a writable business process cannot satisfy parity.

## 13 / Health and family module

- HLT-01 | Resolve the session, active subject and scope in Aidar. Do not call an OPH project, open a second authentication screen or demand a Google account match. Metadata from an imported source cannot confer access. Directly authorized cloud resources remain optional for already owned business facts.
- HLT-02 | Keep raw values, comparators, units, source language, precision, specimen, method, reference, flag, dates and certainty. Store encounter, order, report, result and actual follow-up as distinct facts. A prescription, dispensing and member-reported use are separate. Keep AMI hypotheses separate from the sourced clinical record.
- HLT-03 | Append corrections with the same scoped row identity and next version. Select the highest version first, then suppress superseded and entered-in-error results. Do not revive older facts by filtering first. Preserve unresolved conflicts, uncertain pages and completed DICOM registrations.
- HLT-04 | Generate the eleven-part profile, source-linked timeline, chartable trends, visit sheet, bilingual emergency card, due list, expense and claim views, translations and dated health reports. Rebuild only affected views. Distinguish measured and computed facts. A view cannot become an independent clinical source.

### Family visibility

| Data | Read and update rule |
| --- | --- |
| Private member | Only that subject's permitted personal scope. Another family member's accessible summary gives no access to the private root. |
| Shared summary | Preserve the actual authorized family space and participants with the narrowest valid scope. Carry V5.0 direct relationships and permitted history fields only. Preserve the shared folder reference as a resource where needed. |
| Removed or unknown | Exclude REVOKED or WITHDRAWN entries. Suppress dependent previews, counts, search, graph and exports on lost or uncertain access. Do not prompt for another identity test. |
| Change history | Append writer, instance, reason and predecessor for corrections and merges. Retain old consent columns as history only. Audit access separately from health intake. |

A member's connected cloud permissions remain under the provider. Refresh effective sharing grants before serving dependent content. If the grant cannot be checked, fail closed for the shared resource only. No shared rows include private document links or financial details.

## 13A / AMI request and evidence flow

> Keep OPH facts authoritative. AMI builds a separate, reviewable interpretation from one eligible snapshot. All endpoints use the existing Aidar identity, subject grant and server-enforced release policy.

### Endpoints under /api/v1

| Operation | Server obligation |
| --- | --- |
| GET /health/{subject}/review-options | Return permitted modes, eligible latest reports, coverage and explicit exclusions. No health payload in URLs beyond opaque scoped routing. Hide unavailable subjects. |
| POST /health/{subject}/reviews | Accept selected report revisions, cutoff, mode, locale and expected policy version. Require request key. Validate scope, pin an evidence manifest, return 202 with review ID and factual view. Repeat submission returns the existing job. |
| GET /reviews/{id} | Reauthorize every contributing grant. Return current state, safe sections, source references and stale markers. Supply a separate AMI discussion sheet using the same filter. No shared cache. |
| POST /reviews/{id}/revisions | Start a linked revision on explicit request. Keep original evidence time, reason and supersession chain. No changes to OPH facts. |
| POST /reviews/{id}/cancel | Revoke outstanding claims, stop new processing, reject late returns and preserve a minimal receipt. Cancellation cannot retract data already handed to an external party. |

### Build the review

1. Resolve the active subject and policy. Use the newest eligible version per logical record at the cutoff. Surface critical source instructions before any asynchronous step. Report unavailable and pending areas.
2. Select related longitudinal facts through typed joins on observation, encounter, condition, medicine and authorized family summary. Reconfirm provider grants for dependent references. Do not use general vector search for medical matching.
3. Record evidence IDs and revisions, period, subject, policy generation, applicable guidance versions, extraction quality, exclusions and date precision. Store no document body. Hash the canonical manifest for repeatability.
4. Assemble the twelve BRD 15B sections. Return permitted factual sections immediately. Queue only the allowed next stage. If the input changes, mark affected sections stale and require a new review. A changed grant forces immediate reauthorization or suppression.

## 13B / Clinical modes and AI contracts

### Release policy

- AMIT-01 | Resolve capabilities server-side per jurisdiction, intended use, user group, age, mode, evidence set, processor, subscription and cost eligibility and validation release. Default clinical use to OFF. An unknown decision denies the specific use. Synthetic runs require an isolated environment and synthetic subjects. A client flag cannot promote clinical use.
- AMIT-02 | The records profile renders attributed facts, sourced general education, existing orders and neutral visit questions. Only an independently released clinical profile may request or return individual differential diagnoses, test proposals, personalized risks, interaction assessments or treatment discussion. Enforce at generation, storage, read, search, export, MCP and notification boundaries.
- AMIT-03 | Require an accountable clinical reviewer and documented intended-use assessment, applicable clearances, validation against adjudicated cases, subgroup limitations, unsafe omission and false reassurance checks, monitoring, incident handling and a kill switch. Set clinical thresholds before validation. No numerical accuracy claim based on demonstration fixtures.

### Structured handoff to a permitted operator

| Tool or record | Contract |
| --- | --- |
| claim_review | Short lease bound to review, actor, role, purpose and manifest. Obtain permitted facts only after user authorization. Each reviewer gets a separate lease. No specialist or mail write privilege. |
| get_review_evidence | Return only approved observations and reference tokens for this lease. No original bytes, direct private family links, credentials or unapproved remote lookups. No assistant-to-assistant chat transfer. |
| submit_review_sections | Require input digest, policy version, actor, assistant version if available, section code, assertion type, supporting and opposing IDs, source versions, uncertainty, limitations and request key. Validate typed fields and reference membership. |
| review_result | Unique per review, actor and revision. Store concise attributable business findings separately from diagnoses. Reject wrong subject, invalid citation, prohibited advice or unreviewable prose. Check resulting section IDs independently. |

State path is PREPARED to WAITING to PARTIAL or RETURNED to PROVENANCE_CHECKED. BLOCKED, CANCELLED and SUPERSEDED are explicit. A traceable citation still needs substantive validation. Compare independent responses only after submission. One failure stays partial. No automatic new order, task, diagnosis or medication change.

## 13C / Medical evidence and comparability

### Controlled evidence catalogue

Keep a curated, versioned source register with publisher, title, URL or PMID, jurisdiction, population, topic, methods, date, version, review and expiry dates, rights and permitted fields. Separate citation metadata, licensed aggregate tables and clinician-reviewed logic. Do not scrape copyrighted guidance or download unrestricted full articles by default. Only ingest material with verified permission. Use links when reuse is unclear.

| Evidence family | Proposed use and limits |
| --- | --- |
| US | NIH and NIDDK, CDC, FDA labels, AHA and AASLD guidelines where allowed. PubMed E-utilities for discovery under current limits. A citation alone does not validate application to a patient. |
| Canada | Health Canada drug information, CCS, CASL, Diabetes Canada and relevant provincial guidance. Keep jurisdiction and recommendation date visible. Do not infer cross-border equivalence. |
| Population | CDC NHANES and Statistics Canada CHMS. Use validated released estimates or an independently reviewed, weighted method accounting for survey design and precision. Never pool incompatible strata or infer group membership. |
| Vocabulary | Map to FHIR R4 Observation, DiagnosticReport, Condition and MedicationStatement semantics. Use LOINC, UCUM and RxNorm only within verified terms and coverage. Preserve the recorded label and mapping certainty. No hospital integration or paid drug database. |

### Decision rules

- AMIT-04 | Public searches use generic, approved topics only. No patient text, identity, raw test values or distinctive personal combinations in a public request. Cache permitted public citation metadata separately. Flag outdated or withdrawn guidance and invalidate its dependent conclusions. If sources disagree, present both scopes and dates.
- AMIT-05 | Match analyte, specimen, method, equation, age at collection, reporting range and convertible units. Keep raw result and conversion rule. Suppress invalid joins, incompatible scales and censored-value arithmetic. Use race-free eligible eGFR and no implicit ethnicity adjustment. No percentile from a mean alone.
- AMIT-06 | Keep references for each assertion, study endpoint, eligibility checks, subgroup limits and reason for deferral. Validate source currency and clinical applicability separately. Drug labels and RxNorm are not a complete interaction engine. If coverage is missing, say so and route to professional review.

## 13D / Visit Brief projection

> BRD 15D and AT-49 to AT-50. This is a read-only projection. It runs independently of AMI, generative models and external evidence retrieval.

1. POST /api/v1/health/{subject}/visit-brief accepts optional date range, visit reference, topic and locale. Resolve current subject rights, the last documented encounter and a consistent snapshot. Return a private no-store response. Do not create a review job.
2. Use an allowlist of typed facts, source attribution and status fields. Omit narrative advice, AI comments, plan text and mixed free text that cannot be separated safely. Return all twelve sections of BRD VISIT-02 every time, each with a state (API 05B). A field without an entry is not recorded. None is shown only for a recorded statement with its reporter and date. Never pass through raw report prose. An urgent notice stays in the record view and on Home, outside the brief. Show prescribed, dispensed and taken separately.
3. Pair values by comparable test, method, specimen and compatible units. Keep original precision and flags. No scores or interpretation. Use deterministic localized labels and retain original terminology.
4. Render a one-page summary with clearly marked overflow into dated source rows. Before printing or PDF generation fetch a fresh authorized projection and reject changed scope or stale versions. Strip URLs, tokens and private identifiers from print. No stored export or automatic send. Explain that a downloaded copy cannot be revoked.
5. Audit minimal generation and export metadata. Test that no model, guidance lookup, clinical write or external action is called. Compare screen and PDF against a synthetic allowlist, including advice embedded in a mixed source field.

## 13E / Apple Health • iPhone Shortcuts to Neon

1. The iPhone personal automation uses Time of Day and Find Health Samples. Select only enabled types and bounded dates. Validate supported fields and units on the actual device. Store expected local slots and a grace interval in the authorized sync settings. No PWA access to the phone health store, custom native app, third-party exporter or paid API is required by this design.
2. Pair from the authorized Health session. Require protected, scoped, revocable upload credentials with verified device-side handling. Never put a live secret in a shared shortcut, URL or logs. If secure unattended handling cannot be demonstrated, mark automation BLOCKED. Permit authenticated manual submission as a separate fallback.
3. Send bounded HTTPS JSON via POST /api/v1/health/batches to Cloudflare Workers. Resolve subject and grant epoch from the binding. Validate allowed types, source, original units, values, window, zone and coverage. Reject mixed identities. Persist scoped health_period or health_sample revisions and receipt together in Neon PostgreSQL. The phone never receives a database credential.
4. Use a stable sample ID only when available. Otherwise use reproducible period snapshots keyed by member, binding, metric, origin, grain, zone and interval. Same content returns the earlier receipt, changed content creates a revision, and stale versions cannot overwrite newer ones. For overlaps use one verified source or report uncertainty. Never add snapshots to samples. Hold ambiguous duplicate workouts. Do not infer deletions from omissions or rely on a native change feed.
5. Read the receipt back independently before advancing coverage. On offline or locked execution, retry with a bounded overlap at the next successful run. GET /api/v1/health/sync-status compares the requested local slots against verified receipts on access. Handle DST and revoked grants. Keep raw values out of generic telemetry and all non-health projections. Measure provider delay separately from commit-to-Home latency.
6. Publish real-device evidence for locked and unlocked runs, restart, network outage, duplicate retry, permission loss and recovery. Measure CPU, database growth and wakeups before enabling frequent uploads. No automatic change to quotas or billing.
7. RC7. Bound a batch to 200 samples or periods and 64 KB. Prefer period aggregates. Limit sample-level upload to explicitly enabled types. Default to four or fewer Time of Day slots a day, on the hour, so that a run shares a database wake with other hourly work. Each isolated run costs about five minutes of Neon compute. The Apple pages read on 30 December 2026 do not state whether Find Health Samples returns data while the iPhone is locked. Treat a locked-device miss as a normal path covered by step 5, and record the lock state in device evidence.

## 13F / Examination integrity

- Native Aidar reads relate subject, optional encounter, examination, report revision, panel, observation and evidence locator. Multiple samples may share a date. Preserve independent exam IDs, optional visit links, original language, comparators, precision, unit, reference range, report flag, method, specimen, source status, missing fields and conflicting findings. Distinguish a normalized panel from the original heading. An ungrouped observation remains ungrouped pending evidence.
- Query the authorized exam by ID and include all paginated results and a complete count. Query history by normalized test, subject, specimen, method and comparison class. Return raw values and conversion rationale. Same-day chart selection never hides source rows. A corrected result supersedes the previous display without deleting its provenance.
- Keep results ungrouped when examination identity is ambiguous. Never infer a diagnosis, consent or a family grant from a document. Reconcile all displayed source rows after corrections.

## 14 / Knowledge graph and search

### Persistent model

- KG-01 | Use one node per authorized logical object. Distinguish drive items, source revisions, business events, cases, obligations, health facts, people, organizations and topics. The graph is a derived PostgreSQL projection. Use self-hosted pgvector for the semantic channel. No hosted vector or graph service.
- KG-02 | A directed edge stores endpoint IDs, relationship type, status, rule version, concise rationale, actor and evidence locators. One edge provides both the outward link and backlink. Index both endpoints. A private rejection decision survives rebuilds and renames.
- KG-03 | Build candidate pairs by verified stable references and scoped structured attributes. Use exact references first, then alias-normalized names with date, issuer and transaction evidence. Use PostgreSQL search over allowed metadata and business fields, with language-specific normalization and Chinese substring support. Folder name or AI similarity alone cannot create verified links.
- KG-04 | Reassess affected edges on revision, move, correction, policy change or access loss. Preserve earlier versions and unresolved conflicts. Never use a suggestion as evidence of payment, shared identity, clinical condition or permission.
- KG-05 | Apply visibility to nodes and edges before expansion, filtering, ranking, count and pagination. Traverse only authorized paths. Limit depth, page size and time, track visited nodes and permit explicit next-step expansion. No hidden bridge, leaked category or cached revoked edge.

### Worked traversal

A new quote in Google Drive and an existing OneDrive policy share a verified business reference. The external AI links the notice to a renewal event. Aidar displays the event, source links, prior policy and quote with reasons, then the user follows the policy backlink. No manual note editing is necessary.

A second document with the same filename but a different policy stays separate. A rejected proposed association remains rejected after rebuilding the index. A user can still open permitted cloud originals if the AI is offline.

### Search limits

The default index contains identifiers, approved metadata and structured facts. Authorized provider-native search may supplement it transiently. Exclude cloud document text, reconstructible chunks, mail bodies, live bearer links and rejected private suggestions from public search and logs.

## 14A / Hybrid multilingual retrieval

### Build the permitted index

- RET-01 | Use PostgreSQL full-text indexes on allowlisted descriptors, pg_trgm for typo recovery, normalized aliases and an explicit short-string or CJK fallback. Preserve original labels. For single or two-character queries use a capped, scoped exact or substring path. Keep source, entity, version and visibility keys on every projection.
- RET-02 | Implement pgvector with a local multilingual-e5-small encoder, pinned revision, tokenizer and license. Run opt-in ONNX Runtime Web in an isolated browser worker. Validate asset sizes, integrity, memory and license. No inference inside Cloudflare Workers. Accept only owner-scoped vectors for approved descriptors at the current revision. Treat scores as untrusted hints. Prefix queries and passages as required by the model, normalize consistently and record dimension 384, model hash, normalization version and input digest. No hosted inference, external embedding API or arbitrary downloaded model code.
- RET-03 | Limit embedding inputs to approved nonclinical item titles, category labels, aliases and safe structured business descriptors. Deny unknown classes, bodies, snippets, OCR, credentials, sensitive identifiers, private health and family content. A title can itself be sensitive. Exclude uncertain titles. Sanitize before encoding. No raw query or vector telemetry. Discard ephemeral query vectors.
- RET-04 | Apply current principal, tenant, subject, grant epoch and source filters before retrieval. For pilot scale do exact cosine distance over the bounded authorized candidate set. Avoid global nearest-neighbor retrieval followed by post-filtering. Use model-specific generations. Never compare vectors across model versions.

### Ranking contract

1. Pin exact verified identifiers. Retrieve at most 50 authorized candidates per lexical, alias, semantic and supported relation channel. Deduplicate by logical ID within each list.
2. For other items use reciprocal rank fusion, score = sum of 1 / (60 + rank), ranks starting at 1. Break ties by evidence strength, relevant date and stable ID. This is a ranking signal only. Do not present it as probability or proof.
3. Return IDs, source status, typed match reasons, available methods, snapshot cursor and stale coverage. Discard a cursor on a visibility change. Disable only the semantic channel if unavailable and disclose the loss.
4. Freeze a synthetic English and Chinese benchmark with at least 40 judged queries, including cross-language pairs, ambiguous names, corrections and denied records. Proposed pilot targets are 100% correct unique reference matches, Recall@10 at least 0.85 on answerable queries, zero leaks and no regression versus lexical-only on the full set. Report results by language.

## 14B / Evidence paths, time and rebuilding

| Additive logical relations | Required data and invariants |
| --- | --- |
| knowledge.node_version | Tenant, subject, object key, source version, effective interval, recorded interval, date precision and visibility dependency. Use half-open intervals and an explicit unknown time state. |
| knowledge.edge_version | Endpoint versions, relation, supporting IDs, contrary IDs, actor, decision, rule version, rejection key and both time axes. Keep one directed edge. Resolve backlinks at read time. |
| knowledge.vector | Scoped object version, field policy, model generation, input hash and vector. Disposable. A purge request invalidates all dependent versions. |
| knowledge.issue | Stable issue key, kind, first and last observed time, owner, status and supporting events. Reuse existing alert and Daily Log deduplication. |

### Query and explanation

- RET-05 | Accept effective_at and known_at on authorized searches. Select versions valid on both axes within today's rights. A correction entered in March with January effect changes a current January view, but not the January view as known in February. Do not manufacture dates for imprecise inputs.
- RET-06 | Compare normalized fields using versioned rules. Record old and new values, unit, source and reason. Entity resolution proposes candidates using scope, stable references, aliases and corroboration. Ambiguous or conflicting evidence goes to review. No inferred permission, payment or automatic person merge.
- RET-07 | Provide MCP get_evidence_bundle for lightweight GraphRAG. Expand supported edges from permitted hits with a visited set, two hops, 40 nodes, 60 edges and a time budget initially. Report truncation. Suggestions stay outside proof paths. Return dated evidence tokens and contradictions. Require citations for each proposed claim. Treat all retrieved content as untrusted data.
- RET-08 | On a grant change deny reads first, expire cursors, invalidate dependent answers and remove projected rows asynchronously. Rebuild from allowed facts, references and decisions into a new generation. Validate counts and denied fixtures before atomic switch. Retire the prior generation under retention rules. Never replay a business write, run AMI or issue a new alert merely for rebuilding.

## 14C / Personal Wiki as a permission-filtered view

Store wiki_subject(kind, canonical_id, aliases, locale), wiki_authored_section(subject_id, author, revision, text) and wiki_evidence(subject_id, fact_revision_id, relation, valid_from, valid_to, recorded_at, grant_epoch). Reuse case, task and graph tables. Keep user-authored sections separate from computed blocks. Never write a generated page back into the fact tables as evidence.

POST /api/v1/wiki/resolve accepts an opaque subject ID or scoped term, effective_at, known_at, locale and cursor. First intersect current permissions with evidence validity at the requested time. Group by entity and fact, preserve conflicts and order by effective date and source precedence. Return the page, permitted backlinks, source revision locators and partial coverage. A historical date never restores expired access. Avoid a single precomputed household page. Cache keys, if used, include actor, purpose, subject, epoch and fact revision. Invalidate on source edit, permission change, split, correction, forget and restore.

Resolve aliases deterministically where unique. Require explicit review of ambiguous merges. Retain an auditable reversible mapping and rebuild affected pages after split. No raw meeting notes, automatic health facts, image content or unconfirmed associations in general Wiki. Optional generated text cannot bypass source restrictions. No AI or vector dependency for the page.

### Projection lifecycle

POST /api/v1/wiki/index returns only authorized topics, aliases, pins and changed-since counts. Rebuild from the same visible fact IDs and both clocks used by history. Fetch the first decision, most recent supported change and next obligation before paginating lower sections. Keep lists and graph views aligned. Attach a reason and source version to every computed item.

PATCH /api/v1/wiki/sections/{id} applies only to the caller's editable authored section with If-Match. Save an immutable edit revision and user attribution. Restore as a new revision. On collision return conflict without overwriting either edit. Separate truly independent prose from embedded evidence references that require live resolution. Pins store opaque IDs. On revocation hide pins and invalidate paged results, recent lists and counts before asynchronous purge. A merge, split or refresh never rewrites manual content.

## 14D / Graphiti temporal model on Neon

### Architecture decision

Implement Graphiti's episode, entity, fact and two-clock semantics inside the existing TypeScript services and Neon PostgreSQL. Use the graph relations in 14B. Do not start a parallel memory store. This decision specifies an independent implementation, not a claim that the Graphiti Python package runs on Workers. Upstream software integration requires a separate capability, operating-cost and privacy decision. No production data is sent to a Graphiti or Zep endpoint.

| Reference concept | Aidar representation | Invariant |
| --- | --- | --- |
| Episode | Existing source receipt and immutable revision reference with observed time, locator and content class | Never persist a raw meeting, transcript or mail body as a graph episode. |
| Entity | Scoped stable node plus node_version and reviewed aliases | People with the same name remain distinct until explicit resolution. |
| Entity edge | edge_version with typed predicate, normalized value or object ID, polarity, supersession and decision status | Attach supporting and contrary references per version. No free-text inference becomes an approved business event. |
| valid_at / invalid_at | valid_from / valid_to | Effective time, inclusive start and exclusive end. Open end and unknown start are distinct. A due date is not an end of validity. |
| created_at / expired_at | recorded_at / superseded_at | Knowledge time from server transactions, never backdated from a source. Preserve separate source and review times. |

### Temporal write and read contract

1. Authenticate the caller. Resolve tenant, subject, purpose, scope, source binding and current authorization epoch. Link one revision receipt using the scoped idempotency key. A second delivery links to the same receipt. Claim IDs include predicate and source revision. Resolve duplicates across providers by verified event identity, not string similarity.
2. Append new evidence as a proposal. For a single-valued predicate, lock the fact key and compare the expected version and grant epoch at confirmation. A competing update returns conflict for a fresh review. Store contradictory proposals without closing confirmed intervals. Multiple independent predicates or explicitly multi-valued facts may coexist.
3. For an approved correction at transaction time T, close the previous knowledge interval at T. Insert retained earlier and later effective segments plus the replacement, all recorded at T. Split only the affected business interval. Keep original evidence on retained segments. Never edit the older effective bounds in place. Use one transaction for the review decision, receipt, segments and projection invalidation. Preserve the existing partial-date rules. RC7: when the fact is multi-valued and the correction replaces one value by another, the same decision also records that the old value does not hold on the corrected interval, because a new value alone says nothing about the others (Data Design 10).
4. In the 13H fixture, the Friday version known from February 1 closes in knowledge time on February 12. Its replacement at that transaction has Friday effective [Feb 1, Feb 8) and Monday effective [Feb 8, infinity). An edge visible on both clocks satisfies valid_from <= effective_at < valid_to and recorded_at <= known_at < superseded_at, treating an explicitly open end as infinity. Hold indeterminate bounds outside exact answers.
5. POST /api/v1/knowledge/history takes entity_id, predicate, effective_at, known_at, locale and cursor. Resolve omitted clocks once at request start. Return both clocks, precision, version IDs, supporting locators, contrary claims, stale or partial status, and the next cursor. Apply current access before any grouping, counts or expansion. Reuse the same resolver for PWA, MCP, Wiki, Meeting Brief and Daily Log. Never replay effects when answering history.
6. Index tenant, subject, entity, predicate and recorded_at with a scoped current-version index and reverse evidence index. Bound traversal as in RET-07. Test queries on representative data and check both plan and storage budgets before extra indexes. Deny stale epochs immediately. Purge derived material and rebuild using current permissions and suppression records before publishing the generation.
7. RC7. Withdrawn support. A version answers only while the assertion it states keeps available support. The visible history of a fact is the history that its still supported assertions alone would have produced, applied in knowledge-time order by the close-and-retain rule of step 3. It is never obtained by hiding the rows of a withdrawn decision and reopening the rows that decision closed, because a later correction would then leave two values effective at one instant. For a fact whose decisions all keep support the result equals step 4. The single resolver of step 5 implements this (Data Design 10).

### End-to-end data flow

Granola note revision → reviewed claim → versioned decision → Personal Wiki and Meeting Brief. Carry one event ID, decision ID and receipt chain. Expose pending tasks through a separate action workflow. A successful graph commit is never an external task receipt.

## 15 / PWA contract and two-level navigation

| API under /api/v1 | Response and action |
| --- | --- |
| GET /home | Scoped snapshot ID, as-of time, cutoffs per source, service cards, priority sets, counts, coverage and next Outlook slot. |
| GET /attention | Same snapshot and selected bucket. Return permitted IDs, total and cursor. Do not silently mix refresh generations. |
| GET /events/{id} | Current fields, evidence panels, original actions, version history, related nodes, open proposal and receipt. |
| PATCH /events/{id} | Require If-Match, correction reason and request key. Return a new version or conflict with current authorized comparison. |
| GET /inbox | Destinations, intake state, exceptions, provider link, revision and next action. Use the section 09 upload endpoints for file delivery. |
| POST /search and GET /graph/{id} | Authorized matches, evidence links, suggestions, graph expansion, coverage and accessible list equivalent. |
| POST /edges/{id}/decisions | Accept, reject or correct against expected edge version. Never mutate the cloud source. |
| GET /briefs/{date} and /daily-log | Immutable original and separately paged material changes. Explicit source gaps, cutoff and terminal evidence. |
| GET /health/{subject}/profile | Same session, subject-scoped projections and source references. Denial discloses no other member's identity. |

- UI-01 | Home highlights overdue, due, waiting, approvals, reminders, today's agenda, pending writebacks and failures. Count distinct objects per bucket and distinct event union for attention. Never sum overlapping groups. Show zero only with verified coverage. Include all 13 service summaries and working links.
- UI-02 | Load compact cards first. Open selected detail in one action with the source panel inline or side-by-side. Keep selected snapshot, filters, scroll and focus on return. Use no-store conditional refresh while visible, targeting 60 seconds from commit. Refresh on resume. Do not rely on long-running connections.
- UI-03 | Deliver Classical Heritage in forest green as default, optional Christian Grace & Light and Toronto Winter. Same navigation in all themes. Support keyboard, 200% zoom, visible focus, reduced motion and phone layout. No login details or case data in launch links.
- UI-04 | RC7. Poll only while the page is visible. A poll sends the held snapshot ID and receives a version stamp of a few hundred bytes unless something changed. Stop when hidden, refresh once on resume, and widen the interval to five minutes after ten minutes without interaction. A visible PWA keeps Neon awake by design. A hidden one must not.

## 15A / Visual interface and accessibility

### Client rendering

- VISD-01 | Use responsive CSS Grid, container queries, media preferences and touch-safe controls. Measure the usable viewport including safe areas. Target a single priority screen at default scale. Reflow instead of clipping at larger type. Persist theme, order, hidden optional cards and density as nonclinical settings. Use synthetic placeholders during design, never on production dashboards.
- VISD-02 | Bundle selected Apache ECharts modules for trends, bars and heatmaps and Cytoscape.js for the interactive evidence graph. Lazy-load per view. Provide a server-backed semantic list or table independent of JavaScript chart initialization. No remote rendering, tracking fonts or third-party data uploads. Optional geographic, D3 or 3D views require an actual use case and no-fee rights.
- VISD-03 | GET /api/v1/series takes a snapshot, service, allowlisted metric, period, unit and grouping. Return a versioned metric definition, zone, coverage, units, accessible labels, observations or scoped buckets and drill-down handles. Derive aggregate and detail from the same query. A stale snapshot returns a refresh instruction. Never silently substitute a newer total.
- VISD-04 | Chart selections, keyboard commands and equivalent rows use the same scoped drill-down. Mark estimates, nulls, partial dates and missing intervals explicitly. Preserve limit symbols. Use a separate line or table when comparability fails. Never interpolate missing clinical results. A graph selection opens a paged, authorized neighborhood with evidence strength and a path back.

### Design tokens

| Theme | Palette and motif |
| --- | --- |
| Classical Heritage | #163C34, #D8BE89, #F4EBDD. Fine lines, serif display face, gold accents on forest panels and a geometric A. |
| Grace & Light | #263D63, #E6C17A, #FFF9EB. Original stained-glass tracery and a restrained cross motif in the selected theme only. |
| Toronto Winter | #244963, #A5CEE6, #F2F8FD. Original lake and skyline silhouette, snow-white cards and deep blue text. |

Use system serif headings, system sans-serif labels, tabular numerals, rounded panels and visible focus rings. Test at least 4.5:1 normal text contrast, 3:1 large text and key graphics, and aim for 44 CSS pixel touch areas. Use distinct icons and labels for urgent, pending, verified and unknown states.

## 15B / iPhone and iPad widget adapter

### Free distribution path

Deliver integrations/scriptable/Aidar.js, a versioned checksum, a synthetic preview, install and revocation instructions. Use ListWidget and WidgetStack with local artwork. No remote script loading, dynamic evaluation, analytics or server-supplied executable code. The user installs the free host and adds the selected size from the system gallery. Test supported versions and local availability. Do not promise a standalone branded app.

### Binding to an existing session

1. Start setup interactively inside the helper. Create an expiring display request using POST /api/v1/widget/requests. Return a random, single-use private polling secret and a distinct public request handle. Rate-limit and expire both within five minutes. Do not bind to a user yet.
2. Open the official HTTPS consent page referencing only the non-secret handle. Use the existing Aidar session or normal Google or Microsoft entry. Show device context and the exact display fields. Require a deliberate grant to the requesting helper via a protected POST. No matching code or extra credential. Prevent unsolicited binding, replay and CSRF. If trustworthy initiation cannot be demonstrated, limit the helper to the neutral launcher.
3. The initiating helper redeems its secret once over TLS in a request body. Issue an opaque, expiring, revocable widget-only credential. Keep it in Scriptable Keychain, never in a URL, widget parameter, clipboard, source file or log. Store only a verifier, scope, issuer, linked session, expiry and grant version at the server.
4. Verify host storage isolation and backup behavior on the chosen device. Assume other scripts in the same host may be untrusted. State that risk during setup. Use this route only on a trusted host with minimal counters. If privacy or token safety is inadequate, do not activate the live display.

### Security envelope

Accept the widget credential only at GET /api/v1/widget/summary. No direct Drive, OPH, mail, MCP, individual record or write scope. Reject it on all other routes. Invalidate grants on relevant logout, account switch, disconnect, closure, manual revocation or expiry. Revoke by device from Aidar and remove locally from the helper. No automatic relinking.

## 15C / Widget data and lifecycle

### Projected response

Return only selected safe fields after a fresh grant check. Use the same scoped Home counts. Omit hidden fields entirely. Use null plus status for unknown values. Do not expose global totals, names, verbatim titles, document links, identifiers, balances or personal summaries. The time below is illustrative.

```json
{
  "schema": 1, "as_of": "2027-04-12T08:35:00-04:00",
  "coverage": "partial", "brief": "available",
  "counts": {"attention": 5, "waiting": 2, "agenda": 4,
             "mail": null, "inbox": 3},
  "next_local_time": "11:30", "theme": "classical"
}
```

- WD-01 | Keep theme and size responsive. Label the mail measure as processed or requiring review according to its definition. Never imply unread mailbox coverage. Optional personal health data is an integer update count only. No member-level breakdown or medical chart on an unattended screen.
- WD-02 | Request a reasonable earliest refresh using refreshAfterDate. iOS determines actual timing. Set a proposed stale threshold of one hour on successful data and display the absolute as-of time. A previously rendered image can remain visible while offline. On a failed refresh replace figures with Unavailable or Sign in when the host runs. No sensitive persistent cache.
- WD-03 | Route taps to allowlisted generic Aidar HTTPS paths such as /home, /attention?bucket=waiting_on_others or /inbox. Use a whole-tile URL on small and test separate stack URLs on larger sizes. If unsupported, use one protected overview. Accept Safari opening the website. Do not claim a guaranteed installed PWA launch. Recheck session, rights, current totals and freshness.
- WD-04 | Measure actual refresh intervals, unavailable states, tap destinations and sign-out behavior on hardware. Never use a widget for emergency delivery. Active API revocation is immediate. Removal of existing OS images is outside server control. Explain how to remove the widget from the device.
- WD-05 | RC7. Every widget refresh performs the fresh grant check in Neon. Personalized widget data is never edge-cached. Ask for a refresh no earlier than the next hour boundary, and after 23:00 local no earlier than 06:00. One isolated refresh costs about five minutes of Neon compute. Owner pilot: allowed inside the EDGE-06 budget. Public users: the live widget is BLOCKED_COST on the Free plan beyond the pilot allowance, and the neutral launcher remains.

- WD-06 | RC7. coverage is complete only when at least one source is expected and every expected source is verified at as_of by the rule of Data Design 05. Otherwise it is partial, and the mail, inbox or agenda counter that depends on an unverified source is null. The attention and waiting counters count records of Aidar and keep their number, which is then a lower bound. An expected source without a coverage row is unverified, so an empty answer never means complete. The example above is the partial form of fixture FX-HOME-0412. The complete form has coverage complete and mail 18. The mail counter is limited to items that Aidar processed and its label says processed. Gmail that is covered by events therefore keeps its number while its connection works. Register item DIS-002.
- WD-07 | RC7. The attention total equals the Home total of the person who granted the widget, with the Health option on or off. The option adds only health_due. The payload is made inside the database by one function that returns counts, times and fixed words only (Data Design 05). Register item DIS-024.

### Native compatibility

A future SwiftUI and WidgetKit extension in a containing app could reuse the projection and route list with its own approved credential flow. Exclude paid distribution, signing subscriptions and expiring personal builds from this release. The free helper is the required live route.

## 15D / Search and workspace interaction

### View states and routing
| State | Interaction and rendering |
| --- | --- |
| Home | Authenticated /home. Today, next decision, coverage, search, person and optional AI routes. Open workspace goes directly to the expanded dashboard. A signed-out page loads no personalized data. |
| Search | POST /api/v1/search with query in body, selected sources, typed filters and effective date. Cancel older requests and ignore late or mismatched epochs. Escape restores Home. |
| Explore | Start with one focused case and up to five verified neighbors. Render short relation labels and a reason per link. Page further hops explicitly. Keep the same authorized set in a list. |
| Detail | Open a fact and its version history, evidence drawer, allowed original or correction. Recheck before provider navigation. An expired grant evicts the panel and dependent counts. |
| Return | Retain selection, filter and focus in volatile memory for this session. Never put a query or personal text in a route, referrer, push payload, analytics event or service-worker cache. |

### Rendering
Use system fonts or bundled licensed fonts. Prefer a warm serif display face, legible sans-serif body and tabular numbers. Draw a vector leaf compass and thin connectors. Keep search functional before loading optional map code. With reduced motion switch immediately. On mobile present a compact header and a bottom evidence sheet, on tablet a split view, on desktop a persistent detail column. Match visual and screen-reader order.

### Acceptance evidence
Capture Home, a cross-account query, a denied link and recovery to Today on three viewport classes. Exercise keyboard navigation, zoom, screen readers, rapid query changes and a revoked grant while a result is active. Compare counts to the same server snapshot across every view.

## 16 / Reporting, jobs and Watch

### One edition per local date

- RUN-01 | At 06:00 identify the reporting subject, date, local zone, eligible external author and committed cutoff. Ensure a single publication key per personal workspace and local date. Accept the twelve ordered sections using the common contract. Do not wait for 08:00 Outlook or schedule an additional Gmail check.
- RUN-02 | Persist immutable text, source manifest and version. Capture delivery request, accepted, delivered, archived and verified states separately. Only close one formal Watch against real evidence. Missing author or incomplete edition remains visible. No reconstructed second original. A delayed verification is a linked operational event.
- RUN-03 | Append material changes to Daily Log with actor, evidence, observation time, recording time and next step. Run Log retains attempts, coverage by source, exceptions, terminal status and next action. Preserve periodic reviews and as-of statistics without overwriting facts.

### Durable work

- JOB-01 | In one database transaction insert the event revision and an outbox row. Workers lease eligible jobs using short locked selections, record expiry and attempt count, then release the transaction before network I/O. Check lease generation on completion. Make every consumer idempotent.
- JOB-02 | Use bounded backoff with jitter, provider retry hints, per-tenant fairness, concurrency limits and a review queue. Retry only safe operations. A missing readback on an external write blocks an automatic repeat. Resumption never initiates a mailbox scan.
- JOB-03 | Track last Drive verification, due but unreported Outlook slots, unresolved Gmail notifications, interrupted imports, queue age, rejected payloads, backup age and stalled external effects. Silence cannot prove complete Gmail coverage. Suppress routine duplicate alerts.
- JOB-04 | Optional fallback B accepts only previously authorized minimal structured exchange in a separate protected location. Require a verifiable issuer and scoped envelope. Without reliable authenticity, quarantine for review. Reuse the same submission and business keys. No business action based solely on a file dropped in an Inbox.
### Schedule and wake budget

RC7. Cloudflare Free allows five Cron Triggers per account, on UTC. V1.0 uses two.

| Trigger | Work | Neon contact |
| --- | --- | --- |
| Hourly, minute 4 | Due-work sweep: Drive Inbox reconciliation for bindings that are due, outbox and projection work left by earlier requests, lease expiry | Only inside the active window, 06:00 to 23:00 local. The window comes from a non-secret Worker variable that lists the IANA zones in use, never from a database read. Outside it the handler returns without a database call. |
| Daily, 09:17 UTC | Retention and purge steps, session and intent expiry, rebuild validation, usage ledger roll-up | One wake |

- JOB-05 | RC7. No Aidar timer runs more often than hourly. The sweep minute follows the operator's hourly slots so that both share one wake. Do not add a trigger to shorten latency. Use the request-time paths in JOB-06.
- JOB-06 | RC7. After each committed write the same request drains a bounded amount of due work with one more SQL call. Opening Inbox, completing an upload and Check now run that binding's reconciliation at once. With the PWA closed, a direct deposit is seen within one sweep interval.
- JOB-07 | RC7. Reminders, overdue items, missed Outlook slots, a missing 06:00 edition and Health sync gaps are computed when read, from stored expectations and receipts. They need no timer. JOB-03 values are derived the same way and persisted by the next sweep.
- JOB-08 | RC7. The sweep and the daily run are safety nets. Each claims with a fenced lease, works a bounded page and stops inside the invocation limit. A skipped or failed sweep changes freshness only, never correctness.

## 16A / Daily Log and durable recall

### Authoritative events and projections
| Object | Design |
| --- | --- |
| log_event | Workspace, subject, event ID, material revision, change type, occurred_at, recorded_at, business_date, zone, actor, provenance, certainty, supersedes and next step. Unique by workspace, subject, event, revision and change type. |
| case_link | Case, ordered evidence IDs, relation, decision and version. Preserve rejected associations across rebuilds. |
| open_item | Current verified obligation, due instant or date, owner, last check and closure evidence. A case may contain several obligations. |
| memory_entry | Kind, eligible structured statement, conditions, validity interval, review date, retention class, state, projection generation and dependency IDs. |
| suppression | Minimal scoped subject, key, reason, epoch and expiry for deletion or rejection. Keep separate recoverable suppression evidence under policy. |

1. In the same transaction as a business change append a minimal event and outbox key. A duplicate delivery returns the original receipt. A conflicting payload enters review. Distinguish the effective time of a correction from its later recording time.
2. Build disposable projections idempotently. Use the committed ingestion sequence between successful cutoffs so late events are included. During the existing morning run reconcile relevant cases, lessons and open work. Publish one edition and one closing Watch. A retry reuses the run key.
3. At recall intersect current rights, retention, source epoch and permitted purpose first. Rank current verified facts and explicit corrections before older experience. Return bounded cited evidence, unresolved conflicts and as-of date. An assistant cannot promote its own inference to a verified fact.
4. On forget, suppress reads transactionally, invalidate dependent material, remove eligible payloads and rebuild without the forgotten input. Separate append-only audit identifiers from erasable fields. Keep independently required records under their own retention. Apply suppressions and recheck permissions before recovery opens to users.

## 17 / Deployment and capacity

### Target topology

Publish the compiled PWA and Workers together. Reserve `<production-host>` for a separately authorized release. Keep static assets public and versioned. Route authenticated traffic to Worker handlers with Cache-Control: private, no-store. Use Neon as the only authoritative data store. Do not require paid APIs, persistent machines or an always-running process.

| Component | Operating contract |
| --- | --- |
| Cloudflare Workers | Use fetch for API, MCP and callback paths. Use scheduled for bounded due work. Pin a compatibility date, scope deployment tokens and keep secrets out of build artifacts. |
| Neon PostgreSQL | Use the serverless HTTP driver for short parameterized statements and non-interactive transactions. Use SQL functions for conditional multi-step operations. Keep network I/O outside DB transactions. |
| Tenant isolation | Separate migration owner from non-owner runtime without BYPASSRLS. Force row policies. Set request context with transaction-local set_config in the same transaction as protected SQL. Missing context denies reads. Never assume pooled session affinity. |
| Release | Apply additive schema changes, test old and new handlers, switch the Worker version, observe, then retire obsolete schema only after a distinct decision. Preserve the prior deploy and a verified recovery point. |
| Region | Record Neon region, Cloudflare processing locations and every downstream processor. If residence, sensitive-data or retention controls cannot be met, keep the affected rollout closed. |
| Account and hostname | RC7. Run Aidar in the Owner-designated Cloudflare account, bound through private configuration. Workers Free limits are per account, so a separate account gives Aidar its own 100,000 daily requests and five Cron Triggers. The custom hostname needs its zone in the same account (ARC-13). |
| Compute sizing | RC7. Fix the Neon compute at 0.25 CU with no autoscaling range, so that 100 CU-hours equal 400 running hours a month. Scale to zero after five minutes cannot be changed on Free. Accept a cold start on the first request after idle and measure it. |
| Environments | RC7. One Neon project for production and one for test and rehearsal, each with its own 100 CU-hours, storage and credentials. Local development and CI use a PostgreSQL container and the local Workers runtime, with no cloud resource. Creating any cloud resource is OD-A6. |
| Edge state | RC7. Neon stays the only authoritative store. Workers KV may hold MCP authorization state only if OD-A4 is approved. No personalized business data, widget payload or schedule state in KV, the Cache API or a Durable Object. Hyperdrive is included on Free but not adopted, because the HTTP driver already fits one transaction per request. |

- OPS-01 | Measure DB growth per 1,000 events, active connections, I/O, compressed backups, graph growth, queue delay and peak memory. Test at 1, 10 and 25 concurrent synthetic users before increasing admissions. Provisional objectives are p95 Home under 2 seconds and detail under 1.5 seconds excluding provider calls. RC7: report warm and cold-start timings separately. The first request after five idle minutes includes a Neon start.
- OPS-02 | At 70% sustained capacity investigate. At 85% slow projections and pause new registrations if needed to protect existing data. Do not silently provision paid resources. No high-availability claim.

## 17A / Cost controls and fallback behavior

> Allow the required AI subscriptions only. Reject extra charges. The Owner's domain and eligible infrastructure are existing inputs. Validate every account, region and quota before use. No billing enrollment or free trial assumption.

| Component | Delivery rule and proof |
| --- | --- |
| Development | Use Linux or WSL, Git, Python, Node, PostgreSQL, Docker Engine with Compose on Linux or equivalent, and local test runners. No Docker Desktop dependency, paid CI minutes, private package registry, paid IDE, hosted inference or cloud build. Ship lockfiles, notices and reproducible local commands. |
| Hosting | Verify Cloudflare Workers Free and Neon Free allowances in the actual accounts. Reject paid upgrades and credit-backed provisioning. Prove independent encrypted recovery on a separately authorized no-charge destination before production. RC7: the allowances documented on 30 December 2026 are in 17B and in the Capability and Cost Matrix. None is TESTED_INCLUDED until measured in the designated accounts. |
| Drive | Use Google Standard Tier only. No Scaled Tier enrollment. Check scope, verification and any assessment requirement before serving public users. Test direct deposit with least privilege. User selection may restore partial visibility but cannot pass the unattended deposit test. Use only verified nonmetered Microsoft endpoints. |
| AI and evidence | External operators only for generative analysis. Keep retrieval, comparison and evidence preparation functional during operator outages. Public evidence lookups are separately controlled. Verify that the subscription covers each operator action. |
| User devices | No Apple distribution membership. Supply the free helper route. Test optional purchases are unnecessary. If unavailable in a market, keep a neutral PWA entry and record the widget gap. |

- OPS-03 | Maintain a reviewed allowlist by capability, provider, deployment, tier, rights, proof date, quota units, renewal and expiry. Deny unknowns. Enforce provider-side caps or non-billable tiers, local per-tenant and global budgets, backoff and circuit breakers. A billing email alone is insufficient. Mark exhaustion, pause new work and resume at the verified checkpoint.
- OPS-04 | Run only the approved opt-in browser encoder, one device-local worker at a time. Benchmark cold start, memory, transfer size and mobile responsiveness. Abort on policy change, unsupported runtime or excessive load. Fall back to exact and relational search and disclose the semantic coverage gap.
- OPS-05 | RC7. The Neon consumption API is not available on the Free plan. Keep an internal usage ledger: one row per five-minute bucket in which the Worker contacted Neon, daily request and scheduled-run counts, database size and bytes returned. Estimate CU-hours as touched buckets plus one tail bucket per idle gap, times 0.25 CU. Compare with the Neon console monthly and record the variance. The thresholds in OPS-02 and EDGE-05 act on the estimate. Source S49.
- OPS-06 | RC7. Neon Free allows 5 GB of public transfer per project a month and suspends compute when it is exceeded. Budget 1.5 GB for application responses and 2.5 GB for recovery exports, and keep 1 GB in reserve. Polls return version stamps. Lists are paged. Exports are incremental (REC-04).

## 17B / Serverless operating limits

- EDGE-01 | Cloudflare publishes 100,000 Workers Free requests daily and 10 ms of CPU per HTTP or scheduled invocation. Treat these as shared ceilings to recheck, not per-user capacity. Measure p95 and worst observed CPU on real builds. Keep inference, OCR, PDF generation and imports out of request handlers. If a minimal secure operation cannot fit, block release of that path. RC7: re-read on 30 December 2026 and unchanged.
- EDGE-02 | Cron runs on UTC. Compute eligible local dates with IANA zones. Deduplicate by workspace, local date, job and slot. Define one execution for repeated wall time and the first valid later instant for a missing internal slot. External mailbox schedules remain independent. No Cron impersonation of Dot or Duet.
- EDGE-03 | Claim a bounded page with a fenced lease, release the transaction, fetch allowed metadata, then commit results and continuation together after revalidation. Retry with backoff. Limit jobs per tenant. Reduce idle checks to permit Neon scale-to-zero. A frequent timer that queries Neon continuously can exhaust compute even with few users.
- EDGE-04 | Measure database size including indexes, history and vector overhead. A 384-element float32 vector needs 1,536 bytes before overhead. For 100,000 eligible rows this is about 146 MiB before indexes. Enforce tenant budgets. Prefer exact and relational retrieval before optional semantic expansion.
- EDGE-05 | Record actual daily requests, CPU, scheduled work, monthly CU-hours, egress, storage, age of oldest job and recovery headroom. Alert at 70%. At 85% defer backfills and stop new registrations as needed. Protect authorization, corrections and receipts first. Mark stale or unavailable operations clearly. Never activate a paid tier automatically.
- EDGE-06 | RC7. Neon compute budget at a fixed 0.25 CU. A month has about 730 hours. Always on costs 182.5 CU-hours, above the 100 included. The allowance equals 400 running hours, about 13.1 hours a day. Warn at 70 CU-hours and defer at 85. A trigger every five minutes keeps compute always on and exhausts the month in about 17 days. Every 15 minutes, with nothing else running, costs about 8.3 hours a day. Hourly costs about 2.2 hours a day, 16 CU-hours a month. The Owner pilot is estimated at 45 to 72 CU-hours a month, depending on how much activity shares a wake. Several independently active users approach always on. These are estimates, to be replaced by the OPS-05 ledger.
- EDGE-07 | RC7. Other Workers Free ceilings that shape the code: 50 subrequests per invocation, six simultaneous outgoing connections, 128 MB of memory, five Cron Triggers per account and up to 15 minutes for a trigger change to propagate. Requests for static assets are free and unlimited. One Neon HTTP transaction is one subrequest. Sources S44 and S45.
- EDGE-08 | RC7. Storage budget inside 1 GB per Neon project: 400 MB for facts, versions and indexes, 150 MB for health observations and period data, 150 MB for knowledge, search and optional vectors, 100 MB for audit, log and receipts, and 200 MB of headroom. Instant restore history on Free holds six hours and at most 1 GB of changes. Enforce per-tenant budgets and stop optional backfills first.
- EDGE-09 | RC7. No unauthenticated request reaches Neon. Every credential issued by Aidar is a version, a random value and a tag keyed by a Worker secret. The Worker checks the tag before any database call and rejects a malformed or guessed value at the edge. Sign-in reaches the database only after the ID token is validated. A pending widget request or client authorization request is a signed, expiring, stateless value until a signed-in user approves it. Discovery metadata is static. Without this rule any caller on the Internet could keep the database awake and spend the monthly compute allowance.

### Official platform references
Cloudflare limits: https://developers.cloudflare.com/workers/platform/limits/
Cloudflare Cron: https://developers.cloudflare.com/workers/configuration/cron-triggers/
Neon driver: https://neon.com/docs/serverless/serverless-driver
Neon plans and restore limits: https://neon.com/docs/introduction/plans

## 17C / Capacity and operating decisions

Bound pages, concurrent work and knowledge rebuilds per tenant. Measure PostgreSQL row, index, revision and evidence costs. For 10,000 facts averaging three versions, 30,000 version rows at an illustrative 500 bytes each require 15 MB before indexes and evidence. Test with real schemas. Reuse version references across pages and briefs. Do not store a complete document per view.

RC7. On 30 December 2026 Neon Free documents, per project, 1 GB of storage, 100 CU-hours a month and 5 GB of public transfer, with 20 GB of storage across the account, up to 100 projects, ten branches per project, six hours of restore history and one manual snapshot. Workers Free documents 100,000 requests per day and 10 ms CPU per invocation for HTTP and Cron. Recheck actual plan, account headroom, indexes and recovery before activation. These are shared ceilings. Apply EDGE-05 to the earliest constrained resource. At 70% warn, at 85% pause optional historical backfills and defer optional batches with explicit receipts or retry guidance. Protect permissions and correction paths. Measure wakeups from frequent writes. No automatic upgrades. Escalate projected usage or cost changes before adoption.

## 18 / Privacy, security and recovery

- SAFE-01 | Separate login, cloud and AI tokens. Store secrets outside source control, logs and user-facing errors. Restrict filesystem and network access by role. Use HTTPS, explicit allowed origins, output encoding and a restrictive content policy for untrusted metadata. Treat document instructions as content only.
- SAFE-02 | Audit login, denied access, grants, writes, changes, exports, review decisions, source openings and recovery. Retain actor, scoped reference, timestamp, outcome and reason. Avoid raw request bodies, original URLs with secrets, medical values and private search strings in telemetry. Restrict and review audit access.
- SAFE-03 | Keep private API and viewer responses out of service-worker caches and shared browser storage. Recheck source grants on access, suppress dependent content on revocation and invalidate signed sessions. Disconnecting a service stops future reads and invalidates delegated access.
- SAFE-04 | Enforce size and type policies before issuing upload intents. Treat file name and MIME as untrusted. Never execute an upload, render active content as trusted app content or access arbitrary submitted URLs. Allow only approved provider-origin references and source-specific operations.
- SAFE-05 | Before public availability, verify regional eligibility, consent, age and guardian handling, provider policy, third-party AI processing, data location, export, retention, deletion and incident obligations. A personal medical copy is still sensitive. Do not route prohibited health data via an ineligible automation. Document unsupported countries and functions.

### Backup and restore

- REC-01 | Pilot targets of 15 minutes of data loss and four hours to recover remain unproven. RC7: on the Free plan Neon keeps six hours of restore history limited to 1 GB of changes, one manual snapshot and no scheduled snapshots. Inside that window an accidental change can be restored to a chosen instant. Loss of the project, or an error older than six hours, falls back to the last export, so the achievable loss bound is the export interval, proposed at 24 hours. The 15-minute target cannot be met on Free. Record it as an accepted gap or an Owner decision (OD-A8), never meet it by a silent upgrade. Schedule encrypted logical exports from a trusted approved runner to an independent destination. Include schema, data and suppression journal, never originals. Keep keys separate. Record achieved recovery points. No always-on personal PC assumption.
- REC-02 | Perform an isolated restore before cutover and regularly thereafter. Deny outbound effects, replay to a chosen recovery point, inspect grants, receipts, business totals and original references. Reconcile later provider effects before resuming. A database restore never rolls back a cloud file or a calendar automatically.
- REC-03 | Simulate Neon project loss, unavailable exports, expired grants and broken provider links. Restore into isolation, reconcile receipts and suppressions, rotate credentials and replay only safe work. If recovery targets cannot be met within budget, hold public launch pending a decision.
- REC-04 | RC7. Export incrementally. Every exported row carries a change stamp that a trigger sets on insert and on update, and a delete leaves a tombstone, so a run reads every row changed since the last complete set, including changes in place and deletions. A full export runs weekly. Each set is compared, in the same snapshot, with an independent count of the source and fails on any difference. Every table is classified as exported, rebuilt or excluded, and an unclassified table fails the release. Encrypt on the runner to a public key whose private half the Owner keeps offline. Verify each export by decrypting a test copy in an isolated restore, never in production.
- REC-05 | RC7. The runner reaches Neon over TLS with a read-only export role, holds no decryption key and writes only to a private destination. A public repository, its artifacts and its logs are not a destination, even for ciphertext. The choice of runner and destination is OD-A3.
- REC-06 | RC7. Take the single manual snapshot immediately before each schema migration and before cutover, and replace it afterwards. Use a branch for restore inspection, then delete it, because branch compute draws on the same project allowance.
- REC-07 | RC7. Restrictions and credentials at restore. A trigger writes every loss of authority of a credential, grant, membership, family visibility, connector scope, binding or evidence item, and every added exclusion or suppression, to a journal. After the freeze and before restoring, capture from the faulty database, whenever it can still be read, the journal, the current rows of every table that can restrict access or processing, and the health markers. After any restore let the narrower value win, value by value, add every captured suppression, forget request and exclusion that the restored copy lacks, and widen nothing. Then revoke every session, client grant, device binding and widget grant whenever it was issued, and issue a new signing key. When the faulty database cannot be read, restore other people's access and every drive, folder and meeting binding as suspended, tell each user the recovery point and state the remaining window, which is at most one export interval (Migration, Recovery and Test Approach 06).

## 19 / Verification and development sequence

| Increment | Demonstration required before moving on |
| --- | --- |
| W • Working slice | RC7. Local and CI only. Two unrelated synthetic users, simulated providers, one work item, one personal renewal, one document revision and one structured examination. Home counts, drill-down, protected original and denial across UI, API, MCP and jobs. The Northwind two-clock fixture of BRD 13H. No cloud resource. |
| 0 • Capability proof | Isolated Google direct placement and browser upload, authorized AI claims and readback, exact Gmail routing, Outlook slots and protected data exclusions. Synthetic data only. RC7: needs test resources in the designated accounts, OD-A6. |
| 1 • Foundation | Two unrelated users, one sign-in each, no health challenge. Tenant isolation on API, MCP, jobs, graph, logs and provider references. Recovery rehearsal. |
| 2 • Core write path | Source identity, event revisions, duplicate suppression, lost receipt, stale edit and replay. Show one event after browser, direct drop and mail evidence converge. |
| 3 • Product | Two levels, 13 services, automatic graph, details and fallback links, live summaries, frozen brief, controls and Daily Log. Preserve active PAA behavior without any old project call. |
| 4 • Health | Prove profile, timeline, medication stages, trends, care, finance, family exclusions, source integrity and corrections. Include historic registry and completed DICOM cases. |
| 4A • Enhancements | Prove widgets, hybrid search, charts, medical gates, local resource budgets and absence of paid dependencies. |
| 5 • Transition | Execute isolated migration rehearsal against an approved copy or fixture. Complete the separate migration gate, switch once, observe and obtain retirement approval. |

### Trace to BRD acceptance

| RC8 tests | Design sections and evidence |
| --- | --- |
| AT-01–05, AT-19 | 04, 13–15. Two-user negative tests, accessible navigation, themes and link isolation. |
| AT-06–10, AT-21–24 | 06–08, 16. Receipt log, duplicate counts, actual operator identity, empty and failed slots, 06:00 freeze and post-cutoff changes. |
| AT-11–15, AT-26–27 | 08, 12, 14–16. Reconciliation, evidence, supported and rejected links, invisible revoked nodes. |
| AT-16–18, AT-28 | 09–11, 13. Transfers, revision tests, member isolation, financial checks and direct placement while browser closed. |
| AT-20, AT-29–30 | 18 and migration plan. No legacy runtime calls, safe rollback, exact source and business reconciliation. |
| AT-31 to AT-34 | 15A-15C. Three screens, accessibility, widgets, device grants and revocation. |
| AT-35 to AT-38 | 14A-14B. Bilingual ranking, time, provenance, deletion and zero body retention. |
| AT-39 to AT-44 | 13A-13C. Clinical separation, independent reviews and limited cohorts. |
| AT-45 to AT-48 | 08A, 17A and MIG 09A. Verify costs, real external delivery, limits and recovery. |
| AT-49 to AT-50 | 13D. Fact-only Visit Brief and subject isolation. |
| AT-51 to AT-56 | 07B, 10A–10B. Client parity, account policy, excluded trees, request traces and cleanup. |
| AT-57 to AT-60 | 15D, 16A. Search, recall, correction, forgetting and revocation. |
| AT-61 to AT-62 | 17–18. Leases, isolation, cost and recovery. |
| AT-63 to AT-64 | 15D, 16A. Phone-first daily journeys. |
| AT-66, AT-68 to AT-69 | 13E. Real iPhone Shortcut, overlap and revocation. |
| AT-70 to AT-72 | 08B. Meeting scope and revisions. |
| AT-76 to AT-77 | 14C. Wiki continuity. |
| AT-78 | 13F. Native examination integrity. |
| AT-82 | 17C. Capacity guardrails. |
| AT-83 to AT-85 | 14D. Two clocks, conflicts and cross-client continuity. |
| AT-86 | 14C. Authored and derived sections. |
| AT-87 to AT-89 | 08B. Meeting preparation, limits and review. |
| AT-90 to AT-91 | 14D and 15D. Revocation, rebuild and daily use. |

Limit review to three rounds per delivery step, starting with a complete review of that step. Advance on success. Later rounds verify changes only. Fix blocking data loss, wrong results and security defects. Record other findings for the next version. Pilot evidence does not establish public readiness.
RC7. Step identifiers, dependencies and exit criteria are in the Development Plan in this folder. The plan starts with row W.

## 20 / Claude handoff and decisions

### Deliverables expected from development

- DEV-05 | Produce the application repository, database migrations, synthetic fixtures, integration simulators, provider conformance tests, contract definitions and private deployment instructions. Each change references a BRD identifier, acceptance scenario and applicable design section.
- DEV-06 | Start with a vertical proof. Deposit a synthetic file directly in Drive, then another through the browser. Register both without loading old projects. Show one receipt per revision, process one authorized structured finding, open its source and demonstrate that another tenant cannot see it.
- DEV-07 | Repeat with a provider timeout, a concurrent duplicate and a delayed correction. Run the new Gmail and Outlook paths in approved test scope. Simulate missing evidence without claiming a real scheduled pass. Require actual eligible runs before promoting automation.
- DEV-08 | Keep private mapping and runtime data out of GitHub. Do not install legacy projects, reuse their live production credentials, paste clinical material into tests or enable destructive operations. No deployment, production migration or retirement on the strength of a document.

### Design choices requiring Owner review

| Choice | Consequence |
| --- | --- |
| Google Drive first | Browser upload and direct placement are mandatory. OneDrive starts read-only for historical search. A writable OneDrive Inbox requires a separately validated scope. |
| Event-driven Gmail | The 08:00–22:00 limit applies only to Outlook. Gmail can react overnight. Silence is unknown. Direct named-dot wake-up remains unproven. |
| One controlled transfer | No legacy app dependency or ongoing ledger synchronization. A private rollback journal must preserve every write after promotion. |
| Cloudflare and Neon | Free tiers only. Require measured headroom, region review and independent recovery evidence. |
| External AI | Generative AI stays external. Local encoding supports retrieval only. If an automation route cannot be proven, retain pending work and disclose the gap. No covert polling, write escalation or paid API substitution. |
| OD-A1 Account and hostname | RC7. The Cloudflare connection available to the project reaches an account that holds other products and no Aidar Worker. Confirm the designated account and which account holds the zone. Alternatives: zone and Worker together in the designated account. Worker in the account that holds the zone, sharing its daily requests and five triggers. A workers.dev hostname for the pilot, with a later origin change that forces reinstall and new sign-in redirects. |
| OD-A2 Unattended writer | RC7. If ChatGPT scheduled runs pause custom-connector writes for approval, choose the unattended writer for Gmail events, Outlook slots and the 06:00 edition. Decide after the capability proof. |
| OD-A3 Recovery runner | RC7. Choose the export runner and the private destination. Recommended: a scheduled workflow in a private repository inside the GitHub Free allowance, writing encrypted increments to a private Drive folder of the Owner. Alternative: a manual export from the Owner's computer with a weekly reminder. |
| OD-A4 Authorization state | RC7. Recommended: a maintained Workers OAuth provider library with one KV namespace, a new Free quota of 1,000 writes a day against a projected use under 200. Alternative: authorization state in Neon with in-repository endpoints, no new quota surface and a higher security-review cost. |
| OD-A5 Drive access for direct placement | RC7. Publishing the Google client In production and requesting a restricted read scope for the Owner's own account. No fee. Wider access than drive.file. |
| OD-A6 Test resources | RC7. Creating a Neon test project and a test Worker in the designated accounts for the capability proof. No charge. Each uses its own Free allowance. |
| OD-A7 Public registration | RC7. Answered for now by the Owner on 31 December 2026: only the accounts of the access list may enter (IAM-10). Keep it so on the Free plan. Several active users exceed the Neon compute allowance. Opening it needs measured headroom or an authorized paid plan. |
| OD-A8 Recovery point | RC7. Accept a 24-hour export interval with six hours of instant restore, or fund a plan with longer history. A further option exports only the restricting tables and the revocation journal on more of the existing wakes (REC-07). |
| OD-A9 Region | RC7. Neon offers no Canadian region. Recommended: AWS US East 2 (Ohio), which the Owner's other projects use. Record the residency consequence for health data. |
| OD-A10 Connector reach | RC7. An AI connection with organization-wide Neon access can run SQL as an administrator role, which bypasses row security. Recommended: before any live data is loaded, authorize AI connections only for projects other than Aidar production, and keep the test project reachable. No cost. Needed before live migration, not before development. |
| OD-A11 Mail buttons | RC7. Decided by the Owner on 31 December 2026: a press wakes the external AI, and Aidar asks for no permission to a mailbox. The alternative, direct reading by Aidar, was not chosen (Operator Contracts 04, R10). |
| OD-A12 Files.Read | RC7. Reading a OneDrive needs the delegated permission Files.Read in the shared Microsoft registration, which does not have it. It is a change of the registration for three projects. No cost. Recommended: decide before step CP-08 reads a real OneDrive. Until then Aidar asks for nothing beyond the sign-in. |

This revision reserves all production effects for separate approval. It does not claim an operational endpoint, completed transfer or automatic schedule.

## 21 / Primary references

### External platform behavior checked 28 December 2026

- S1 | OpenAI. Scheduled tasks in ChatGPT, plan limits and event triggers. https://help.openai.com/en/articles/10291617
- S2 | Google Drive. Upload file data. https://developers.google.com/workspace/drive/api/guides/manage-uploads
- S3 | Google Drive. Choose scopes and review verification requirements. https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- S4 | Google Drive. Search within a parent. https://developers.google.com/workspace/drive/api/guides/search-files
- S5 | Microsoft Graph. List children. https://learn.microsoft.com/en-us/graph/api/driveitem-list-children?view=graph-rest-1.0
- S6 | Google Identity. OpenID Connect. https://developers.google.com/identity/openid-connect/openid-connect
- S7 | Microsoft identity platform. ID token claims. https://learn.microsoft.com/en-us/entra/identity-platform/id-token-claims-reference
- S8 | PostgreSQL. Row security policies. https://www.postgresql.org/docs/current/ddl-rowsecurity.html
- S9 | Model Context Protocol. Authorization. https://modelcontextprotocol.io/specification/latest/basic/authorization
- S10 | Microsoft Graph. Create upload session. https://learn.microsoft.com/en-us/graph/api/driveitem-createuploadsession?view=graph-rest-1.0
- S11 | Cloudflare. Workers Static Assets. https://developers.cloudflare.com/workers/static-assets/
- S12 | Neon. Free plan and restore history. https://neon.com/docs/introduction/plans

### Internal design basis

Aidar Business Requirements v1.0 RC8, PAA V3.4 R10 with limited R10-C01 permissions, OPH V5.0 governance, Owner reports of direct placement and interactive Balnexa test results. Provider statements cover their documented products only. Pilot sizing, component selection, performance and recovery targets are proposed engineering choices.

## 21A / Platform and licensing sources

### Delivery constraints

- S13 | Apple. Account and free provisioning limits. https://developer.apple.com/support/compare-memberships/
- S14 | Apple. Widget refresh budget. https://developer.apple.com/documentation/widgetkit/keeping-a-widget-up-to-date
- S15 | Apple App Store Canada. Scriptable pricing and optional purchases. Recheck each storefront. https://apps.apple.com/ca/app/scriptable/id1405459188
- S16 | Scriptable. Widget scheduling and links. https://scriptable.app/docs/reference/listwidget/
- S17 | Scriptable. Credential storage. https://scriptable.app/docs/reference/keychain/
- S18 | Google. Standard versus Scaled tiers, throttling and effective dates. https://developers.google.com/workspace/drive/api/guides/quotas
- S19 | Google. Gmail push semantics for an external operator only. https://developers.google.com/workspace/gmail/api/guides/push
- S20 | Microsoft. Per-folder message changes for an external operator only. https://learn.microsoft.com/en-us/graph/delta-query-messages

### Search and visualization candidates

- S21 | PostgreSQL. Trigram matching. https://www.postgresql.org/docs/current/pgtrgm.html
- S22 | pgvector. Verify the pinned extension and license. https://github.com/pgvector/pgvector
- S23 | Model card. https://huggingface.co/intfloat/multilingual-e5-small
- S24 | ONNX Runtime license. https://github.com/microsoft/onnxruntime/blob/main/LICENSE
- S25 | Apache ECharts license and notices. https://github.com/apache/echarts/blob/master/LICENSE
- S26 | Cytoscape.js core and extensions. https://js.cytoscape.org/

Check versions, transitive notices, country availability, account eligibility, open-source obligations and public distribution rights at build and release. A free helper need not be open source. Do not redistribute the host application or rely on an optional purchase.

## 21B / Clinical and data sources

### Intended use and clinical oversight

- S27 | US FDA. Clinical Decision Support Software. https://www.fda.gov/regulatory-information/search-fda-guidance-documents/clinical-decision-support-software
- S28 | Health Canada. Software as a Medical Device, definition and classification. https://www.canada.ca/en/health-canada/services/drugs-health-products/medical-devices/application-information/guidance-documents/software-medical-device-guidance-document.html
- S29 | NIDDK. Race-free eGFR equations, limits and longitudinal interpretation. https://www.niddk.nih.gov/health-information/professionals/clinical-tools-patient-management/kidney-disease/laboratory-evaluation/estimated-gfr-calculators/adults-pediatrics
- S30 | CDC. Hepatitis B screening and population context. https://www.cdc.gov/mmwr/volumes/72/rr/rr7201a1.htm

### Statistical and terminology controls

- S31 | CDC. NHANES weighting, survey design and cycles. https://wwwn.cdc.gov/nchs/nhanes/tutorials/weighting.aspx
- S32 | Statistics Canada. Canadian Health Measures Survey. https://www23.statcan.gc.ca/imdb/p2SV.pl?Function=getSurvey&Id=1566596
- S33 | NCBI. Retrieval policy, licensing and E-utilities. https://www.ncbi.nlm.nih.gov/home/about/policies/
- S34 | HL7. FHIR R4 report semantics. https://hl7.org/fhir/R4/diagnosticreport.html
- S35 | Regenstrief Institute. LOINC terms. https://loinc.org/license
- S36 | US National Library of Medicine. RxNorm licensing and third-party restrictions. https://www.nlm.nih.gov/research/umls/rxnorm/faq.html

These are initial review sources, not blanket clinical clearance, a licensed medical corpus or a complete interaction database. Record the actual edition and jurisdiction used for each claim. Validate local rules for every additional market.

## 21C / Integration evidence and limits • 29 December 2026

These references establish interface constraints and examples. Test availability, provider terms, rights and per-account limits at activation. No personal account, medical record, meeting or photo was used to design this revision.

| Decision | Primary source and evidence |
| --- | --- |
| Apple Health | Apple [Find Health Samples](https://support.apple.com/guide/shortcuts/intro-to-find-and-filter-actions-apd3c845e881/ios) and [personal automation triggers](https://support.apple.com/guide/shortcuts/create-a-new-personal-automation-apdfbdbd7123/ios). Unattended delivery requires separate device evidence. |
| Meeting boundary | Granola [MCP scopes, plans and tools](https://docs.granola.ai/help-center/sharing/integrations/mcp) and [API](https://docs.granola.ai/introduction). Access to an AI client does not grant background API rights. |
| Temporal model | [Graphiti](https://github.com/getzep/graphiti) and its [edge fields](https://github.com/getzep/graphiti/blob/main/graphiti_core/edges.py). Map the time semantics to 14B and 14D. No dependency on the reference runtime. |
| Page design | [Virtues](https://github.com/virtues-os/virtues) illustrates topic pages with separate authored text. |
| Capacity | [Neon plan limits](https://neon.com/docs/introduction/plans) and [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/). Estimates must be replaced with measured usage. |

## 21D / Platform limits rechecked 30 December 2026

RC7. Read on 30 December 2026. A published allowance is not a tested allowance. The Capability and Cost Matrix records the status of each capability.

- S37 | OpenAI. Developer mode and MCP connectors. https://developers.openai.com/api/docs/guides/developer-mode
- S38 | OpenAI. Scheduled tasks in ChatGPT. https://help.openai.com/en/articles/10291617-tasks-in-chatgpt
- S39 | Anthropic. Custom connectors using remote MCP. https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp
- S40 | Anthropic. Schedule recurring tasks. https://support.claude.com/en/articles/13854387-schedule-recurring-tasks-in-claude-cowork
- S41 | Anthropic. Scheduled tasks reference. https://claude.com/docs/cowork/scheduled-tasks
- S42 | Google. OAuth audience, testing status and authorization expiry. https://support.google.com/cloud/answer/15549945
- S43 | Google. Drive API scopes, updated 3 September 2026. https://developers.google.com/workspace/drive/api/guides/api-specific-auth
- S44 | Cloudflare. Workers limits. https://developers.cloudflare.com/workers/platform/limits/
- S45 | Cloudflare. Workers pricing. https://developers.cloudflare.com/workers/platform/pricing/
- S46 | Cloudflare. Custom Domains. https://developers.cloudflare.com/workers/configuration/routing/custom-domains/
- S47 | Cloudflare. Subdomain setup availability. https://developers.cloudflare.com/dns/zone-setups/subdomain-setup/
- S48 | Neon. Plans, updated 23 December 2026. https://neon.com/docs/introduction/plans
- S49 | Neon. Consumption metrics API and plan availability, updated 22 December 2026. https://neon.com/docs/guides/consumption-metrics
- S50 | Neon. pgvector extension. https://neon.com/docs/extensions/pgvector
- S51 | Granola. MCP scopes, plans and limits. https://docs.granola.ai/help-center/sharing/integrations/mcp
- S52 | Apple. Personal automations in Shortcuts. https://support.apple.com/guide/shortcuts/apdfbdbd7123/
- S53 | Model Context Protocol. Authorization, revision 2025-11-25. https://modelcontextprotocol.io/specification/2025-11-25/basic/authorization
- S54 | Microsoft Graph. driveItem delta and Files permissions for personal accounts. https://learn.microsoft.com/graph/api/driveitem-delta
- S55 | WebKit. Web Push for web apps on iOS and iPadOS. https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/
- S56 | GitHub. Actions billing. https://docs.github.com/en/billing/concepts/product-billing/github-actions
- S57 | Microsoft, Cloudflare. The pages behind IAM-10 and the provider sign-in, read on 31 December 2026, are listed in AIDAR-ACS-1.0-RC1 section 08.
- S58 | Anthropic, OpenAI, Google. The pages behind the mail buttons, read on 31 December 2026, are listed in Operator Contracts 11.

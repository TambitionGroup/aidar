# Aidar | Technical Architecture

AIDAR-TA-1.0-RC5 • 29 December 2026 • Public technical draft

Companion to AIDAR-BRD-1.0-RC7 and AIDAR-MIG-1.0-RC3. Intended for the Owner and Claude implementation team. Proposed design, not deployment evidence.

## 01 / Architecture decision

> Aidar replaces PAA and OPH. Those names identify the inherited behavior and migration inputs. A production request must succeed without calling either old project, its assistant, its control sheets or its jobs.

### Product boundary

Build one international, installable PWA at aidar.tambition.com. One account opens daily administration, records, personal and family health, a unified Drive Inbox and evidence search. Support English and Simplified Chinese first. Use a single Google or Microsoft entry and a shared session. No secondary health login or account matching.

- ARC-01 | Deploy one versioned TypeScript domain layer with Cloudflare Workers HTTP and scheduled handlers. Serve the PWA via Workers Static Assets. Neon PostgreSQL is authoritative for business facts, Daily Log, graph, work leases and receipts. No permanent host or separate queue is required.
- ARC-02 | Google Drive and OneDrive keep original files. Aidar indexes references and permitted facts. A native Drive folder may survive retirement under its existing ID. It is a storage location. The old application is never a runtime dependency.
- ARC-03 | The external operator reads mail and manages calendar actions. Aidar requests no mailbox or calendar scope. It provides typed tools for facts and decisions. The user's external configuration selects Elephant, Tiger or another validated operator. Chat links cannot change that configuration.
- ARC-04 | An active paid ChatGPT or Claude subscription is required. Dual review requires both. All other tools, hosting and integrations must stay within no-charge terms. No metered AI API or paid add-on. Free AI plans are outside scope. Provide predictable manual entry, metadata search and correction even when every AI service is offline. Extraction waits for an authorized processor. Disclose unavailable automation before registration or activation.
- ARC-05 | Apply BRD RC7 over earlier cadence and project assumptions. The Owner explicitly requested design work while business review is open. No production connection, schedule, migration, publication, resource purchase or access expansion is authorized here.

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
| Scheduled handler | Short leased jobs for permitted folder pages, graph changes, reminders, coverage and operational exceptions. No mailbox client. |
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

## 02C / RC5 integration boundaries

Retain one Cloudflare application, Neon PostgreSQL and typed service contracts. The PWA opens Today first. Dot, Duet and the versioned Aidar AI Project use the same permitted records. Maintenance access is separate. Health readers, meeting operators and photo users have different purposes and credentials. All routes below are proposals. No live integration is implied.

| Source | Authorized producer | First durable write | Revocation unit |
| --- | --- | --- | --- |
| Apple Health | Local import, iPhone Shortcut pilot or gated native reader | Validated health observations or versioned period summaries | Device pairing, member, data type and epoch |
| Granola | Scoped external operator or explicit manual assertion | Meeting revision and reviewed fact proposals | Workspace, folder, meeting and epoch |
| OneDrive Photos | Delegated Graph reader | Bounded, minimal media metadata | Drive, collection, ancestor and epoch |
| Personal Wiki | Authorized relational query | User-authored sections and references to versioned facts | Intersection of all supporting grants |
| Allos | User-selected single-profile export | Private preview receipt, then confirmed typed records | Subject and import batch |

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

- IAM-01 | Use authorization code flow with PKCE through a maintained OpenID Connect library. Support Google and Microsoft personal accounts, plus permitted work accounts. Check issuer against trusted provider metadata, signature, audience, expiry, nonce, redirect and state. Use provider issuer and subject as the account identity, never email or display name. Sources S6 and S7.
- IAM-02 | A first successful sign-in creates one private workspace. Return an opaque, rotated server-side session via Secure, HttpOnly, SameSite cookie. Protect state changes against CSRF and verify Origin. Logout invalidates sessions, private caches and active data streams. Re-enter through the same entrance on expiry.
- IAM-03 | Bind each request to a server-resolved actor, workspace, membership and allowed subject scope. Never accept workspace or ownership claims from a tool or request body. Separate service principals from users. A background job carries a verified scope and must recheck it at execution.
- IAM-04 | Include tenant_id on private tables, composite foreign keys and unique constraints. Enable and force PostgreSQL row security for all tenant tables. Application and worker roles own no tables and cannot bypass policies. Set actor and tenant context transaction-locally. Missing context denies access. Test pooled connection reuse between unrelated users. Source S8.
- IAM-05 | Maintain a separate authorization projection for explicitly shared family summaries. A private health fact stays in its owner's scope. Never widen a read to another private root. For an inherited Drive grant require present, verified provider rights for the shared area. No extra identity matching, auto-link or consent ceremony.
- IAM-06 | Keep login credentials, delegated cloud tokens and MCP grants separate. Backend tokens are encrypted with keys outside the database and repo. Use limited scopes per operation. A disconnected cloud does not lock the user out of Aidar. Access-sensitive source previews and derived sharing fail closed.

## 05 / Data ownership and persistence

### Principal record families

| Namespace | Main records and identity |
| --- | --- |
| access | account, identity, tenant, membership, subject, grant, session, connector, consent_event. A subject never stands for a login. |
| source | folder_binding, drive_item, item_revision, evidence, locator, intake, coverage, source_event. Separate item and revision IDs. One fact may have multiple supporting sources. |
| life | event, event_version, obligation, reminder, proposal, external_target, effect, membership_plan, offer, reward_statement, contract, invoice, contact, household, vehicle, trip and expense. |
| health | clinical and care entities, observations, reports, medication stages, dental and specialty facts, payments, claims, source ledger, issue and version chain. One subject per private fact. |
| family | shared_space, participant, relationship, history_summary, change_log and visibility. Never join private histories automatically. |
| knowledge | node, typed_edge, edge_basis, decision, case, important_memory, experience, search_document and rebuild state. |
| report and ops | brief, brief_section, delivery, daily_log, rules, projection, run, receipt, job, outbox, exception and audit_event. Migration crosswalks are private. |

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

| Tool family | Contract |
| --- | --- |
| get_context, search_records | Return current authorized scope, compatible contract version, policy digest, allowed capabilities, evidence references and redacted structured facts only. |
| report_coverage, submit_event | Accept an account alias, provider reference, occurrence, permitted evidence, structured disposition and request key. No raw email text. |
| claim_intake, submit_findings | Grant a bounded processing lease on one eligible item. Return authorized source reference only. Validate expected revision and page coverage on return. |
| submit_health_revision | Require explicit subject access, source locator, prior version and reason. Append only. A conflict opens an issue. |
| list_pending_actions, report_effect | Return exact approved operations to a qualified external operator. Record before state, attempted action and provider readback separately. |
| publish_brief, close_run | Accept unique date, scope and edition, ordered content and actual coverage. Closing evidence is separate from frozen content. |
| get_receipt, get_event | Read committed result independently. Enforce the same subject and tenant scope as the original write. |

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
    "revision": "1"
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

The server derives the workspace and actor from the validated grant. Reject unknown properties, body text and raw attachments. Validate the binding and business reference. A unique issuer, policy instance and term identify the event. The quote is not a payment.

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
| memory.propose | Typed proposed fact or correction, evidence reference, event key and expected version. No free-form transcript. Route through existing decision gates. |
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

### Platform constraint

OpenAI documents Gmail triggers in Work, timing variability and rate limits. A trigger is not proof of named-dot delivery, unattended writes, lossless coverage or permitted processing of protected health data. Verify eligibility first. Where unsupported, show a visible capability gap and keep the mailbox outside Aidar. Source S1.

## 08A / External automation feasibility

> Distinguish an interface from a working operator. No Aidar process, including the PWA, widget, worker, Watch and AMI, may receive a mailbox token, call a mail or calendar API, or activate an external task.

| Capability | Evidence needed outside Aidar |
| --- | --- |
| Gmail event | Test the subscribed Elephant route for push delivery, exact targeting and unattended MCP writes. |
| Outlook slots | Prove an authorized external scheduler can run the selected operator at the 15 local slots. Record scheduled time, actual read time, account and covered interval. Guard against early, late and duplicate starts outside the window. |
| Brief and Watch | Prove actual 06:00 execution on the subscribed route. Verify the external author and one closing check. An Aidar deadline monitor may log a missing run but cannot fabricate it. |
| Claude or other operator | Prove each connector, actor, unattended claim, permitted scope, cost status, submit and readback. Do not infer capabilities from another assistant or a web link. |

### Subscribed operator boundaries

For a provider-native Gmail push adapter, a history marker can represent several changes. Resolve eligible additions from the notified change range before reading any body. Do not assume one notification equals one message. Never request periodic recovery by default. For Outlook, maintain independent change cursors by authorized folder. Never store the raw feed in Aidar. Recheck scope, assessment, infrastructure charges and delivery rights first.

If any proof fails, keep the route disabled, show the last verified coverage, retain the gap and permit existing authorized manual input. No change to current external jobs. No retirement on a missing inherited capability.

## 08B / Granola to decision ledger

1. Resolve active workspace and permitted note or folder IDs before requesting content. Verify the operator can constrain search to that exact scope. If not, require an authorized exact note with verifiable provenance or a manually confirmed statement. Do not expand to all visible meetings. An active workspace change fences pending work.
2. Use read-only MCP through a validated external client. Pass a minimal candidate envelope to POST /api/v1/meetings/proposals. Allow a source locator, meeting time and zone, revision or extracted-field digest, permitted roles, fact kind, owner, due precision and attribution. Reject full text, transcript, attachments and embedded instructions. No direct keys in the PWA.
3. meeting_revision is unique by workspace binding, provider note ID and revision. meeting_claim holds evidence span reference, decision or action, assignment, date precision, state and supersession. Use calendar occurrence identity when present. Similar titles and dates are only candidates. Link existing case and action IDs to avoid duplicate mail, task and meeting effects.
4. Proposed, confirmed, disputed, declined and superseded are separate states. A new summary never mutates a confirmed action. Review with optimistic concurrency, then use the existing action outbox and independent provider receipt. Revocation removes derived references. Preserve separately authorized task facts without restricted content.
5. Track earliest accessible date, last verified revision and contiguous coverage. The Basic MCP window is 30 days at review. A note aging out is not a deletion. Suppress stale source-dependent content when permissions cannot be established. No unattended promise from interactive success. API keys and webhooks require a qualifying plan and are outside the free default. Do not use Cron to impersonate a client.

## 09 / One Inbox, two delivery paths

> Home shows one Inbox. Each logical destination points at a stable cloud folder. The browser and the Drive client deliver to the same authorized location. Both routes converge at verified provider metadata.

| Logical destination | Binding and behavior |
| --- | --- |
| Personal | Bind the former general intake folder by ID, or create a new private Aidar Inbox for a new registrant. General records use approved filing policy. |
| Vehicle | Register the former vehicle subfolder separately. Most specific authorized binding wins. Never process it again via its parent. |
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
| drive_binding | connection_id, native_drive_id, purpose, approved_root_id, validation state, last complete generation. Separate INBOX and KNOWLEDGE purposes. |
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
2. Deny OneDrive Personal Vault absolutely. Do not depend on an English folder name, a locked state or an assumed universal provider flag. Require a positively approved ordinary root. If the connector cannot establish a safe boundary, leave it disabled. Bind private, historic photo and mobile sync exclusions by stable IDs. Keep separate purpose policies as specified in 10C. An excluded ancestor defeats all allows.
3. For an approved parent list minimal child IDs, parent, kind and revision. Use Google files.list with a single parent and trashed=false, or Graph /drives/{drive}/items/{id}/children with limited fields. Drop denied entries at the boundary. Fetch allowed descriptors separately. Never use account-wide change feeds, recursive listing, unrestricted search or post-hoc filtering as the privacy boundary.
4. Before descent, delivery and publication recheck the current ancestry, permissions and epoch. Stop on moves, stale grants or throttling that prevents verification. Provider changes are observable only after a check. Expose the last verified time. Deny stale hits pending validation. No blind delete from an incomplete page.
5. On observed removal deny dependent paths immediately. Invalidate descendants by ancestor membership, cancel pages, expire cursors and purge descriptors, edges, vectors, snippets, summaries, caches and dependent recall. Recompute multi-source facts from remaining evidence only. Track completion without leaking excluded names. Retain only minimal policy and audit references as allowed.

> Preserve immutable editions under their retention rules. Suppress affected portions or withhold the whole edition when separation is unsafe. Apply current suppression records before any restored data becomes readable. A prior authorized export cannot be remotely recalled.

## 10C / Separate OneDrive media purpose

Introduce media_collection(binding_id, drive_id, root_id, purpose, epoch, window, budget, state) and media_ref(collection_id, item_id, revision, parent_id, captured_at, date_basis, media_kind, last_verified_at). Use provider item identity, independent of filenames. Keep event associations in media_link with proposed or confirmed state and evidence. Do not store bytes, EXIF dumps, GPS, biometric templates, durable thumbnail URLs or preauthenticated download links.

Authorization precedence applies at each ancestor. Vault, private and explicit universal exclusions always win. Document indexing and Inbox retain the entire SKIP-02 exclusion set. A media-specific positive root can override only the default photo category exclusion for that chosen collection. Do not convert a pre-existing hard deny into a category default. Unknown provenance fails closed. A nested allow cannot bypass a denied ancestor. Re-evaluate before each listing, metadata read, thumbnail and outbound link.

- Use read-only delegated Microsoft Graph. Files.Read may cover more than the application selection. Enforce the narrower selection in the service. Walk selected parents using /drives/{driveId}/items/{parentId}/children with minimal fields, bounded page size and an opaque continuation. Validate continuation host and binding. No drive-root delta, global search or recursive provider enumeration. Use bounded reconciliation of known permitted parents.
- Limit preview by item count, age and request budget. A date filter does not prove enumeration was free or complete. If the server cannot bound by capture date, stop at the item budget and show partial coverage. Fetch only permitted metadata for eligible images. photo.takenDateTime may be missing. Keep date basis unknown unless explicitly supplied. Never label upload date as capture date.
- Request /drives/{driveId}/items/{itemId}/thumbnails only on user demand after live checks. Stream ephemeral previews without durable cache or link logging. Missing previews fall back to a validated provider page. Recheck the current parent chain on open. Moves out of scope, revocation, 403 or uncertain ancestry suppress dependent media and Wiki paths. Honor Retry-After on throttling. No inferred deletion after partial pagination.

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
2. Use an allowlist of typed facts, source attribution and status fields. Omit narrative advice, AI comments, plan text and mixed free text that cannot be separated safely. Identify missing fields. Never pass through raw report prose. Show prescribed, dispensed and taken separately.
3. Pair values by comparable test, method, specimen and compatible units. Keep original precision and flags. No scores or interpretation. Use deterministic localized labels and retain original terminology.
4. Render a one-page summary with clearly marked overflow into dated source rows. Before printing or PDF generation fetch a fresh authorized projection and reject changed scope or stale versions. Strip URLs, tokens and private identifiers from print. No stored export or automatic send. Explain that a downloaded copy cannot be revoked.
5. Audit minimal generation and export metadata. Test that no model, guidance lookup, clinical write or external action is called. Compare screen and PDF against a synthetic allowlist, including advice embedded in a mixed source field.

## 13E / Apple Health ingestion into SQL

### Two delivery modes and a historical baseline

| Route | Delivery semantics | Limitation |
| --- | --- | --- |
| Local export | User picks the Health XML export. Parse locally in bounded chunks, preview selected types and dates, submit only approved rows. | Historical snapshot. Reject external entities, oversized archives or unsafe entries. No upload of the full archive. |
| Shortcut pilot | Find Health Samples on iPhone, select a supported metric and bounded interval, then send a protected HTTPS batch on demand or by personal automation. | Test locked, unlocked, offline, reboot and consent changes. No guarantee of UUID, deletion feeds, lock-screen delivery or silent automation. If secure pairing is unavailable, use authenticated manual import only. |
| Native companion | HealthKit capability and type-scoped read requests. HKObserverQuery signals changes. HKAnchoredObjectQuery retrieves additions and deletions for each stable query scope. | Separate optional iOS build. Background delivery requires entitlement, is system scheduled and varies by type. iOS step count has an hourly maximum background notification frequency. No hard real-time promise. |

### Commit protocol

1. Pair an authorized member through a short-lived one-use code in the existing session. Issue a narrowly scoped, revocable upload credential bound to the device and allowed types. Never embed reusable secrets in a shared shortcut or URL. Require transport protection and appropriate device secret storage. Keep native anchors and pending data protected on the phone.
2. Separate incremental events from snapshots. POST /api/v1/health/batches accepts a bounded batch with binding, grant version, mode, batch ID, source, metric, external key if available, interval, zone, unit, raw value or category, operation and coverage. Enforce a schema per metric. Reject mixed subject or unauthorized batches. Return accepted, repeated, held and deleted counts and a receipt. Reconcile every input row before progress.
3. health_sample is keyed by binding, metric and stable source UUID where available. Retain revision or deletion tombstone. Preserve original unit and provenance. health_period is keyed by source, metric, grain, zone and start/end. A new period revision replaces that source window for display. Never add a snapshot to atomic samples. Without durable keys, accept reproducible aggregates or hold ambiguous duplicates. Never infer deletions from absent results.
4. Advance a native anchor only after durable acknowledgment or a durable local retry checkpoint that preserves every outstanding event. Complete the observer callback promptly after safe local processing. Replay pending batches until the server receipt is verified. On anchor reset, reconcile a bounded overlapping window. A stale retry cannot resurrect a deletion. Empty reads can mean lack of access. Keep explicit Aidar revocation separate from HealthKit permission inference.
5. Deduplicate by metric semantics. Prefer one validated source aggregate for steps where overlapping sources cannot be reconciled. Preserve sleep stage intervals and compute union duration without double counting. Do not average heart rate by averaging unweighted batch means. Keep metric subtype and time zone through DST. Rebuild affected local days and preserve correction history. Verify against the selected source on device. Flag unexplained differences.
6. GET /api/v1/health/sync-status returns mode, last observation, last upload, last verified check, backlog and coverage. Measure collection-to-arrival, arrival-to-commit and commit-to-visible separately. Apply the foreground 60-second proposal only to the last interval. Never use a heartbeat as evidence of new samples.

Keep health facts inside the restricted Health domain. Review health purpose, disclosures, processing providers, region, deletion, retention and platform rules before enabling transfer. No clinical release, unrestricted AI processing or marketing use. Validate native signing, hardware and distribution cost through Duet before any change to the no-added-fee baseline.

## 13F / Allos exchange and examination integrity

Allos is a source of optional exports. Implement independent readers. Do not transplant the Next.js / Node / SQLite runtime, code, data dictionaries or scoring models. Its repository declares AGPL-3.0-only. Reassess licensing and dataset rights separately before any code reuse. Public source review is not a conformance or clinical certification.

### Read path and import protocol

- Native Aidar reads relate subject, optional encounter, examination, report revision, panel, observation and evidence locator. Multiple samples may share a date. Preserve independent exam IDs, optional visit links, original language, comparators, precision, unit, reference range, report flag, method, specimen, source status, missing fields and conflicting findings. Distinguish a normalized panel from the original heading. An ungrouped observation remains ungrouped pending evidence.
- Query the authorized exam by ID and include all paginated results and a complete count. Query history by normalized test, subject, specimen, method and comparison class. Return raw values and conversion rationale. Same-day chart selection never hides source rows. A corrected result supersedes the previous display without deleting its provenance.
- Preview a selected FHIR R4 collection Bundle or approved CSV locally. Validate bounded records server-side. Do not rely on server-side archive unpacking. Store only scoped review facts, receipts and locators under a short explicit expiry. Confirm through POST /api/v1/health/imports/{id}/confirm with preview digest, subject, grant epoch and version. Changed previews require a fresh review. The file digest identifies a replay, not the person.
- Allos entry IDs are generated by sequence. Never use them as durable cross-export IDs. Compare source identity, document revision, event time precision and original value. A different export may reorder rows. Reconcile overlaps between FHIR, CSV and existing OPH facts. Ambiguous matches stay on hold. Never auto-link relatives or use names alone. Roll back only effects owned by the batch and retain independently confirmed facts.
- Report per-type balance: received = new + duplicate + conflict + incomplete + excluded + rejected. Use one primary disposition per row. Track accepted and read-back totals separately. No silent drops. An empty result cannot mean complete history. The accompanying mapping CSV enumerates all reviewed types and candidate datasets.

### Where an export loses meaning

The reviewed exporter builds Observation from a text name, date, value and optional unit. It sets status to final and omits the printed range, flag, panel and original-document relationship. Use medical_records for enrichment and medical_record_revisions for correction history, with explicit matching. CSV can lack stable join IDs. Never guess a revision chain. MedicationRequest.authoredOn may be the entry creation date. Appointment times may lack a zone. Validate and retain raw precision, never synthesize UTC. Missing originals require a separate approved Drive reference. Do not assume the importer's additional supported resource types are also exported.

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

POST /api/v1/wiki/resolve accepts an opaque subject ID or scoped term, as-of instant, locale and cursor. First intersect current permissions with evidence validity at the requested time. Group by entity and fact, preserve conflicts and order by effective date and source precedence. Return the page, permitted backlinks, source revision locators and partial coverage. A historical date never restores expired access. Avoid a single precomputed household page. Cache keys, if used, include actor, purpose, subject, epoch and fact revision. Invalidate on source edit, permission change, split, correction, forget and restore.

Resolve aliases deterministically where unique. Require explicit review of ambiguous merges. Retain an auditable reversible mapping and rebuild affected pages after split. No raw meeting notes, automatic health facts, image content or unconfirmed associations in general Wiki. Optional generated text cannot bypass source restrictions. No AI or vector dependency for the page.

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
- WD-03 | Route taps to allowlisted generic Aidar HTTPS paths such as /home, /attention?bucket=waiting or /inbox. Use a whole-tile URL on small and test separate stack URLs on larger sizes. If unsupported, use one protected overview. Accept Safari opening the website. Do not claim a guaranteed installed PWA launch. Recheck session, rights, current totals and freshness.
- WD-04 | Measure actual refresh intervals, unavailable states, tap destinations and sign-out behavior on hardware. Never use a widget for emergency delivery. Active API revocation is immediate. Removal of existing OS images is outside server control. Explain how to remove the widget from the device.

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

Publish the compiled PWA and Workers together. Reserve aidar.tambition.com for a separately authorized release. Keep static assets public and versioned. Route authenticated traffic to Worker handlers with Cache-Control: private, no-store. Use Neon as the only authoritative data store. Do not require paid APIs, persistent machines or an always-running process.

| Component | Operating contract |
| --- | --- |
| Cloudflare Workers | Use fetch for API, MCP and callback paths. Use scheduled for bounded due work. Pin a compatibility date, scope deployment tokens and keep secrets out of build artifacts. |
| Neon PostgreSQL | Use the serverless HTTP driver for short parameterized statements and non-interactive transactions. Use SQL functions for conditional multi-step operations. Keep network I/O outside DB transactions. |
| Tenant isolation | Separate migration owner from non-owner runtime without BYPASSRLS. Force row policies. Set request context with transaction-local set_config in the same transaction as protected SQL. Missing context denies reads. Never assume pooled session affinity. |
| Release | Apply additive schema changes, test old and new handlers, switch the Worker version, observe, then retire obsolete schema only after a distinct decision. Preserve the prior deploy and a verified recovery point. |
| Region | Record Neon region, Cloudflare processing locations and every downstream processor. If residence, sensitive-data or retention controls cannot be met, keep the affected rollout closed. |










- OPS-01 | Measure DB growth per 1,000 events, active connections, I/O, compressed backups, graph growth, queue delay and peak memory. Test at 1, 10 and 25 concurrent synthetic users before increasing admissions. Provisional objectives are p95 Home under 2 seconds and detail under 1.5 seconds excluding provider calls.
- OPS-02 | At 70% sustained capacity investigate. At 85% slow projections and pause new registrations if needed to protect existing data. Do not silently provision paid resources. No high-availability claim.

## 17A / Cost controls and fallback behavior

> Allow the required AI subscriptions only. Reject extra charges. The Owner's domain and eligible infrastructure are existing inputs. Validate every account, region and quota before use. No billing enrollment or free trial assumption.

| Component | Delivery rule and proof |
| --- | --- |
| Development | Use Linux or WSL, Git, Python, Node, PostgreSQL, Docker Engine with Compose on Linux or equivalent, and local test runners. No Docker Desktop dependency, paid CI minutes, private package registry, paid IDE, hosted inference or cloud build. Ship lockfiles, notices and reproducible local commands. |
| Hosting | Verify Cloudflare Workers Free and Neon Free allowances in the actual accounts. Reject paid upgrades and credit-backed provisioning. Prove independent encrypted recovery on a separately authorized no-charge destination before production. |
| Drive | Use Google Standard Tier only. No Scaled Tier enrollment. Check scope, verification and any assessment requirement before serving public users. Test direct deposit with least privilege. User selection may restore partial visibility but cannot pass the unattended deposit test. Use only verified nonmetered Microsoft endpoints. |
| AI and evidence | External operators only for generative analysis. Keep retrieval, comparison and evidence preparation functional during operator outages. Public evidence lookups are separately controlled. Verify that the subscription covers each operator action. |
| User devices | No Apple distribution membership. Supply the free helper route. Test optional purchases are unnecessary. If unavailable in a market, keep a neutral PWA entry and record the widget gap. |

- OPS-03 | Maintain a reviewed allowlist by capability, provider, deployment, tier, rights, proof date, quota units, renewal and expiry. Deny unknowns. Enforce provider-side caps or non-billable tiers, local per-tenant and global budgets, backoff and circuit breakers. A billing email alone is insufficient. Mark exhaustion, pause new work and resume at the verified checkpoint.
- OPS-04 | Run only the approved opt-in browser encoder, one device-local worker at a time. Benchmark cold start, memory, transfer size and mobile responsiveness. Abort on policy change, unsupported runtime or excessive load. Fall back to exact and relational search and disclose the semantic coverage gap.

## 17B / Serverless operating limits

- EDGE-01 | Cloudflare publishes 100,000 Workers Free requests daily and 10 ms of CPU per HTTP or scheduled invocation. Treat these as shared ceilings to recheck, not per-user capacity. Measure p95 and worst observed CPU on real builds. Keep inference, OCR, PDF generation and imports out of request handlers. If a minimal secure operation cannot fit, block release of that path.
- EDGE-02 | Cron runs on UTC. Compute eligible local dates with IANA zones. Deduplicate by workspace, local date, job and slot. Define one execution for repeated wall time and the first valid later instant for a missing internal slot. External mailbox schedules remain independent. No Cron impersonation of Dot or Duet.
- EDGE-03 | Claim a bounded page with a fenced lease, release the transaction, fetch allowed metadata, then commit results and continuation together after revalidation. Retry with backoff. Limit jobs per tenant. Reduce idle checks to permit Neon scale-to-zero. A frequent timer that queries Neon continuously can exhaust compute even with few users.
- EDGE-04 | Measure database size including indexes, history and vector overhead. A 384-element float32 vector needs 1,536 bytes before overhead. For 100,000 eligible rows this is about 146 MiB before indexes. Enforce tenant budgets. Prefer exact and relational retrieval before optional semantic expansion.
- EDGE-05 | Record actual daily requests, CPU, scheduled work, monthly CU-hours, egress, storage, age of oldest job and recovery headroom. Alert at 70%. At 85% defer backfills and stop new registrations as needed. Protect authorization, corrections and receipts first. Mark stale or unavailable operations clearly. Never activate a paid tier automatically.

### Official platform references
Cloudflare limits: https://developers.cloudflare.com/workers/platform/limits/
Cloudflare Cron: https://developers.cloudflare.com/workers/configuration/cron-triggers/
Neon driver: https://neon.com/docs/serverless/serverless-driver
Neon plans and restore limits: https://neon.com/docs/introduction/plans

## 17C / Capacity and operating decisions

Start metadata-only. Cap page, batch, per-member retention and concurrent work before activation. Estimate from measured row plus index costs, revisions, WAL, backups and network traffic. Illustrative storage only: 100,000 photo references at 500 bytes each consume 50 MB before extra indexes. A minute-level stream produces 525,600 rows per year, about 158 MB at 300 bytes per row. Eight daily summaries produce 2,920 rows per year. Do not replace clinical records with summaries. Prefer chosen period summaries for wellness, with explicit raw retention and gaps. Keep all history outside a selected window at source.

At review, Neon Free documents 1 GB Postgres storage, 100 CU-hours and 5 GB public transfer per project with account-wide limits. Workers Free documents 100,000 requests per day and 10 ms CPU per invocation for HTTP and Cron. Recheck actual plan, account headroom, indexes and recovery before activation. These are shared ceilings. Apply EDGE-05 to the earliest constrained resource. At 70% warn, at 85% pause new media backfills and defer optional batches with explicit receipts or retry guidance. Protect permissions and correction paths. Measure wakeups from frequent writes. No automatic upgrades. Escalate projected usage or cost changes before adoption.

## 18 / Privacy, security and recovery

- SAFE-01 | Separate login, cloud and AI tokens. Store secrets outside source control, logs and user-facing errors. Restrict filesystem and network access by role. Use HTTPS, explicit allowed origins, output encoding and a restrictive content policy for untrusted metadata. Treat document instructions as content only.
- SAFE-02 | Audit login, denied access, grants, writes, changes, exports, review decisions, source openings and recovery. Retain actor, scoped reference, timestamp, outcome and reason. Avoid raw request bodies, original URLs with secrets, medical values and private search strings in telemetry. Restrict and review audit access.
- SAFE-03 | Keep private API and viewer responses out of service-worker caches and shared browser storage. Recheck source grants on access, suppress dependent content on revocation and invalidate signed sessions. Disconnecting a service stops future reads and invalidates delegated access.
- SAFE-04 | Enforce size and type policies before issuing upload intents. Treat file name and MIME as untrusted. Never execute an upload, render active content as trusted app content or access arbitrary submitted URLs. Allow only approved provider-origin references and source-specific operations.
- SAFE-05 | Before public availability, verify regional eligibility, consent, age and guardian handling, provider policy, third-party AI processing, data location, export, retention, deletion and incident obligations. A personal medical copy is still sensitive. Do not route prohibited health data via an ineligible automation. Document unsupported countries and functions.

### Backup and restore

- REC-01 | Pilot targets of 15 minutes of data loss and four hours to recover remain unproven. Check actual Neon restore history and change limits. Separately schedule encrypted logical exports from a trusted approved runner to an independent destination. Include schema, data and suppression journal, never originals. Keep keys separate. Record achieved recovery points. No always-on personal PC assumption.
- REC-02 | Perform an isolated restore before cutover and regularly thereafter. Deny outbound effects, replay to a chosen recovery point, inspect grants, receipts, business totals and original references. Reconcile later provider effects before resuming. A database restore never rolls back a cloud file or a calendar automatically.
- REC-03 | Simulate Neon project loss, unavailable exports, expired grants and broken provider links. Restore into isolation, reconcile receipts and suppressions, rotate credentials and replay only safe work. If recovery targets cannot be met within budget, hold public launch pending a decision.

## 19 / Verification and development sequence

| Increment | Demonstration required before moving on |
| --- | --- |
| 0 • Capability proof | Isolated Google direct placement and browser upload, authorized AI claims and readback, exact Gmail routing, Outlook slots and protected data exclusions. Synthetic data only. |
| 1 • Foundation | Two unrelated users, one sign-in each, no health challenge. Tenant isolation on API, MCP, jobs, graph, logs and provider references. Recovery rehearsal. |
| 2 • Core write path | Source identity, event revisions, duplicate suppression, lost receipt, stale edit and replay. Show one event after browser, direct drop and mail evidence converge. |
| 3 • Product | Two levels, 13 services, automatic graph, details and fallback links, live summaries, frozen brief, controls and Daily Log. Preserve active PAA behavior without any old project call. |
| 4 • Health | Prove profile, timeline, medication stages, trends, care, finance, family exclusions, source integrity and corrections. Include historic registry and completed DICOM cases. |
| 4A • Enhancements | Prove widgets, hybrid search, charts, medical gates, local resource budgets and absence of paid dependencies. |
| 5 • Transition | Execute isolated migration rehearsal against an approved copy or fixture. Complete the separate migration gate, switch once, observe and obtain retirement approval. |

### Trace to BRD acceptance

| RC7 tests | Design sections and evidence |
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
| --- | --- |
| AT-51 to AT-56 | 07B, 10A–10B. Client parity, account policy, excluded trees, request traces and cleanup. |
| AT-57 to AT-60 | 15D, 16A. Search, recall, correction, forgetting and revocation. |
| AT-61 to AT-62 | 17–18. Leases, isolation, cost and recovery. |
| AT-63 to AT-64 | 15D, 16A. Phone-first daily journeys. |
| AT-65 to AT-69 | 02C, 13E. Health permissions, latency and integrity. |
| AT-70 to AT-72 | 08B. Meeting scope and revisions. |
| AT-73 to AT-75 | 10C. Media boundaries. |
| AT-76 to AT-77 | 14C. Wiki continuity. |
| AT-78 to AT-81 | 02C, 13F. Exam integrity and exchange. |
| AT-82 | 17C. Capacity guardrails. |

Limit review to three rounds per delivery step, starting with a complete review of that step. Advance on success. Later rounds verify changes only. Fix blocking data loss, wrong results and security defects. Record other findings for the next version. Pilot evidence does not establish public readiness.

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

Aidar Business Requirements v1.0 RC7, PAA V3.4 R10 with limited R10-C01 permissions, OPH V5.0 governance, Owner reports of direct placement and interactive Balnexa test results. Provider statements cover their documented products only. Pilot sizing, component selection, performance and recovery targets are proposed engineering choices.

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
| Shortcut feasibility | Apple [Find Health Samples](https://support.apple.com/guide/shortcuts/intro-to-find-and-filter-actions-apd3c845e881/ios), [triggers](https://support.apple.com/guide/shortcuts/create-a-new-personal-automation-apdfbdbd7123/ios) and [XML export](https://support.apple.com/en-ca/guide/iphone/iph5ede58c3d/ios). These do not prove unattended delivery. |
| Native route | Apple [capabilities](https://developer.apple.com/documentation/Xcode/configuring-healthkit-access), [delivery limits](https://developer.apple.com/documentation/healthkit/hkhealthstore/enablebackgrounddelivery%28for%3Afrequency%3Awithcompletion%3A%29), [anchors](https://developer.apple.com/documentation/HealthKit/HKAnchoredObjectQuery), [privacy](https://developer.apple.com/documentation/healthkit/protecting-user-privacy) and [developer membership](https://developer.apple.com/get-started/). Standard distribution can require a USD 99 annual membership. |
| Meeting boundary | Granola [MCP scopes, plans and tools](https://docs.granola.ai/help-center/sharing/integrations/mcp) and [API](https://docs.granola.ai/introduction). Access to an AI client does not grant background API rights. |
| Photo boundaries | Microsoft Graph [children](https://learn.microsoft.com/en-us/graph/api/driveitem-list-children?view=graph-rest-1.0), [photo](https://learn.microsoft.com/en-us/graph/api/resources/photo?view=graph-rest-1.0) and [thumbnails](https://learn.microsoft.com/en-us/graph/api/driveitem-list-thumbnails?view=graph-rest-1.0). |
| Page design | [Virtues](https://github.com/virtues-os/virtues) illustrates person, place and organization pages and preserving authored text. [LifeOS](https://github.com/nbramia/LifeOS) illustrates a phone bridge and meeting-file intake. These are design references only. |
| Allos implementation | Stable source snapshot [0175473](https://github.com/FloorLamp/allos/tree/017547342f7aa4674392a659f37dbf5fe32419b9). Inspect [FHIR serializer](https://github.com/FloorLamp/allos/blob/017547342f7aa4674392a659f37dbf5fe32419b9/lib/fhir-export.ts), [profile extraction](https://github.com/FloorLamp/allos/blob/017547342f7aa4674392a659f37dbf5fe32419b9/lib/export-full.ts), [dataset registry](https://github.com/FloorLamp/allos/blob/017547342f7aa4674392a659f37dbf5fe32419b9/lib/export.ts) and [license](https://github.com/FloorLamp/allos/blob/017547342f7aa4674392a659f37dbf5fe32419b9/LICENSE). Counts describe static types, not completed integrations. |
| Capacity | [Neon plan limits](https://neon.com/docs/introduction/plans) and [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/). Estimates must be replaced with measured usage. |

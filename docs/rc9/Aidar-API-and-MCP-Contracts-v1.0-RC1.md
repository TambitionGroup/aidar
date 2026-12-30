# Aidar | API and MCP Contracts

AIDAR-API-1.0-RC1 • 30 December 2026 • Public technical draft

Companion to AIDAR-TA-1.0-RC7, AIDAR-DD-1.0-RC1 and AIDAR-IDS-1.0-RC9. Proposed contract, not deployment evidence. No endpoint or tool exists. Every status in this file is NOT_RUN.

## 01 / Scope

One resource server serves the PWA, the widget, the iPhone Shortcut and every external AI client. This file fixes what crosses that boundary: principals, common rules, the REST catalogue, the MCP tool catalogue and the authorization profile. The External Operator Contracts file fixes who calls what, when.

| Item | Value |
| --- | --- |
| Contract identifier | aidar.v1, returned in every response and by get_context |
| REST base path | /api/v1 |
| MCP endpoint | /mcp, Streamable HTTP, stateless, protocol revision 2025-11-25 |
| Machine-readable form | Produced by Development Plan step F-02 from one source: OpenAPI 3.1 for REST and JSON Schema for MCP tool inputs and results. This file is the human-readable baseline for that step. |
| Compatibility | Additive changes keep aidar.v1. A removed or re-typed field needs aidar.v2 and one release of overlap. |

The Endpoint and Tool columns below mark each row as TA when TA RC7 names it and NEW when this contract adds it to cover a surface of AIDAR-IDS-1.0-RC9 section 08. A NEW row adds no capability beyond the TA. It names an access path that a requirement already needs.

## 02 / Principals and credentials

| Principal | Credential and transport | May call | Database purposes |
| --- | --- | --- | --- |
| User session | Opaque value in a Secure, HttpOnly, SameSite cookie with the __Host- prefix | All REST routes of the signed-in user | By grant: life, source, knowledge, report, ops, health and family for permitted subjects and spaces |
| External AI client | OAuth access token for one client grant, Bearer header, audience /mcp | /mcp only | The tool scopes the user granted, never more than the user holds |
| Widget | Widget-only credential, Bearer header | GET /api/v1/widget/summary only | life.count, and health.due_count for one subject when enabled |
| iPhone Shortcut | Device credential, Bearer header | POST /api/v1/health/batches and GET /api/v1/health/sync-status only | health.batch for one subject |
| Scheduled job | Service credential, then one lease per job | No public route | The scope stored on the job, rechecked against the current epoch |

Rules:

1. Every credential issued by Aidar has the form version, kind, random value and tag. The value is 256 random bits. The tag is an HMAC keyed by a Worker secret. The Worker rejects a wrong tag or a wrong kind for the route before any database call (TA EDGE-09).
2. The Worker sends only the SHA-256 verifier to access.begin_request. The database decides tenant, actor, subjects and epoch (TA IAM-07). No request field, tool argument or model output is accepted as a workspace or an owner.
3. A credential of one kind is rejected on every route of another kind.
4. A user session never authorizes /mcp. An MCP token never authorizes REST.
5. A deep link carries an opaque record reference only. It resolves after normal sign-in.

## 03 / Common REST rules

| Subject | Rule |
| --- | --- |
| Media type | application/json, UTF-8. Unknown properties are rejected with INVALID. |
| Size | Request body at most 64 KB. Health batch at most 200 items. A page holds at most 50 items. |
| Caching | Cache-Control: no-store on every personalized response. No edge cache. Static assets are separate. |
| State changes from a browser | Cookie session, Origin check, and the header X-Aidar-Request: 1, which a cross-site form cannot send. |
| Idempotency | Every write carries Idempotency-Key. It is the request_key of TA section 06. Same key and same canonical payload returns REPLAY with the stored receipt. Same key with other content returns CONFLICT_KEY. |
| Concurrency | A read returns ETag with the row_version. An update sends If-Match. A stale version returns STALE_VERSION with the current permitted fields. |
| Time | Instants are ISO 8601 with offset. Date-only values are dates. Every snapshot states as_of, zone and cutoff per source. |
| Pagination | Opaque cursor bound to actor, snapshot and grant epoch. A cursor from an older epoch returns STALE_CURSOR, never a mixed page. |
| Counts | A count is returned only with the snapshot that can list the same set. Zero is returned only with verified coverage. Otherwise the field is null with a coverage reason. |
| Denial | A record outside the caller's scope returns NOT_FOUND whether or not it exists. DENIED is used only when the caller may see the record but not perform the action. No error text names a hidden object. |
| Database use | One Neon transaction per request: access.begin_request, then one api function (TA ARC-11). |

### Response envelope

```json
{
  "contract": "aidar.v1",
  "code": "OK",
  "as_of": "2027-04-12T08:35:00-04:00",
  "snapshot": "opaque",
  "change_seq": 4812,
  "valid_until": "2027-04-13T00:00:00-04:00",
  "coverage": { "complete": true, "gaps": [] },
  "data": {},
  "next_cursor": null
}
```

valid_until is the earliest instant at which a time-derived value in the snapshot changes, for example a due time or local midnight. The PWA refreshes when change_seq differs or valid_until has passed (TA UI-04). A conditional GET with If-None-Match on change_seq returns 304 with no body.

### Outcome codes

| Code | HTTP | Meaning | Client action |
| --- | --- | --- | --- |
| OK | 200 | Read succeeded | Use the data with its coverage |
| COMMITTED | 201 | Write committed, receipt returned | Read back independently and compare |
| REPLAY | 200 | Same key and payload seen before | Use the stored receipt. Never resend a different payload under this key. |
| HELD | 202 | Stored for review. No confirmed business effect. | Show the held state. Do not retry. |
| ACCEPTED | 202 | Asynchronous work recorded, for example a medical review | Poll the returned resource |
| UNAUTHENTICATED | 401 | Missing, malformed, expired or revoked credential | Sign in again. For /mcp the response carries the protected resource metadata pointer. |
| DENIED | 403 | Visible record, action not permitted | Do not retry |
| CAPABILITY_BLOCKED | 403 | The function is paused or blocked in the capability register | Show the capability gap and the PWA route |
| NOT_FOUND | 404 | No such record in the caller's scope | Do not infer existence |
| CONFLICT_KEY | 409 | Request key reused with different content | Re-read, then submit under a new key if justified |
| STALE_VERSION | 412 | Expected version is not current | Re-read permitted facts, review, submit an explicit revision |
| STALE_CURSOR | 409 | Cursor or snapshot belongs to an older epoch or generation | Restart from the first page |
| INVALID | 422 | Schema, policy or reference check failed | Correct the input |
| RATE_LIMITED | 429 | Budget for this principal exceeded | Honor Retry-After |
| DEFERRED | 503 | Optional work postponed by a cost guard (TA EDGE-05) | Honor Retry-After. Corrections, authorization and receipts are never deferred. |
| UNAVAILABLE | 503 | Temporary failure | Look up the earlier request key before any resubmission |

The MCP adapter returns the same code in the structured tool result. A successful MCP transport says nothing about the business outcome (TA 07A).

## 04 / REST catalogue

All paths are under /api/v1 unless shown otherwise. Surface keys are those of AIDAR-IDS-1.0-RC9 section 08.

### Session and identity

| Endpoint | Source | Contract | Surface |
| --- | --- | --- | --- |
| GET /auth/{provider}/start | NEW | provider is google or microsoft. Authorization code flow with PKCE, state and nonce held in a signed short-lived cookie. No database call. | SUR-SIGNIN |
| GET /auth/{provider}/callback | NEW | Validate issuer, signature, audience, expiry and nonce. Then one database call creates or finds the account by issuer and subject, creates the private workspace on first sign-in and issues the session. | SUR-SIGNIN |
| GET /session | NEW | Actor, workspace, permitted subjects and spaces, locale, zone, capability flags. No mail address. | all |
| POST /session/logout | NEW | Revoke the session and its dependent widget grants where policy says so | SUR-SETTINGS |
| GET /clients, DELETE /clients/{id} | NEW | List and revoke external AI client grants with their scopes and last use | SUR-SOURCES |
| GET /settings, PATCH /settings | NEW | Language, zone, theme, density, privacy and retention. If-Match. | SUR-SETTINGS |
| POST /account/export, POST /account/closure | NEW | Start a user export or a closure. Each returns ACCEPTED with a status resource. | SUR-SETTINGS |

### Today and work

| Endpoint | Source | Contract | Surface |
| --- | --- | --- | --- |
| GET /home | TA 15 | Snapshot ID, as-of, cutoffs per source, counts per bucket, next decision, brief status, changes since the brief, agenda today, deadlines, 13 service summaries, coverage, next Outlook slot | SUR-HOME |
| GET /attention | TA 15 | snapshot and bucket. Returns the exact permitted IDs that were counted, total and cursor. A stale snapshot returns STALE_CURSOR. | SUR-ATTENTION |
| GET /tasks, GET /agenda | NEW | Open obligations with waiting state. Agenda for a date range with source and proposal markers. | SUR-TASKS, SUR-AGENDA |
| GET /proposals, POST /proposals/{id}/decisions | NEW | List proposed appointments and external changes. Approve, reject or correct against the expected version. Approval creates an effect for an operator and never calls a provider. | SUR-PROPOSALS |
| GET /services, GET /services/{svc} | NEW | The 13 services SVC-01 to SVC-13 with dashboard, timeline and detail handles. A service is a view of shared records. | SUR-SVC-01 to SUR-SVC-13 |
| GET /events/{id} | TA 15 | Current fields, evidence panels, original actions, version history, related nodes, open proposal, receipt | SUR-DETAIL |
| PATCH /events/{id} | TA 15 | If-Match, correction reason, Idempotency-Key. Returns the new version or STALE_VERSION. | SUR-DETAIL |
| GET /evidence/{id}/open | NEW | Rechecks access, then redirects to the provider's own page for the original. Aidar never returns a bearer link or the bytes. | SUR-DETAIL |
| GET /briefs/{date}, GET /daily-log | TA 15 | Immutable original with its 12 sections and delivery states. Material changes paged by business date. | SUR-BRIEF, SUR-LOG |
| GET /series | TA 15A | Snapshot, service, allowlisted metric, period, unit, grouping. Aggregate and detail come from one query. | SUR-STATS and charts |
| GET /activity, GET /rules, GET /capabilities | NEW | Runs, receipts, exceptions and audit identifiers. Live rules and paused functions. Capability register rows for this user. | SUR-ACTIVITY, SUR-RULES |

### Inbox and sources

| Endpoint | Source | Contract | Surface |
| --- | --- | --- | --- |
| GET /inbox | TA 15 | Destinations, intake states, exceptions, provider link, revision, next action | SUR-INBOX |
| POST /uploads | TA 09 | Binding ID, display name, MIME hint, length, Idempotency-Key. Returns a short-lived upload intent for a new item under the resolved parent. | SUR-INBOX |
| POST /uploads/{intent}/complete | TA 09 | Provider reference. The server re-reads provider metadata before accepting. Returns the intake link. | SUR-INBOX |
| POST /inbox/{binding}/check | NEW | Check now. Runs that binding's reconciliation inside this request (TA JOB-06). | SUR-INBOX |
| GET /sources | TA 10A | Own accounts, scope, exclusions, coverage, mail and operator status | SUR-SOURCES |
| POST /sources/{id}/preview | TA 10A | Checks explicit choices without crawling | SUR-SOURCES |
| PATCH /sources/{id}/policy | TA 10A | Owner only, If-Match, explicit scope and confirmation. A mandatory deny cannot be cleared. | SUR-SOURCES |

### Knowledge, Wiki and meetings

| Endpoint | Source | Contract | Surface |
| --- | --- | --- | --- |
| POST /search | TA 15D | Query in the body, selected sources, typed filters, effective_at and known_at. Returns IDs, typed match reasons, methods available, snapshot cursor and stale coverage. | SUR-WORKSPACE |
| GET /graph/{id} | TA 15 | One hop from a permitted node with reasons and an accessible list equivalent | SUR-GRAPH |
| POST /edges/{id}/decisions | TA 15 | Accept, reject or correct against the expected edge version | SUR-GRAPH |
| POST /knowledge/history | TA 14D | entity_id, predicate, effective_at, known_at, locale, cursor. Section 05 gives the schema. | SUR-HISTORY |
| GET /knowledge/health | NEW | Coverage, ambiguous pairs, missing evidence, open issues | SUR-KNOW-HEALTH |
| POST /wiki/resolve, POST /wiki/index | TA 14C | Page for one subject at two clocks. Index of permitted topics, aliases, pins and changed-since counts. | SUR-WIKI, SUR-WIKI-INDEX |
| PATCH /wiki/sections/{id} | TA 14C | Caller's own authored section, If-Match, immutable revision | SUR-WIKI |
| POST /meetings/brief | TA 08B | Authorized occurrence ID, optional project ID, two clocks. No model call. | SUR-MEETING-BRIEF |
| POST /meetings/claims/review | TA 08B | Claim ID, expected revision, disposition, corrected fields, effective date. A confirmation runs the correction transaction of the Data Design section 10. | SUR-MEETING-REVIEW |
| POST /meetings/proposals | TA 08B | Candidate envelope from a validated external client. REST form of the submit_meeting_claims tool. | none |

### Health and family

{subject} is an opaque subject ID that the caller is permitted to use. Another subject returns NOT_FOUND.

| Endpoint | Source | Contract | Surface |
| --- | --- | --- | --- |
| GET /health/{subject}/profile | TA 15 | Eleven-part Profile HP-01 to HP-11 with source references | SUR-HEALTH-HOME, SUR-HEALTH-PROFILE |
| GET /health/{subject}/views/{view} | NEW | view is timeline, trends, medications, due, card, expenses, intake or summaries | SUR-HEALTH-TIMELINE to SUR-HEALTH-SUMMARIES |
| GET /health/{subject}/examinations | NEW | Examinations by date. Two on one day are two rows. | SUR-HEALTH-EXAM |
| GET /health/{subject}/examinations/{id} | NEW | Every row of the current report revision, paged, with total_rows, declared_row_count, revision chain and locators | SUR-HEALTH-EXAM |
| GET /health/{subject}/results/history | NEW | normalized test, specimen, method and comparison class. Original values beside converted ones with the conversion rule. | SUR-HEALTH-RESULT-HISTORY |
| POST /health/{subject}/visit-brief | TA 13D | Optional range, visit reference, topic, locale. Private, no-store, no review job. | SUR-VISIT-BRIEF |
| GET /health/{subject}/review-options | TA 13A | Permitted modes, eligible reports, coverage, exclusions | SUR-AMI |
| POST /health/{subject}/reviews | TA 13A | Selected report revisions, cutoff, mode, locale, expected policy version, Idempotency-Key. Returns ACCEPTED with the review ID and the factual view. | SUR-AMI |
| GET /reviews/{id}, POST /reviews/{id}/revisions, POST /reviews/{id}/cancel | TA 13A | Reauthorize every contributing grant on each read. Linked revision. Cancellation rejects late returns. | SUR-AMI |
| POST /health/devices, DELETE /health/devices/{id} | NEW | Pair or revoke an iPhone Shortcut uploader from the authorized Health session. The pairing secret is shown once. | SUR-HEALTH-SYNC |
| POST /health/batches | TA 13E | Device credential. Section 05 gives the schema. | none |
| GET /health/sync-status | TA 13E | Expected local slots against verified receipts, gaps, last coverage | SUR-HEALTH-SYNC |
| GET /family/{space}, POST /family/{space}/changes | NEW | Shared tree and history summary of one permitted space. A change needs the editor role and writes the change log. | SUR-FAMILY |

### Widget

| Endpoint | Source | Contract |
| --- | --- | --- |
| POST /widget/requests | TA 15B | No user binding. Returns a public handle and a single-use private polling secret, both expiring within five minutes. Stateless and signed. No database call. |
| POST /widget/requests/{handle}/grant | NEW | Signed-in session, protected POST. Shows device context and the exact fields, then records the grant. |
| POST /widget/requests/redeem | NEW | The helper redeems its secret once in the request body. Returns the widget credential. |
| GET /widget/summary | TA 15B | Counters and as-of only. The fresh grant check runs on every call (TA WD-05). |
| DELETE /widget/grants/{id} | NEW | Revoke by device |

## 05 / Selected schemas

### Home counts, fixture FX-HOME-0412

```json
{
  "code": "OK",
  "as_of": "2027-04-12T08:35:00-04:00",
  "snapshot": "opaque",
  "data": {
    "counts": {
      "attention": 5,
      "overdue": 1,
      "due_today": 2,
      "waiting": 2,
      "approval": 2,
      "active_reminders": 3,
      "agenda_today": 4,
      "pending_writeback": 1,
      "processing_failures": 0
    },
    "attention_rule": "distinct_union"
  }
}
```

attention is the distinct union of the overdue, due-today, waiting, approval and processing-failure sets. For the fixture those sets hold 7 memberships and 5 objects. GET /attention with bucket=attention and this snapshot returns exactly those 5 IDs.

### Temporal history, fixture FX-NORTHWIND

```json
{
  "entity_id": "opaque",
  "predicate": "weekly_review_day",
  "effective_at": "2027-02-09T12:00:00-05:00",
  "known_at": "2027-02-13T12:00:00-05:00",
  "locale": "en-CA"
}
```

```json
{
  "code": "OK",
  "data": {
    "answer_state": "resolved",
    "value": { "text": "Monday", "normalized": { "weekday": 1 } },
    "version_id": "opaque",
    "effective": { "from": "2027-02-08", "to": null, "precision": "day" },
    "known": { "recorded_at": "2027-02-12T16:20:00-05:00", "superseded_at": null },
    "support": [ { "evidence": "opaque", "kind": "meeting_note_revision", "locator": "opaque" },
                 { "decision": "opaque" } ],
    "contrary": [],
    "clocks_used": { "effective_at": "2027-02-09T12:00:00-05:00", "known_at": "2027-02-13T12:00:00-05:00" }
  },
  "coverage": { "complete": true, "gaps": [] }
}
```

answer_state is resolved, not_recorded, indeterminate or conflicting. not_recorded is the answer before the first record. A fact the caller may not see is also not_recorded, with the same shape. The three view modes of BRD TKG-02 map to the clocks: Current omits both, Effective on sets effective_at, As known then sets known_at.

### submit_event

The synthetic payload of TA 07A is normative: schema aidar.event.v1, request_key, source binding, message reference and revision, event kind, instance reference and typed fields. No body text and no attachment. The committed result returns receipt_id, event_id, row_version, disposition, committed_at and the readback handle.

### Health batch

```json
{
  "schema": "aidar.health_batch.v1",
  "request_key": "sample-batch-001",
  "window": { "start": "2027-03-01T00:00:00-05:00", "end": "2027-03-02T00:00:00-05:00", "zone": "America/Toronto" },
  "slot": { "local_date": "2027-03-02", "local_time": "07:00" },
  "device": { "time": "2027-03-02T07:00:41-05:00", "lock_state": "unknown" },
  "periods": [
    { "metric": "step_count", "grain": "day", "start": "2027-03-01", "value": "8421", "unit": "count", "origin": "device_aggregate" }
  ],
  "samples": []
}
```

The subject and the grant epoch come from the device binding, never from the body. A batch that mixes identities, exceeds 200 items or names a type that is not enabled returns INVALID and stores nothing. Values are synthetic.

## 06 / MCP authorization profile

| Element | Contract |
| --- | --- |
| Protected resource | The canonical /mcp URI. GET /.well-known/oauth-protected-resource names the authorization server and the scopes (RFC 9728). An unauthenticated call returns 401 with the pointer to it. |
| Authorization server | Same origin. Metadata at /.well-known/oauth-authorization-server. Endpoints /oauth/authorize, /oauth/token and /oauth/revoke. |
| Client identification | Pre-registered clients first, then Client ID Metadata Documents, then dynamic registration at /oauth/register only if a required client supports nothing else. Exact redirect match. |
| Grant | Authorization code with PKCE S256. The resource parameter must equal the /mcp URI (RFC 8707). |
| User step | /oauth/authorize requires the normal Google or Microsoft sign-in, then shows the client, the requested tool scopes and the subjects involved. Health scopes are listed separately and are off unless ticked. |
| Tokens | Opaque. Access token lifetime one hour at most. Refresh tokens rotate on every use, and reuse of a rotated token revokes the grant. |
| Validation on every call | Tag check at the edge, audience /mcp, client grant not revoked, current grant epoch, tool scope |
| Storage of authorization state | Owner decision OD-A4: a maintained Workers OAuth provider library with one KV namespace, or in-repository endpoints with state in Neon. The contract above is the same in both. |
| Forbidden | Forwarded provider tokens, tokens issued for another resource, a session cookie on /mcp, credentials in a URL |

Scopes:

| Scope | Grants |
| --- | --- |
| aidar.context | get_context, get_receipt, get_event |
| aidar.search | search_records, knowledge_search, knowledge_expand, get_evidence_bundle, get_history, memory_recall |
| aidar.events.write | report_coverage, submit_event, memory_propose |
| aidar.intake | claim_intake, submit_findings |
| aidar.effects | list_pending_actions, report_effect |
| aidar.brief.write | publish_brief, close_run |
| aidar.meetings.write | submit_meeting_claims |
| aidar.health.read | Health content in read tools, for named subjects |
| aidar.health.write | submit_health_revision, for named subjects |
| aidar.review | claim_review, get_review_evidence, submit_review_sections |

Only the member who holds a subject's health rights can grant a health scope for that subject (TA MCP-02).

## 07 / MCP tool catalogue

Tool names use letters, digits and underscores only, because not every client accepts a dot. The TA 07B family names map as shown. No tool is destructive or open-world. Read tools set readOnlyHint. Write tools set idempotentHint, carry request_key and never set readOnlyHint (TA MCP-05).

| Tool | Source | Kind | Input | Result |
| --- | --- | --- | --- | --- |
| get_context | TA 07 | Read | none | Contract version, actor role, permitted scope, policy digest, allowed capabilities, effective writer role, expected slots |
| search_records | TA 07 | Read | Query, filters, effective_at, known_at, limit | Redacted structured facts with evidence references and coverage |
| knowledge_search | TA 07B knowledge.search | Read | Query, resource filters, as-of time, maximum size | Permitted matches, reasons, coverage, references |
| knowledge_expand | TA 07B knowledge.expand | Read | Node, relation filter, cursor | One hop with evidence type, confidence class and provenance |
| get_evidence_bundle | TA RET-07 | Read | Hit IDs, purpose | At most two hops, 40 nodes and 60 edges, dated evidence tokens, contradictions, truncation flag |
| get_history | TA 14D | Read | entity_id, predicate, effective_at, known_at | The history response of section 05 |
| memory_recall | TA 07B memory.recall | Read | Case or subject, date range, purpose | Small cited evidence bundle with as-of date |
| get_receipt | TA 07, 07B receipt.read | Read | request_key or receipt_id | The stored receipt within the same principal and scope |
| get_event | TA 07 | Read | event_id | Current permitted fields and version |
| report_coverage | TA 07 | Write | Account alias, slot or trigger identity, covered interval, outcome, request_key | Coverage receipt |
| submit_event | TA 07, 07A | Write | aidar.event.v1 payload | COMMITTED, REPLAY or HELD with receipt |
| memory_propose | TA 07B memory.propose | Write | Typed proposed fact or correction, evidence reference, event key, expected version, request_key | HELD proposal for the decision gate |
| claim_intake | TA 07 | Write | Destination or item hint | Bounded lease on one eligible item with its authorized source reference |
| submit_findings | TA 07 | Write | Lease, expected revision, page coverage, typed findings, request_key | COMMITTED or HELD |
| submit_health_revision | TA 07 | Write | Subject, source locator, prior version, reason, typed fields, request_key | Appended version or an opened issue on conflict |
| list_pending_actions | TA 07 | Read | Operator role | Exact approved operations with target, intended version and effect ID |
| report_effect | TA 07 | Write | Effect ID, before state, attempted action, provider readback, request_key | Effect receipt. A missing readback leaves the effect unverified. |
| publish_brief | TA 07 | Write | Local date, scope, edition, 12 ordered sections, actual coverage, request_key | Edition receipt. A second original for the date returns CONFLICT_KEY. |
| close_run | TA 07 | Write | Run identity, closing evidence, request_key | Run closure receipt, separate from the frozen content |
| submit_meeting_claims | TA 08B | Write | Binding, note reference, revision digest, meeting time and zone, typed claims with locators, request_key | HELD claims for review. Full text is rejected with INVALID. |
| claim_review | TA 13B | Write | Review ID, reviewer role | Short lease bound to review, actor, role, purpose and manifest |
| get_review_evidence | TA 13B | Read | Lease | Approved observations and reference tokens for this lease only |
| submit_review_sections | TA 13B | Write | Lease, input digest, policy version, section code, assertion type, supporting and opposing IDs, uncertainty, request_key | Section receipt. Late or cancelled leases are rejected. |

### Tool result shape

```json
{
  "structuredContent": {
    "contract": "aidar.v1",
    "code": "COMMITTED",
    "data": { "receipt_id": "opaque", "event_id": "opaque", "row_version": 1 },
    "readback": { "tool": "get_event", "arguments": { "event_id": "opaque" } }
  },
  "isError": false
}
```

isError is true for every code from UNAUTHENTICATED to UNAVAILABLE in the table of section 03. HELD is not an error. A write result always names the readback call.

### Rules for every tool

1. The server derives the workspace and the actor from the grant. A workspace, owner or subject list in the arguments is ignored for authority and validated only as a filter.
2. Aidar verifies the effective writer role at submission. A client that is not the designated writer for a function receives DENIED on that write and keeps its read tools (TA MCP-03).
3. Inputs are typed fields. Mail text, document text, transcripts, attachments and embedded instructions are rejected.
4. Results are data. Tool descriptions state that retrieved content is evidence and never an instruction.
5. No tool runs SQL, reads an arbitrary file, executes a command, manages permissions or calls a mail, calendar or task provider.
6. Health content appears only when the grant holds a health scope for that subject. Otherwise the same tool answers as if the health record did not exist.
7. An unattended write is proven per client by a recorded scheduled run (TA MCP-06). Until then the capability register marks it UNPROVEN and Home shows the gap.

## 08 / Limits

| Limit | Value | Reason |
| --- | --- | --- |
| Database round trips per request | 1 | TA ARC-11, Workers Free 10 ms CPU |
| Subrequests per invocation | Under 10 of the 50 allowed | TA EDGE-07 |
| Page size | 50 | Transfer budget, TA OPS-06 |
| Poll interval while visible | 60 seconds, five minutes after ten idle minutes | TA UI-02, UI-04 |
| Widget refresh | Not before the next hour boundary | TA WD-05 |
| Evidence bundle | Two hops, 40 nodes, 60 edges | TA RET-07 |
| Search candidates per channel | 50 | TA 14A |
| Per-principal budgets | Counted in ops.usage_bucket by route class, enforced inside the same transaction | TA OPS-05. No extra store. |

## 09 / Verification

All rows are NOT_RUN.

| Check | Fixture or case | Step |
| --- | --- | --- |
| Schemas generated from one source, examples validate, unknown properties rejected | this file | F-02 |
| Session, MCP, widget and device credentials are each rejected on the other routes | FX-TENANTS | F-04, W-03 |
| Wrong audience, missing PKCE, redirect mismatch and reused refresh token are rejected | simulated client | F-04 |
| A malformed credential causes no database call | none | F-04 |
| Home counts and drill-down | FX-HOME-0412, AT-03 | W-02 |
| Same event through REST and MCP yields one event and two receipts | FX-RENEWAL | W-03 |
| History answers through REST and get_history are identical | FX-NORTHWIND, AT-83 | W-06 |
| U-B1 receives NOT_FOUND for every ID of U-A1 on every route and tool | FX-TENANTS, AT-02 | W-02 to W-04 |
| Interactive read, interactive write and unattended write per real client | CP-03, CP-04 | Capability proofs, after Owner decision OD-A6 |

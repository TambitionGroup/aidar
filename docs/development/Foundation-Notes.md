# Foundation notes: steps F-01 to F-04

What a developer or a reviewer needs beyond the design files: how to run the checks, where the code differs from or adds to the design, and what was left for later. The design is pull request 2 at 942c08a (`docs/rc9`), and the fixtures are pull request 1 at 780d474. Synthetic data only.

## Run it

| Goal | Command |
| --- | --- |
| Install, start PostgreSQL 18 with the four extensions | `npm ci`, `npm run stack:up` |
| Static checks | `npm run lint`, `npm run typecheck`, `npm run scan`, `npm run contracts:check`, `npm run fixtures:check` |
| All tests, or one layer (on a fresh clone first `npm run fixtures:fetch`) | `npx vitest run`, with `--project L1`, `L2` (database) or `L3` (the built Worker bundle in workerd) |
| Generate the published contract files | `npm run contracts:generate` |
| Prepare a database that is not the local one | `AIDAR_DB_URL=… node ops/db/src/cli.ts bootstrap` as the administrator, then `migrate` and `check` as `aidar_migrator`. A database whose last migration is before 0040 needs `add-eraser` as the administrator first. `check` prints a line NOTICE for a closure that waits; it stops nothing |
| Conformance on a Neon test branch (step CP-02) | `AIDAR_NEON_TEST_APP_URL` and `AIDAR_NEON_TEST_MIGRATOR_URL` set, then `npx vitest run --project PROVIDER` |

On Neon, wait until one password reset has finished before the next one starts. Otherwise the platform answers HTTP 423.

No connection string, project name or credential belongs in this repository or in a public log.

## Where things are

| Path | Content |
| --- | --- |
| `packages/contracts` | The one source of every wire shape, and the generated OpenAPI, JSON Schema and tool schema files. Each development thread adds schemas, routes, tools, texts and pending names only in its own folder of `src`: `core`, `knowledge` or `phone`. What two folders need is in `base.ts`. After a rebase run `npm run contracts:generate` instead of merging generated files |
| `packages/data-access` | The port, the Neon adapter and the PostgreSQL test adapter. One call is one transaction in one HTTP request |
| `packages/simulators` | The Neon HTTP protocol on a local PostgreSQL, and the two identity providers |
| `ops/db` | Bootstrap, migrations, the deployment check and the database tests |
| `apps/api/src/router.ts` | The order of every request: own address, route, credential kind, own interface, input, database |
| `apps/api/src/operations.ts` | Every database function the Worker may call. A test compares the list with the database |
| `apps/api/src/config.ts` | The settings of one deployment, by name. With one missing, the Worker serves nothing |

## Database (F-03): additions and choices

1. Every function in schema `api` takes and returns one JSON object and starts with `access.require_route`. The deployment check refuses one that does not. Routes are named `rest:<operationId>` and `mcp:<tool>`.
2. The four statements of one call are: statement limit, `access.begin_request`, read-only switch for a read, and the function. Without a context the function is not called.
3. The time of last use is written at most every five minutes, so a read is not a write on each call.
4. `aidar_ctx` reads `ops.tenant_clock` and reads and inserts `ops.receipt`, beyond the table in the Data Design. The deployment check holds the full list of its policies.
5. The census role reads the row version column only. The signing key is inserted by `aidar_ddl`.
6. Extra columns: a grant epoch on the tenant, the named health subjects of a client grant, the account of a device, the grantor of a grant, and the audience, redirect address and PKCE challenge of a client token.
7. Until their steps arrive, a membership of somebody who is not the owner opens no namespace, and a grant limited to record types opens nothing. Both fail closed.
8. A subject that a caller may only write to can not be handed on to a job.
9. Large integers and decimals cross the wire as text.

## Contracts (F-02): additions and choices

1. `POST /api/v1/events` is the REST form of `submit_event`, because step W-02 names it.
2. `POST /api/v1/connections/describe` and `POST /api/v1/connections` are the user step of the authorization profile. The design names the step but no route.
3. The name `recordUrgentNotice` for the urgent notice route was chosen here.
4. The limit of 200 items over a whole health batch is checked by the validator. JSON Schema can not state it.
5. Some value lists were chosen here, for example dispositions, brief states and the reasons an original can not be opened.

## Sign-in (F-04): how it behaves

| Subject | Behaviour |
| --- | --- |
| Credential | `aidar1.<kind>.<value>.<tag>`. The tag is an HMAC over the origin, kind and value. The database keeps a SHA-256 only |
| Identity | Scope `openid` only. Aidar keeps issuer and subject, no name, mail address or provider token |
| Microsoft | Personal and organizational accounts. Issuer, tenant and signing key must agree. The access list decides who gets in |
| Access list | `ALLOWED_USERS`, tested at the sign-in and at every later call (step F-05). Missing means that nobody gets in. See Access-Notes |
| Callback | `/auth/{provider}/callback`, as it is registered at the provider. The former address under `/api/v1` is gone |
| Session | Ends after 7 idle days or 30 days. A new sign-in ends the session this browser held. Sign-out also ends its widgets |
| External AI client | Named by an entry of `AIDAR_MCP_CLIENTS`, or by the address of its metadata document. No secret, exact redirect address, PKCE S256, resource `/mcp`. The person sees the receiving address and gives reading and adding for each person apart. See Slice-Notes 122 to 131 |
| `AIDAR_MCP_CLIENTS` | A list of `{"id", "name", "address", "redirect_uris": [], "source", "checked_on"}`. `address` is shown to the person, `source` is the page of the publisher that states the addresses, `checked_on` is the day on which it was read. An incomplete entry stops the deployment |
| Consent | The request travels as a signed value of ten minutes. A health scope needs named people and the person's own right |
| Tokens | Code 2 minutes, access 1 hour, refresh 30 days. A code or refresh token used twice ends the connection |
| Not built yet | The route proves the credential and answers CAPABILITY_BLOCKED, as do the widget and the health batch |

The authorization state sits behind `AuthorizationStore`. The database is the default. Decision OD-A4 changes only that file and its setting.

## Known limits, logged for a later step

| Limit | Effect | Step |
| --- | --- | --- |
| No request budget yet (`RATE_LIMITED`) | Somebody with a valid provider account can cause database calls by repeated sign-in when they are on the access list. Anybody else is refused before the database | W-02 or before public access |
| No Client ID Metadata Documents, no dynamic registration, no free port for a loopback address | A client must be registered in the settings first | CP-03, CP-04 |
| One credential key, without rotation | A change of the key signs everybody out | DD-06 |
| Expired sessions and tokens stay in the tables | Storage only | W-04 or later |
| A failed sign-in answers with JSON, not with a page | Plain for a person | UX-01 |
| No `ETag` or 304 yet | Slightly more transfer | W-02 |
| A new workspace starts with CAD | The person changes it in the settings | Settings step |
| The Microsoft subject belongs to one app registration | Another registration makes the same person a new account | Before live use |

## Independent review, round 1: PASSED at 236a078

The review found nothing that blocks and logged seven items ([review](https://github.com/TambitionGroup/aidar/pull/6#pullrequestreview-6557462547)). The code is unchanged since then. Each item is settled in the step named here.

| Item | Finding | Settle in |
| --- | --- | --- |
| N1 | Sign-out with a request key that was used before answers UNAVAILABLE and leaves the session open. The revocation must not depend on the receipt | Done in migration 0007: the session is ended first, and the receipt key of a sign-out is the session |
| N2 | `ops.tenant_clock.change_seq` does not advance. Data Design 07 requires it in every committed write | Done in migration 0007: every transaction that leaves an audit row moves the number by one at commit |
| N3 | A repeated approval adds a code and leaves the earlier unused one valid until it expires | Done in migration 0012: the repeated approval revokes the unused codes |
| N4 | A queued job keeps its scope when an account is suspended or a right ends by date | Done in migration 0013: a job acts for one person and holds only what that person holds now |
| N5 | Refusals and token events leave no audit line (TA SAFE-02) | Done in migration 0012, except attempts without a known credential: see Slice-Notes 29 to 31 |
| N6 | A new sign-in ends the earlier session but not its widgets | The step that issues widget credentials |
| N7 | A fresh clone needs the fixtures before the tests | Done: see "Run it" |

## Evidence

The status of each step stands in the pull request, by evidence class, with commit and time. The database base (F-03) also passed on the Neon test project in step CP-02, from Node and not from a Worker. Everything else is evidence of simulation: local PostgreSQL, a protocol emulator and simulated providers. Nothing was run against Google, Microsoft, Cloudflare or a real AI client.

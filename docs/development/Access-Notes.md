# Access list and provider sign-in: notes for the reviewer and for a deployment

Step F-05. Design: AIDAR-ACS-1.0-RC1, Data Design 05 to 07 and API 05B on pull request 2, rows A-80, A-81 and A-84 (A-84 at 3018ba3, in review when this was built). Synthetic people and simulated providers only. No live sign-in was made.

## How it works

| Part | Where | What it does |
| --- | --- | --- |
| Reading the list | `packages/data-access/src/access-list.ts` | Turns each valid entry into the SHA-256 of issuer, line feed and subject. An entry with a mistake in it lets nobody in and is only counted |
| Sending it | `packages/data-access/src/plan.ts` | The digests go with every call, in the order of the list. No table holds the list |
| Sign-in | `apps/api/src/sign-in.ts` | Compares before any call to the database. An account that is not listed leaves no row |
| Every later call | `access.begin_request` in migration 0033 | Tests before any row is changed, also the time of last use. A session, AI client, widget, device or job of an account that is not listed gets no context |
| Codes and refresh tokens | `access.exchange_code`, `access.rotate_refresh` | `invalid_grant`, and nothing is marked as used. When the entry comes back, they work again as long as they have not ended by themselves |
| Jobs | `ops.claim_jobs` and the context of a job | The owner of the workspace, the account of the job and the owner of the source must all be listed. The job waits without a lease and without an attempt |
| Ending a token | `access.revoke_token` | Takes no list. Ending an access must stay possible |
| Log | `apps/api/src/config.ts` | The numbers of valid and invalid entries, and nothing else |

## Decisions and differences

| No. | Decision | Why |
| --- | --- | --- |
| 1 | The former signatures of `begin_request`, `resolve_credential`, `complete_sign_in`, `exchange_code`, `rotate_refresh`, `issue_tokens` and both `claim_jobs` are dropped | A function with one more parameter is a new one, and the old one would still answer without the list (N213) |
| 2 | The list parameter is null by default, and null matches nobody | A caller that forgets it is refused |
| 3 | A trigger writes `access.identity.digest`. The migration fills the rows that exist | Nobody can store an identity with a wrong or missing digest (N217) |
| 4 | `AIDAR_ACCOUNT_LIMIT` and `AIDAR_MICROSOFT_TENANTS` are gone | The list is the limit |
| 5 | The migration changes the present text of each function in named places, and stops when a place is not there exactly once | The functions are long, and a copy would hide what changed |
| 6 | `first_listed` in the context is the local date of the first account, and absent for everybody else | The notice on the end of the client secret needs that day on both pages without another call |
| 7 | The entry of a refused person stands behind the `#` of the address with a mark of 43 characters, and the cookie `__Host-aidar_refused` holds the same mark for five minutes | The page shows the entry only when both agree, so a prepared link shows nothing (N216) |
| 8 | A refused sign-in answers with the address of the page in every case, also when a program and not a browser asked | It is an answer about the person and no error of the request |
| 9 | The start takes `choose=account`, and the provider then lets the person choose the account | Otherwise the provider returns the same refused account at once |
| 10 | The closure job, which needs no entry (ACS 02, rule 6), is not built | It comes with DD-04 |

N223 (a connection that is connected again keeps its `slots_from`) is not part of this step: row A-87 settles it for XO-01.

## Settings of a deployment

Every value is entered as a Secret in the Cloudflare Dashboard. None stands in this repository. `apps/api/wrangler.jsonc` names the required ones.

| Name | Value | When it is missing |
| --- | --- | --- |
| `ALLOWED_USERS` | One entry in each line: `google:SUBJECT` or `microsoft:TENANT:SUBJECT`. A comma or a semicolon separates as well | Nobody gets in |
| `MICROSOFT_SECRET_EXPIRES` | The last day of the client secret, as YYYY-MM-DD | The first listed account reads on Home that the date is not known |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Entered by the Owner | The Worker serves nothing |

Rules for whoever deploys:

1. After every rollback the present list is pasted again. Do not rely on the extra confirmation of Cloudflare: it is documented for the Deployments API only (N214). Until the list is pasted, somebody who was removed can get in again.
2. No rollback to a version from before this step. It does not know the list.
3. `preview_urls` stays false everywhere. `workers_dev` may be true in a test environment only, because its address is on workers.dev (N215).
4. One version serves all traffic. No gradual deployment.
5. The callback address of the environment must stand in the registration of the provider before the first live sign-in. The Owner adds it, and no address is removed.

## Evidence


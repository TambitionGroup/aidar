# Aidar | Access List and Provider Sign-In

AIDAR-ACS-1.0-RC1 • 31 December 2026 • Public technical draft

Companion to AIDAR-TA-1.0-RC7, AIDAR-DD-1.0-RC1 and AIDAR-API-1.0-RC1. It carries out two points of the Owner's instruction of 31 December 2026: who may use Aidar, and the Microsoft registration that exists. Proposed design, not deployment evidence. Nothing in it has been built, configured or tested, and every status is NOT_RUN unless a line says otherwise.

This repository is public. Every client ID, tenant ID, host name, date of expiry and entry in this file is a placeholder in angle brackets. The real values are never written into the repository, a pull request, a log or a chat.

## 01 / What changes

| Subject | Until now | From this revision on |
| --- | --- | --- |
| Who may enter | AIDAR_ACCOUNT_LIMIT, a number. 0 closes registration. A person who once has an account keeps it. | ALLOWED_USERS, a list of provider accounts, checked at sign-in and at every protected request. Not listed means refused. |
| Where it is managed | A deployment setting | The Cloudflare Dashboard, by the Owner. No table, no KV namespace, no admin page. |
| Microsoft account types | AIDAR_MICROSOFT_TENANTS, by default personal accounts only | Personal and organizational accounts are both possible. The list alone decides. |
| Callback address | /api/v1/auth/{provider}/callback | /auth/{provider}/callback, as it is registered |
| End of the client secret | Not watched | A notice on Home from 60 days before the date |

AIDAR_ACCOUNT_LIMIT and AIDAR_MICROSOFT_TENANTS are removed. One list replaces both, so that two settings can never disagree. The list is also the cap on the number of accounts (OD-A7).

## 02 / ALLOWED_USERS

### What an entry is

| Provider | Entry | Example with placeholders |
| --- | --- | --- |
| Google | google:SUBJECT | google:<google-subject> |
| Microsoft | microsoft:TENANT:SUBJECT | microsoft:<tenant-guid>:<microsoft-subject> |

1. SUBJECT is the claim sub of the validated ID token, and TENANT is its claim tid. Both providers define sub as the stable identifier of the account. Aidar already uses issuer and subject as its identity (TA IAM-01).
2. A mail address is never an entry. Microsoft says that email is never to be used for authorization and that preferred_username can change and must not be used for it (source MS1). An address can also be given to another person later. An entry with an address is malformed.
3. A personal Microsoft account has the tenant that Microsoft publishes for all of them, 9188040d-6c67-4c5b-b112-36a304b66dad. An organizational account has the tenant of its organization. A person who is a guest in a second organization is another account there.
4. One entry is one account with its own private workspace. Somebody who is listed with Google and with Microsoft has two separate workspaces, because Aidar never joins two sign-ins by itself (BRD ID-03). So each person lists the one account that they will use.

### How the list is read

1. Entries are separated by a line break, a comma or a semicolon. Spaces around an entry are ignored. TENANT is compared in lower case, SUBJECT exactly as it is.
2. The form is checked strictly: google: and 1 to 255 characters A to Z, a to z, 0 to 9, hyphen or underscore, or microsoft:, a GUID, a colon and the same. There is no wildcard, no domain and no "all".
3. A malformed entry lets nobody in and does not affect the others. A list that is missing, empty or without a valid entry lets nobody in. There is no reading of the list that lets in more than the valid entries.
4. The Worker reads it once per version, builds the issuer from the entry (https://accounts.google.com, or https://login.microsoftonline.com/TENANT/v2.0) and keeps for each entry the SHA-256 digest of issuer, line feed and subject. Only these digests go to the database.
5. No entry and no digest is ever logged, returned by a route, or shown to anyone but the person whom it describes. The log says how many entries are valid and how many are not.

### Where a request is refused

| Way in | Check | Answer when the account is not listed |
| --- | --- | --- |
| Sign-in callback | In the Worker, after the ID token is validated and before any database call. Once more inside access.complete_sign_in. | No account, workspace, session or row is made. The page of section 02, How the Owner learns an entry. |
| Session of the app, all REST routes | access.begin_request | UNAUTHENTICATED, the same as for an ended session |
| MCP access token, all tools | The same function | UNAUTHENTICATED with the resource metadata pointer |
| Code exchange and refresh of an AI client | First line of access.exchange_code and access.rotate_refresh | invalid_grant. Nothing is marked as used, so no grant ends because of it. |
| Widget and device credential | access.begin_request | UNAUTHENTICATED. The widget removes its figures at that refresh. |
| Background job | ops.claim_jobs leaves the job where it is. access.begin_request of a leased job tests again. The job that carries out a requested closure is the one exception (rule 6). | No context, so nothing is read or written. The job waits and counts no attempt. |
| Press on a mail button | It is a REST route | UNAUTHENTICATED, and nothing is woken |

1. The test is one condition inside the transaction that every request already has. It costs no further round trip. Data Design 05 has the functions.
2. The list travels with each call. A call without it is refused for every credential of a person. So a route that is added later cannot forget the test: it gets no context.
3. The account of a job is the owner of its workspace and, for a job that reads a source, also the account that owns the source.
4. The credentials that are not a person's keep their own rule: the scheduled handler, the recovery export, the migration loader and the restore utility (Data Design 06). Revoking a token at the wish of the client also needs no entry, because it only takes access away.
5. The static files of the app are public and hold no data. Everybody can open the sign-in page.
6. The job of a requested closure needs no entry. Its only test is the closure request, which is due or running (Data Design 06). It only deletes, it can read nothing for anybody (Data Design 06, What a closure does), and the person asked for it while they were listed. Otherwise the data of somebody whose entry was removed would stay for good although they had asked for its deletion.

### When an entry is removed

| Subject | What happens |
| --- | --- |
| Time | With the first request that the new version of the Worker serves. A transaction that is already running ends normally. |
| Data of the person | Stays as it is, unread. Removing an entry is no closure and deletes nothing. |
| Sessions, tokens, widget, devices | Refused while the entry is missing. They keep their own time limits. When the entry comes back, those that have not ended work again. |
| Ending them for good | Before the removal the person ends the access in Aidar. For an account that is to be closed the closure of Data Design 06 is the way. A closure that was requested before goes on, and its last day does not move. The person can no longer cancel it in Aidar. Who wants to stop it has to be listed again before that day. |
| Sharing with others | What the person shared with somebody else stays visible to that listed person until the share ends. The other way round the removed person sees nothing. |
| A copy on the person's phone | The app shows no content after a refused request, and deletes its stored copies when the sign-in says not_listed. A phone that never comes online again keeps its copy. No server can change that. |

### How the Owner learns an entry

Nobody knows a subject by heart, and Aidar stores nothing about a refused person. So the refused page itself shows the entry:

1. The person signs in with Google or Microsoft. The Worker validates the token, does not find the account in the list and sends the browser to /?sign_in=not_listed&provider=PROVIDER, with the entry in the part of the address after #. A browser does not send that part to any server. Beside the entry stands a random value of 128 bits, and the same answer sets it as the cookie __Host-aidar_refused, for five minutes, Secure, SameSite=Lax, readable by the page.
2. The page says that this account is not on the list. It shows the entry, with a button to copy it, only when the value in the address equals the cookie. Otherwise it shows the page without an entry and asks the person to sign in again. A link that somebody prepared with the entry of a stranger has no such cookie. In both cases the page removes the part after # from the address and deletes the cookie at once.
3. The person gives the entry to the Owner directly. The Owner adds it only when they know from the person that it is theirs. An entry that arrives by mail from an unknown sender is not added.
4. The Owner adds the line in the Dashboard. The person signs in again.

The entry is an identifier and no secret: it opens nothing without the sign-in at the provider. It is still kept out of the repository, because it stands for a person.

### Setting it in the Cloudflare Dashboard

| Step | Action |
| --- | --- |
| 1 | Workers & Pages, then the Aidar Worker, then Settings, then Variables and Secrets |
| 2 | Add, type Secret, name ALLOWED_USERS. The first value is the word none, which lets nobody in. |
| 3 | Deploy. Cloudflare makes a new version and serves it at once. |
| 4 | Open Aidar, sign in, copy the own entry from the refused page |
| 5 | Edit the secret and paste the whole list, the own entry first. Deploy. |
| 6 | For each further person: paste the whole list with the new line, then Deploy. To remove somebody, paste the list without the line. |

| Kind of the setting | For | Against |
| --- | --- | --- |
| Secret (chosen) | It survives every deployment. It never appears in the configuration, the public build log or the repository. A deployment fails when it is missing (secrets.required). | The Dashboard does not show the value again. The Owner keeps the present list, with the name beside each line, in the own password manager and always pastes the whole list. |
| Plain text variable | The Dashboard shows the list and one line can be changed | A deployment without keep_vars deletes it, and then nobody gets in. The value is readable for everything that can read the settings. |

1. Cloudflare Free allows 64 variables and secrets for one Worker and 5 KB for each (source CF1). A Microsoft entry has about 90 characters, a Google entry about 30, so the list holds about 50 Microsoft or 160 Google accounts. These numbers are calculated with the usual length of a subject.
2. The settings belong to a version of the Worker. A rollback can therefore bring back an older list. Cloudflare asks for an extra confirmation when the value of a secret differs (source CF2). After every rollback the list is pasted again. A rollback to a version from before this list is not allowed, because that version does not know it.
3. One version serves all traffic. No gradual deployment and no version address is used (workers_dev and preview_urls stay false), because an older version would answer with an older list.
4. A list that no longer holds the Owner's own entry locks the Owner out of Aidar and not out of Cloudflare. Pasting the right list repairs it.

## 03 / Microsoft sign-in with the registration that exists

### What Aidar uses of it

| Setting of the registration | Registered | Used by Aidar |
| --- | --- | --- |
| Accounts | Any organization and personal accounts | Both. ALLOWED_USERS decides. |
| Platform | Web | The same. The code is exchanged by the Worker with the client secret. No implicit flow. |
| Authority | common | Fixed in the code: the discovery document of /common/v2.0 |
| Callback | https://<production-host>/auth/microsoft/callback | The same, after the change below |
| User.Read, Mail.Read, offline_access | Present | Not requested. Aidar asks for the scope openid only and keeps no token of Microsoft. |
| Files.Read | Not present | Needed later to read a OneDrive (KD-04, CP-08). Not requested now. Owner decision OD-A12. |

A permission that is present in the registration is not an order to use it. Direct reading of mail or calendars by Aidar stays excluded (Operator Contracts 01 and 04).

### The callback address

The code on the development branch answers at /api/v1/auth/{provider}/callback. Microsoft compares the address exactly, with upper and lower case, and refuses another one with AADSTS50011 (source MS2). The code changes and not the registration, because the registration is shared and a change of it needs the Owner.

1. The callback of both providers is /auth/{provider}/callback. The start stays GET /api/v1/auth/{provider}/start.
2. /auth/* joins the addresses that reach the Worker (run_worker_first in the configuration). Without that line the static shell would answer and every sign-in would end there.
3. The address is built from AIDAR_ORIGIN and the fixed path, never from the request. A deployment that must sign in needs its own address in the registration: https://<test-host>/auth/microsoft/callback for the test environment. A registered address does not prove that something answers there.
4. The old path is removed and not kept as a second one.

### Names of the settings

| Name in the instruction | In Aidar | Kind |
| --- | --- | --- |
| MICROSOFT_CLIENT_ID | The same | Secret |
| MICROSOFT_CLIENT_SECRET | The same | Secret, entered by the Owner only |
| MICROSOFT_TENANT_ID | Not needed. The authority is common. The home tenant of the registration must not be taken as the only permitted issuer. | none |
| MICROSOFT_REDIRECT_URI | Not needed. Built from AIDAR_ORIGIN, so that the two cannot differ. | none |
| MICROSOFT_AUTHORITY | Not needed. Fixed in the code, so that a setting cannot send a sign-in to another server. | none |
| New: MICROSOFT_SECRET_EXPIRES | The last day of the client secret, as YYYY-MM-DD | Secret, because every value of a deployment is private here and a deployment deletes plain variables |
| GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET | As before | Secret |

The configuration in the repository names these settings under secrets.required and gives no value.

### What each sign-in checks

| Rule of the instruction | Design | State on the core branch at 2be0da5, read on 31 December 2026 |
| --- | --- | --- |
| Authorization code with PKCE, state and nonce | All three, held in a signed cookie of ten minutes | Built, tested against simulators only |
| Issuer, audience, expiry, signature | Through a maintained library. The issuer is the template of Microsoft with the tid of the token, and tid must be a GUID. | Built, simulators only |
| Key of the right issuer | The key names an issuer, and it must fit the tenant of the token | Built, simulators only |
| Personal and organizational accounts | Both, decided by the list | Differs: personal only by default |
| Callback equals the registration | /auth/microsoft/callback | Differs |
| Access list | Section 02 | Missing |
| Tokens never in the browser's JavaScript | The browser gets only the HttpOnly session cookie of Aidar | Built |
| Storage and refresh of Microsoft tokens | None is stored, because none is needed for a sign-in | Built |
| Disconnect | Sign out ends the session of Aidar. The consent at Microsoft is removed on the account page of Microsoft or by the organization. | Sign out built |

An organization can forbid its people to consent, or demand its administrator, above all for a new registration without a verified publisher (source MS3). Then the person sees the message of Microsoft, and Aidar reports the sign-in as stopped. Aidar cannot change that.

### The end of the client secret

1. From 60 days before MICROSOFT_SECRET_EXPIRES the first valid entry of ALLOWED_USERS sees one line on Home: the day on which Microsoft sign-in ends, and what to do. From 30 days before it stands under Needs attention, on Home and on the page Needs attention (GET /attention). On the day itself it says that the sign-in ends today, and from the next day that it has ended.
2. A date that is missing or not a date shows the line at once, with the words that the date is not known.
3. The Worker computes it when Home or Needs attention is read. There is no job, table or mail for it. access.begin_request tells only whether the caller is the first entry. The place in the list gives no other right.
4. As a second safety the Owner puts a reminder into the own calendar, 30 days before the date. A person who never opens Aidar would not see the line.
5. Renewal: the second secret place of the registration is kept free. The Owner makes the new secret there, enters it in each of the projects that share the registration, tests a sign-in in each, sets the new date, and deletes the old secret last.

## 04 / One registration for three projects

| Risk | Effect | Measure now |
| --- | --- | --- |
| One client secret in several projects | A leak in one opens the sign-in client of all | Each project keeps it in its own secret store. After a leak all of them change at once. |
| Shared consent | Consent given to one project counts for the registration, so for all | Aidar asks for openid only |
| Permissions added for one project | Every project could then request them | No project changes the registration alone. The Owner approves and tells the others. |
| Name on the consent page | A person who signs in to another project reads the name Aidar | Accepted until each project has its own registration |
| Consent or secret withdrawn | Sign-in stops in all projects at once | Known to the Owner. Google sign-in does not depend on it. |
| Rotation | A project that was forgotten stops | Section 03, renewal, with the old secret deleted last |
| Same subject in all three | Microsoft gives one subject per registration and account. The projects could recognize the same person. | Aidar shares no identity and has its own database, keys and sessions |

### Later: a registration of its own

Prepared and not started. It needs the Owner's approval.

1. The subject of every Microsoft account changes with the registration (source MS1). Without preparation each person would be unknown to the list, and after being listed would get a new and empty workspace. This is the main risk of the move.
2. The Owner makes the new registration for Aidar alone: the same two account types, the callback of each environment, no permission except sign-in.
3. For a limited time Aidar knows both. A person who is signed in with the old one confirms once with the new one. That adds the second identity to the same account, by the act of the person and never by a mail address.
4. The list holds both entries of each person during that time. When everybody has confirmed, the old entries, identities and the old callback go, the last one with the Owner's approval.
5. Step 3 is not part of V1.0. It is designed in detail when the Owner wants the move.

## 05 / What the Owner does by hand

| No. | Action | When | Status |
| --- | --- | --- | --- |
| 1 | Add the test address https://<test-host>/auth/microsoft/callback to the registration, platform Web. Remove none of the existing addresses. | Before the first real sign-in on the test environment | Not done, waits for the Owner |
| 2 | Add https://<test-host>/auth/google/callback to the Google client, and the production address before go-live | The same | Not done, waits for the Owner |
| 3 | Enter MICROSOFT_CLIENT_ID, MICROSOFT_CLIENT_SECRET and MICROSOFT_SECRET_EXPIRES in the Dashboard as Secret, as in section 02. The secret is never sent by chat, mail or GitHub. | The same | Not done, waits for the Owner |
| 4 | Enter ALLOWED_USERS, first none, then the own entry | When step F-05 is on the test environment | Not done, waits for F-05 |
| 5 | Put the reminder of section 03 into the own calendar | With number 3 | Not done, waits for the Owner |

## 06 / Status

| Subject | State on 31 December 2026 |
| --- | --- |
| Configuration | The registration exists, as the Owner reports. This track has not opened it. No address for the test environment is known to be registered. |
| Implementation | The sign-in of step F-04 is built. The list, the callback and the notice of this file are not (step F-05). |
| Automated tests | Those of F-04 passed on simulators. Those of F-05: NOT_RUN. |
| Live sign-in with Microsoft | NOT_RUN. It is not called working before one complete real sign-in has passed (CP-08). |
| Security review | Design under review with this revision. Code: NOT_RUN. |
| Production readiness | Not ready |
| What blocks | F-05, then the actions 1 and 3 of section 05 |

## 07 / Assessment against the requirements

| Point | Finding |
| --- | --- |
| BRD ID-01, ID-02: a successful sign-in is enough, with no invitation and no approval | In conflict with the list. The Owner's instruction of 31 December 2026 is newer and wins. The requirements track records the conflict and changes both rows. |
| Public registration for several users | The structure stays: any number of accounts, each with its own private workspace. Only the entrance is closed to accounts that are not listed. Opening it later means a new decision (OD-A7) and one changed condition. |
| BRD ID-03, no joining of accounts | Kept |
| Isolation | Not changed. The list is a condition before the context and never a replacement for row security. |
| Cost | None. No further request, table, namespace or timer. |

## 08 / Sources read on 31 December 2026

| Ref | Publisher and page |
| --- | --- |
| MS1 | Microsoft. ID token claims reference: sub is pairwise for one application and never reused, oid needs the scope profile, email and preferred_username are not for authorization. https://learn.microsoft.com/entra/identity-platform/id-token-claims-reference |
| MS2 | Microsoft. Redirect URI rules: exact match, no wildcard and no query for registrations with personal accounts, at most 100. https://learn.microsoft.com/entra/identity-platform/reply-url |
| MS3 | Microsoft. User consent and risky applications. https://learn.microsoft.com/entra/identity/enterprise-apps/configure-user-consent and https://learn.microsoft.com/entra/identity/enterprise-apps/configure-risk-based-step-up-consent |
| MS4 | Microsoft. Access tokens, validation for several tenants: issuer template, tid, issuer of the key. https://learn.microsoft.com/entra/identity-platform/access-tokens |
| CF1 | Cloudflare. Workers limits: 64 variables on Free, 5 KB each. https://developers.cloudflare.com/workers/platform/limits/ |
| CF2 | Cloudflare. Rollbacks, and the changelog entry of 20 June 2024 on secrets that differ. https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/ and https://developers.cloudflare.com/workers/platform/changelog/ |
| CF3 | Cloudflare. Environment variables, secrets, and the settings keep_vars and secrets.required. https://developers.cloudflare.com/workers/configuration/environment-variables/ , https://developers.cloudflare.com/workers/configuration/secrets/ and https://developers.cloudflare.com/workers/wrangler/configuration/ |
| CF4 | Cloudflare. Version addresses run an older version against the production resources. https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/ |

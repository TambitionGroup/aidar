// SCR-SIGNIN (UX 21.3). It names no person and links to nothing inside Aidar.
import type { ReactNode } from "react";
import { Mark } from "../icons.tsx";
import { Header, Panel, Table, useApp } from "../parts.tsx";
import { type ProviderName, providerIn } from "../refusal.ts";
import { parseRoute } from "../route.ts";
import type { TextKey } from "../text.ts";
import { LanguageChoice } from "./settings.tsx";

type Problem = { kind: "stopped" | "refused" | "unavailable"; provider: ProviderName };
/** The reason in the address, set by the service when the browser itself had opened a refused address. */
export function problemOf(params: URLSearchParams): Problem | null {
  const kind = (["stopped", "refused", "unavailable"] as const).find((known) => known === params.get("sign_in"));
  return kind ? { kind, provider: providerIn(params) } : null;
}

const ANSWERS: [TextKey, TextKey][] = [
  ["q_learns", "a_learns"],
  ["q_mail", "a_mail"],
  ["q_password", "a_password"],
  ["q_ai", "a_ai"],
];

/** With both or none named, either of the two may still be signed in. */
function useProviderNames() {
  const { t } = useApp().text;
  return ([only, ...more]: ProviderName[]): string => {
    if (!only || more.length > 0) return t("google_or_microsoft");
    return only === "google" ? "Google" : "Microsoft";
  };
}

/** The frame of the pages before the sign-in: no tab bar, no search and no way into Aidar. */
export function Front({ children }: { children: ReactNode }) {
  const { t } = useApp().text;
  return (
    <>
      <Header>
        <div className="header-row">
          <Mark />
          <div className="header-title">
            <h1 tabIndex={-1}>Aidar</h1>
            <p>{t("tagline")}</p>
          </div>
        </div>
      </Header>
      <main id="content" className="bare">
        {children}
      </main>
    </>
  );
}

export function SignIn({ address }: { address: URL }) {
  const { store, state, text } = useApp();
  const { t } = text;
  const nameOf = useProviderNames();
  const problem = problemOf(address.searchParams);
  const route = parseRoute(address);
  const linked = address.pathname !== "/" && address.pathname !== "/home";
  const line = !state.online
    ? t("in_offline")
    : problem
      ? t(`in_${problem.kind}`, { provider: nameOf([problem.provider]) })
      : state.left
        ? t("in_left", { provider: nameOf(state.left) })
        : state.ended
          ? t("in_ended")
          : linked
            ? t(route.screen === "connect" ? "in_client" : "in_link")
            : null;
  const query = new URLSearchParams({ zone: Intl.DateTimeFormat().resolvedOptions().timeZone, locale: text.locale });
  if (linked) query.set("return_to", address.pathname + address.search);
  if (store.wantsAnother()) query.set("choose", "account");
  return (
    <Front>
      {line && (
        <p className="line tone-unknown" role="status">
          {line}
        </p>
      )}
      <section className="panel" aria-label={t("sign_in")}>
        <h2>{t("promise")}</h2>
        {(["google", "microsoft"] as const).map((provider) => (
          <a key={provider} className="button primary wide" href={`/api/v1/auth/${provider}/start?${query}`}>
            {t(`with_${provider}`)}
          </a>
        ))}
        <p>{t("first_time")}</p>
        <p className="muted">{t("same_one")}</p>
      </section>
      <Panel title={t("what_sign_in")}>
        <Table
          label={t("what_sign_in")}
          columns={[
            { head: t("question"), width: 36 },
            { head: t("answer"), width: 64 },
          ]}
          rows={ANSWERS.map(([question, answer]) => ({ id: question, cells: [t(question), t(answer)] }))}
        />
      </Panel>
      <Panel title={t("language")}>
        <LanguageChoice />
      </Panel>
    </Front>
  );
}

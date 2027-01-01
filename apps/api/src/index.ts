import { scheduled } from "@aidar/worker";
import { type App, ConfigurationError, createApp, type Env } from "./config.ts";
import { Refusal, refusal } from "./http.ts";
import { handle } from "./router.ts";

let app: App | undefined; // one deployment, one configuration for the life of the isolate

export default {
  async fetch(request, env, context): Promise<Response> {
    try {
      app ??= await createApp(env);
    } catch (error) {
      console.error(
        JSON.stringify({
          failure: "configuration",
          setting: error instanceof ConfigurationError ? error.message : null,
        }),
      );
      return refusal(new Refusal("UNAVAILABLE"));
    }
    return handle(app, request, (work) => context.waitUntil(work));
  },
  scheduled,
} satisfies ExportedHandler<Env>;

import { execFileSync } from "node:child_process";

// The handler tests run the bundle that a release would upload, not the TypeScript sources.
export default function setup() {
  execFileSync("npm", ["run", "--silent", "build"], {
    stdio: ["ignore", "ignore", "inherit"],
    // The test runner sets NODE_ENV, and with it React would be built for development.
    env: { ...process.env, NODE_ENV: "production", WRANGLER_SEND_METRICS: "false", WRANGLER_HIDE_BANNER: "true" },
  });
}

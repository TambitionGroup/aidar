// The official client of the protocol, connected to the Worker of a suite.
import { schemas } from "@aidar/contracts";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { expect } from "vitest";
import { RESOURCE, type Stack } from "./stack.ts";

// biome-ignore lint/suspicious/noExplicitAny: a result is read freely after the client has validated it.
type Any = any;
/** Connects with the client of the SDK, which checks every structured result against the published schema. */
export async function connect(stack: Stack, token: string) {
  const client = new Client({ name: "simulated-operator", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(RESOURCE), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
    fetch: async (url, init) => {
      const { method = "GET", headers, body } = init ?? {};
      const given = Object.fromEntries(new Headers(headers as HeadersInit));
      return (await stack.worker.fetch(String(url), {
        ...{ method, headers: given },
        ...(typeof body === "string" && { body }),
      })) as unknown as Response;
    },
  });
  await client.connect(transport as never);
  await client.listTools();
  return Object.assign(client, {
    async tool(name: string, args: object = {}): Promise<Any> {
      const result: Any = await client.callTool({ name, arguments: args as Record<string, unknown> });
      expect(JSON.parse(result.content[0].text)).toEqual(result.structuredContent);
      const { code } = result.structuredContent;
      expect(result.isError).toBe(!["OK", "COMMITTED", "REPLAY", "HELD"].includes(code));
      if (result.isError) expect(schemas.ErrorResult.safeParse(result.structuredContent).error).toBeUndefined();
      return result.structuredContent;
    },
  });
}
export type Operator = Awaited<ReturnType<typeof connect>>;

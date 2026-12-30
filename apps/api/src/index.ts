import { scheduled } from "@aidar/worker";

export default {
  async fetch(): Promise<Response> {
    return Response.json(
      { contract: "aidar.v1", code: "NOT_FOUND" },
      { status: 404, headers: { "cache-control": "no-store" } },
    );
  },
  scheduled,
} satisfies ExportedHandler;

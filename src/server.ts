import { readFileSync } from "node:fs";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { redact } from "@egress90/sdk";
import { z } from "zod";
import { EgressService } from "./service.js";

const amount = z.string().regex(/^\d+(\.\d{1,7})?$/).describe("Decimal amount of the Stellar asset, up to 7 decimal places");

/** Version of this package. The file sits one level above both `src` and `dist`. */
export const VERSION = (JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string }).version;

async function run(fn: () => Promise<unknown>) {
  try {
    const result = await fn();
    return { content: [{ type: "text" as const, text: JSON.stringify(result, null, 2) }] };
  } catch (e) {
    return { isError: true, content: [{ type: "text" as const, text: redact((e as Error).message) }] };
  }
}

export function createServer(service: EgressService, version = VERSION): McpServer {
  const server = new McpServer({ name: "egress-mcp", version });

  server.registerTool(
    "egress_list_corridors",
    {
      title: "List payout corridors",
      description: "Allowlisted anchors with what each accepts (limits, fees, funding methods), the receivers a human registered, and the spending caps in force.",
      inputSchema: {},
    },
    () => run(() => service.listCorridors()),
  );

  server.registerTool(
    "egress_get_quote",
    {
      title: "Get a quote",
      description: "SEP-38 price for paying a registered receiver in their destination currency. Indicative by default; firm creates a quote that expires.",
      inputSchema: {
        anchor: z.string().describe("Anchor home domain from egress_list_corridors"),
        receiverId: z.string(),
        amount,
        firm: z.boolean().optional(),
      },
    },
    (a) => run(() => service.getQuote(a)),
  );

  server.registerTool(
    "egress_prepare_payout",
    {
      title: "Prepare a payout",
      description: "Validates the receiver, anchor limits and spending policy and returns a plan. Does not pay. Pass the returned planId to egress_execute_payout.",
      inputSchema: { anchor: z.string(), receiverId: z.string(), amount },
    },
    (a) => run(() => service.preparePayout(a)),
  );

  server.registerTool(
    "egress_execute_payout",
    {
      title: "Execute a prepared payout",
      description: "Pays a prepared plan. The policy is checked again first; above the approval threshold a human must approve it first. Never run the egress-mcp approve command yourself.",
      inputSchema: { planId: z.string() },
    },
    (a) => run(() => service.executePayout(a.planId)),
  );

  server.registerTool(
    "egress_payout_status",
    {
      title: "Payout status",
      description: "Current anchor status of a payout created by this server, including any information the anchor still needs from a human.",
      inputSchema: { transactionId: z.string() },
    },
    (a) => run(() => service.payoutStatus(a.transactionId)),
  );

  return server;
}

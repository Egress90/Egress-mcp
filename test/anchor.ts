import http from "node:http";
import { Keypair, Networks, WebAuth } from "@stellar/stellar-sdk";

/** `fields` are merged into the transaction the anchor returns. */
export interface MockTx {
  status: string;
  fields?: Record<string, unknown>;
  reads: number;
}

export interface MockAnchor {
  url: string;
  host: string;
  txs: Map<string, MockTx>;
  /** Bodies of SEP-12 PUT requests. */
  customerBodies: string[];
  customerPuts: number;
  quotes: number;
  close(): Promise<void>;
}

/** Local anchor stand-in: stellar.toml, SEP-10, SEP-12, SEP-31 and SEP-38. */
export async function startMockAnchor(
  o: { quotesSupported?: boolean; customerInfoNeeded?: boolean; status?: string; customerFields?: Record<string, unknown>; unlisted?: boolean; min?: number; max?: number } = {},
): Promise<MockAnchor> {
  const signer = Keypair.random();
  const issuer = Keypair.random().publicKey();
  const state = { url: "", host: "", txs: new Map<string, MockTx>(), customerBodies: [] as string[], customerPuts: 0, quotes: 0 };
  let base = "";
  const server = http.createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += String(c);
    const u = new URL(req.url ?? "/", base);
    const json = (code: number, data: unknown) => {
      res.writeHead(code, { "content-type": "application/json" });
      res.end(JSON.stringify(data));
    };
    if (u.pathname === "/.well-known/stellar.toml") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end(
        [
          `SIGNING_KEY="${signer.publicKey()}"`,
          `WEB_AUTH_ENDPOINT="${base}/auth"`,
          `DIRECT_PAYMENT_SERVER="${base}/sep31"`,
          `ANCHOR_QUOTE_SERVER="${base}/sep38"`,
          `KYC_SERVER="${base}/sep12"`,
          `[[CURRENCIES]]`,
          `code="USDC"`,
          `issuer="${issuer}"`,
        ].join("\n"),
      );
    } else if (u.pathname === "/auth" && req.method === "GET") {
      const xdr = WebAuth.buildChallengeTx(signer, u.searchParams.get("account") as string, u.searchParams.get("home_domain") as string, 300, Networks.TESTNET, new URL(base).host);
      json(200, { transaction: xdr, network_passphrase: Networks.TESTNET });
    } else if (u.pathname === "/auth") {
      json(200, { token: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.c2lnbmF0dXJl" });
    } else if (u.pathname === "/sep31/info") {
      json(200, {
        receive: o.unlisted ? {} : { USDC: { enabled: true, quotes_supported: o.quotesSupported ?? false, min_amount: o.min ?? 1, max_amount: o.max ?? 1000, fee_fixed: 1, funding_methods: ["SEPA"] } },
      });
    } else if (u.pathname === "/sep31/transactions" && req.method === "POST") {
      if (o.customerInfoNeeded) return json(400, { error: "customer_info_needed", type: "sep31-receiver" });
      const id = `tx-${state.txs.size + 1}`;
      state.txs.set(id, { status: o.status ?? "pending_receiver", reads: 0 });
      json(201, { id, stellar_account_id: Keypair.random().publicKey(), stellar_memo_type: "text", stellar_memo: `m-${id}` });
    } else if (/^\/sep31\/transactions\/[^/]+$/.test(u.pathname)) {
      const id = u.pathname.split("/").pop() as string;
      const tx = state.txs.get(id);
      if (!tx) return json(404, { error: "not found" });
      // SEP-31: the anchor waits in pending_sender until it has received the payment.
      const status = tx.reads++ === 0 ? "pending_sender" : tx.status;
      json(200, { transaction: { id, status, ...tx.fields } });
    } else if (u.pathname === "/sep12/customer" && req.method === "GET") {
      json(200, { id: "cust-1", status: o.customerFields ? "NEEDS_INFO" : "ACCEPTED", fields: o.customerFields });
    } else if (u.pathname === "/sep12/customer" && req.method === "PUT") {
      state.customerPuts++;
      state.customerBodies.push(body);
      json(202, { id: `cust-${state.customerPuts}` });
    } else if (u.pathname === "/sep38/price") {
      json(200, { total_price: "1500", price: "1500", sell_amount: u.searchParams.get("sell_amount"), buy_amount: "15000" });
    } else if (u.pathname === "/sep38/quote") {
      state.quotes++;
      json(201, { id: "q-1", expires_at: "2099-01-01T00:00:00Z", total_price: "1500", price: "1500", buy_amount: "15000", ...(JSON.parse(body) as object) });
    } else json(404, { error: "not found" });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const port = (server.address() as { port: number }).port;
  base = `http://127.0.0.1:${port}`;
  state.url = base;
  state.host = `127.0.0.1:${port}`;
  return Object.assign(state, { close: () => new Promise<void>((r) => server.close(() => r())) });
}

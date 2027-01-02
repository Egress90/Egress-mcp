import http from "node:http";

export interface HorizonStub {
  url: string;
  submissions: number;
  /** What the next submissions get: accepted, refused with HTTP 400, or no clear answer (HTTP 504). */
  mode: "ok" | "reject" | "silent";
  close(): Promise<void>;
}

/** Minimal Horizon stand-in: serves any account and accepts every submitted transaction. */
export async function startHorizonStub(): Promise<HorizonStub> {
  const state = { url: "", submissions: 0, mode: "ok" as HorizonStub["mode"] };
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    res.setHeader("content-type", "application/json");
    if (req.method === "POST") {
      if (state.mode !== "ok") {
        res.statusCode = state.mode === "reject" ? 400 : 504;
        return void res.end(JSON.stringify({ extras: { result_codes: { transaction: "tx_failed" } } }));
      }
      state.submissions++;
      res.end(JSON.stringify({ hash: "f".repeat(64), successful: true, ledger: 1 }));
    } else if (req.url?.startsWith("/transactions/")) {
      res.statusCode = 404;
      res.end("{}");
    } else {
      const id = new URL(req.url ?? "/", "http://x").pathname.split("/").pop();
      res.end(JSON.stringify({ id, account_id: id, sequence: "100", balances: [] }));
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  state.url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return Object.assign(state, { close: () => new Promise<void>((r) => server.close(() => r())) });
}

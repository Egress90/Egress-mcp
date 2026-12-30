import http from "node:http";

export interface HorizonStub {
  url: string;
  submissions: number;
  close(): Promise<void>;
}

/** Minimal Horizon stand-in: serves any account and accepts every submitted transaction. */
export async function startHorizonStub(): Promise<HorizonStub> {
  const state = { url: "", submissions: 0 };
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    res.setHeader("content-type", "application/json");
    if (req.method === "POST") {
      state.submissions++;
      res.end(JSON.stringify({ hash: "f".repeat(64), successful: true, ledger: 1 }));
    } else {
      const id = new URL(req.url ?? "/", "http://x").pathname.split("/").pop();
      res.end(JSON.stringify({ id, account_id: id, sequence: "100", balances: [] }));
    }
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  state.url = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  return Object.assign(state, { close: () => new Promise<void>((r) => server.close(() => r())) });
}

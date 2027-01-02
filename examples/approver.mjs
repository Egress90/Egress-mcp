// A small approver service for the approval webhook, to try it out or to start your own from.
// It keeps requests in memory and asks in the terminal. It has no sign-in, so run it on your own machine only.
//
//   EGRESS_APPROVAL_SECRET=<the server's secret> node examples/approver.mjs
//
// Policy:  approval: { webhook: { url: "http://127.0.0.1:4100/requests",
//                                 decisionUrl: "http://127.0.0.1:4100/decisions/{id}" } }
import http from "node:http";
import { createInterface } from "node:readline";
import { signWebhook, verifyWebhook } from "../dist/index.js";

const secret = process.env.EGRESS_APPROVAL_SECRET ?? "";
if (secret.length < 32) throw new Error("Set EGRESS_APPROVAL_SECRET to the server's secret (at least 32 characters)");
const requests = new Map();

http
  .createServer(async (req, res) => {
    if (req.method === "POST" && req.url === "/requests") {
      let body = "";
      for await (const chunk of req) body += chunk;
      if (!verifyWebhook(secret, "request", body, req.headers["egress-signature"])) return res.writeHead(401).end();
      const request = JSON.parse(body);
      requests.set(request.id, request);
      console.log(`\n${request.summary}\nType "approve ${request.id}" or "reject ${request.id}"`);
      return res.writeHead(204).end();
    }
    const request = requests.get(req.url?.split("/decisions/")[1]);
    if (!request?.decision) return res.writeHead(404).end();
    const { id, planHash, decision } = request;
    const body = JSON.stringify({ id, planHash, decision, approver: process.env.USER ?? "unknown" });
    res.writeHead(200, { "content-type": "application/json", "egress-signature": signWebhook(secret, "decision", body) }).end(body);
  })
  .listen(4100, "127.0.0.1", () => console.log("Waiting for approval requests on http://127.0.0.1:4100"));

createInterface({ input: process.stdin }).on("line", (line) => {
  const [word, id] = line.trim().split(/\s+/);
  const request = requests.get(id);
  if (!request || !["approve", "reject"].includes(word)) return console.log("No such request");
  request.decision = word === "approve" ? "approved" : "rejected";
  console.log(`${request.decision}: ${request.summary}`);
});

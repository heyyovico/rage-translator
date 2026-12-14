#!/usr/bin/env node
import { createServer as createHttpServer } from "node:http";
import { createHttpHandler } from "./http/mcp-fetch.js";
import { VERSION } from "./version.js";

const port = Number(process.env.PORT ?? 8787);
const host = process.env.HOST ?? "0.0.0.0";

const handler = createHttpHandler();

async function toRequest(req: import("node:http").IncomingMessage, hostHeader: string): Promise<Request> {
  const url = `http://${hostHeader}${req.url ?? "/"}`;
  const headers = new Headers();
  for (const [name, value] of Object.entries(req.headers)) {
    if (Array.isArray(value)) headers.set(name, value.join(", "));
    else if (typeof value === "string") headers.set(name, value);
  }
  const method = req.method ?? "GET";
  let body: string | undefined;
  if (method !== "GET" && method !== "HEAD") {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk as Buffer));
    body = Buffer.concat(chunks).toString("utf8");
  }
  return new Request(url, { method, headers, ...(body ? { body } : {}) });
}

const server = createHttpServer((req, res) => {
  void (async () => {
    try {
      const hostHeader = req.headers.host ?? `127.0.0.1:${port}`;
      const response = await handler(await toRequest(req, hostHeader));
      res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
      if (response.body) {
        for await (const chunk of response.body) res.write(chunk);
      }
      res.end();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json; charset=utf-8" });
      }
      res.end(JSON.stringify({ error: "internal_error", message }));
    }
  })();
});

server.listen(port, host, () => {
  process.stderr.write(
    `rage-translator ${VERSION}: http ready on http://${host}:${port}/mcp (POST) and /health\n`,
  );
});

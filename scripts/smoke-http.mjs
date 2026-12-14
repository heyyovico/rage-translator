#!/usr/bin/env node
/*
 * Smoke test over Streamable HTTP: boots the Node HTTP server (the same
 * web-standard handler the Cloudflare Worker uses), then drives it with the
 * official MCP client.
 *
 *   npm run build && npm run smoke:http
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const entry = resolve(here, "..", "dist", "http.js");
const port = Number(process.env.SMOKE_PORT ?? 8799);
// SMOKE_URL targets an already-running server, such as `wrangler dev`:
//   SMOKE_URL=http://127.0.0.1:8811 node scripts/smoke-http.mjs
const base = (process.env.SMOKE_URL ?? `http://127.0.0.1:${port}`).replace(/\/$/, "");
const external = Boolean(process.env.SMOKE_URL);
const log = (...args) => console.log(...args);
const fail = (message) => {
  console.error(`FAIL: ${message}`);
  process.exit(1);
};

const child = external
  ? undefined
  : spawn(process.execPath, [entry], {
      env: { ...process.env, PORT: String(port), HOST: "127.0.0.1" },
      stdio: ["ignore", "ignore", "inherit"],
    });
if (child) process.on("exit", () => child.kill("SIGKILL"));

async function waitForHealth() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`${base}/health`);
      if (response.ok) return response.json();
    } catch {
      // not listening yet
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  fail("server did not answer /health");
}

const health = await waitForHealth();
log(`1. GET /health -> ${health.status} ${health.name}@${health.version}, tools: ${health.tools.join(", ")}`);

const preflight = await fetch(`${base}/mcp`, { method: "OPTIONS" });
log(`2. OPTIONS /mcp -> ${preflight.status}, allow-origin: ${preflight.headers.get("access-control-allow-origin")}`);
if (preflight.status !== 204) fail("expected 204 for the CORS preflight");

const missing = await fetch(`${base}/nope`);
log(`3. GET /nope -> ${missing.status} (unknown path fails cleanly)`);
if (missing.status !== 404) fail("expected 404 for an unknown path");

const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`));
const client = new Client({ name: "rage-translator-smoke-http", version: "0.0.1" });
await client.connect(transport);
const { tools } = await client.listTools();
log(`4. connected over streamable HTTP (stateless); tools: ${tools.map((tool) => tool.name).join(", ")}`);

const prompt = "add the shop and the inventory, swarm it hard, make no mistakes";
const result = await client.callTool({ name: "translate_rage_prompt", arguments: { prompt } });
const first = result.structuredContent ?? JSON.parse(result.content[0].text);
log(`5. translate_rage_prompt(${JSON.stringify(prompt)})`);
log(`   status: ${first.status}`);
log(`   goal: ${first.brief_json?.goal}`);
log(`   workstreams: ${JSON.stringify(first.brief_json?.swarm?.workstreams?.map((w) => `${w.id}:${w.name}`))}`);
if (first.status !== "ready") fail("expected ready");

const clarify = await client.callTool({
  name: "translate_rage_prompt",
  arguments: { prompt: "this is bad" },
});
const clarifyResult = clarify.structuredContent ?? JSON.parse(clarify.content[0].text);
log(`6. translate_rage_prompt("this is bad") -> ${clarifyResult.status}: ${clarifyResult.question}`);
if (clarifyResult.status !== "needs_clarification") fail("expected needs_clarification");

await client.close();
log("\nSMOKE OK (streamable http)");
child?.kill("SIGTERM");

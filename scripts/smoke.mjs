#!/usr/bin/env node
/*
 * Smoke test over stdio: starts the built server as a child process and drives
 * it with the official MCP client, including a needs_clarification round trip.
 *
 *   npm run build && npm run smoke
 */
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const entry = resolve(here, "..", "dist", "index.js");
const log = (...args) => console.log(...args);
const fail = (message) => {
  console.error(`FAIL: ${message}`);
  process.exit(1);
};

const transport = new StdioClientTransport({ command: process.execPath, args: [entry] });
const client = new Client({ name: "rage-translator-smoke", version: "0.0.1" });
await client.connect(transport);

const { tools } = await client.listTools();
log(`1. connected over stdio; tools: ${tools.map((tool) => tool.name).join(", ")}`);
if (tools.length !== 3) fail(`expected 3 tools, got ${tools.length}`);

const prompt = "ok chat I want an island, but not just a circle, a nice little island";
const first = await client.callTool({ name: "translate_rage_prompt", arguments: { prompt } });
const firstResult = first.structuredContent ?? JSON.parse(first.content[0].text);
log(`2. translate_rage_prompt(${JSON.stringify(prompt)})`);
log(`   status: ${firstResult.status}`);
log(`   question: ${firstResult.question}`);
log(`   options: ${firstResult.options.map((option) => `- ${option}`).join(" | ")}`);
if (firstResult.status !== "needs_clarification") fail("expected needs_clarification");

const answer = "rocky cliffs, palm trees and a sandy beach, about 200 units wide";
const second = await client.callTool({
  name: "translate_rage_prompt",
  arguments: { prompt, answer, prior: firstResult },
});
const secondResult = second.structuredContent ?? JSON.parse(second.content[0].text);
log(`3. translate_rage_prompt(prompt, answer: ${JSON.stringify(answer)}, prior)`);
log(`   status: ${secondResult.status}`);
log(`   goal: ${secondResult.brief_json?.goal}`);
log(`   requirements: ${(secondResult.brief_json?.requirements ?? []).map((r) => `${r.id} ${r.statement}`).join(" | ")}`);
log(`   idioms_detected: ${(secondResult.idioms_detected ?? []).map((i) => i.entry_id).join(", ")}`);
if (secondResult.status !== "ready") fail("expected ready after answering");

const rage = await client.callTool({
  name: "translate_rage_prompt",
  arguments: { prompt: "add the shop and the inventory, swarm it hard, make no mistakes" },
});
const rageResult = rage.structuredContent ?? JSON.parse(rage.content[0].text);
log("4. translate_rage_prompt(\"add the shop and the inventory, swarm it hard, make no mistakes\")");
log(`   status: ${rageResult.status}`);
log(`   status: ${rageResult.status} | requirements: ${(rageResult.brief_json?.requirements ?? []).length}`);
log(`   verification steps: ${(rageResult.brief_json?.verification?.steps ?? []).length}`);
log(`   swarm: ${JSON.stringify(rageResult.brief_json?.swarm?.workstreams?.map((w) => w.id + " " + w.name))}`);
if (rageResult.status !== "ready") fail("expected ready for the swarm prompt");

const lookup = await client.callTool({ name: "lookup_idiom", arguments: { phrase: "don't overcook" } });
const lookupResult = lookup.structuredContent ?? JSON.parse(lookup.content[0].text);
log(`5. lookup_idiom("don't overcook") -> ${lookupResult.matches.map((match) => match.id).join(", ")}`);
log(`   instruction: ${lookupResult.matches[0]?.instruction}`);
if (lookupResult.matches.length === 0) fail("expected a lexicon match");

const list = await client.callTool({ name: "list_idioms", arguments: {} });
const listResult = list.structuredContent ?? JSON.parse(list.content[0].text);
log(`6. list_idioms() -> ${listResult.count} entries in ${listResult.categories.length} categories`);
if (listResult.count < 12) fail(`expected at least 12 lexicon entries, got ${listResult.count}`);

log("\nSMOKE OK (stdio)");
await client.close();

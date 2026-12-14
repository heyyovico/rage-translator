import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createServer } from "../src/server.js";
import { TOOL_NAMES } from "../src/tools.js";

async function connect() {
  const server = createServer();
  const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
  await server.connect(serverTransport);
  const client = new Client({ name: "vitest", version: "0.0.0" });
  await client.connect(clientTransport);
  return { client, server };
}

describe("mcp server", () => {
  it("lists the three tools with guidance on when to call them", async () => {
    const { client } = await connect();
    const { tools } = await client.listTools();
    const names = tools.map((tool) => tool.name).sort();
    expect(names).toEqual([TOOL_NAMES.list, TOOL_NAMES.lookup, TOOL_NAMES.translate].sort());

    const translate = tools.find((tool) => tool.name === TOOL_NAMES.translate);
    expect(translate?.description).toContain("needs_clarification");
    expect(translate?.description).toContain("prior");
    expect(translate?.inputSchema.properties).toHaveProperty("prompt");
    expect(translate?.outputSchema?.properties).toHaveProperty("status");
    await client.close();
  });

  it("returns a ready brief through tools/call", async () => {
    const { client } = await connect();
    const result = await client.callTool({
      name: TOOL_NAMES.translate,
      arguments: { prompt: "add the shop and the inventory, swarm it hard" },
    });
    const structured = result.structuredContent as { status: string; brief_json: { requirements: unknown[] } };
    expect(structured.status).toBe("ready");
    expect(structured.brief_json.requirements.length).toBeGreaterThan(0);
    const content = result.content as { type: string; text?: string }[];
    expect(content[0].type).toBe("text");
    expect(JSON.parse(content[0].text ?? "{}").status).toBe("ready");
    await client.close();
  });

  it("round trips a clarification through the tool contract", async () => {
    const { client } = await connect();
    const first = await client.callTool({
      name: TOOL_NAMES.translate,
      arguments: { prompt: "this is bad" },
    });
    const clarify = first.structuredContent as Record<string, unknown> & { status: string; question: string };
    expect(clarify.status).toBe("needs_clarification");

    const second = await client.callTool({
      name: TOOL_NAMES.translate,
      arguments: {
        prompt: "this is bad",
        answer: "the shop buttons do nothing when clicked",
        prior: clarify,
      },
    });
    const ready = second.structuredContent as { status: string; brief_markdown: string };
    expect(ready.status).toBe("ready");
    expect(ready.brief_markdown).toContain("buttons");
    await client.close();
  });

  it("serves lookup_idiom and list_idioms", async () => {
    const { client } = await connect();
    const lookup = await client.callTool({
      name: TOOL_NAMES.lookup,
      arguments: { phrase: "let it cook" },
    });
    const lookupBody = lookup.structuredContent as { matches: { id: string }[] };
    expect(lookupBody.matches[0].id).toBe("let-it-cook");

    const list = await client.callTool({ name: TOOL_NAMES.list, arguments: {} });
    const listBody = list.structuredContent as { count: number; categories: { category: string }[] };
    expect(listBody.count).toBeGreaterThanOrEqual(12);
    expect(listBody.categories.map((category) => category.category)).toContain("verification");

    const filtered = await client.callTool({
      name: TOOL_NAMES.list,
      arguments: { category: "scope" },
    });
    const filteredBody = filtered.structuredContent as { entries: { id: string }[] };
    expect(filteredBody.entries.map((entry) => entry.id)).toContain("dont-overcook");
    await client.close();
  });

  it("rejects an empty prompt at the schema boundary", async () => {
    const { client } = await connect();
    const result = await client.callTool({ name: TOOL_NAMES.translate, arguments: { prompt: "" } });
    expect(result.isError).toBe(true);
    const content = result.content as { type: string; text?: string }[];
    expect(content[0].text ?? "").toMatch(/validation error/i);
    await client.close();
  });
});

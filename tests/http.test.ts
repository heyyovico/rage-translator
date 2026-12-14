import { describe, expect, it } from "vitest";
import { createHttpHandler } from "../src/http/mcp-fetch.js";
import { MemoryRateLimiter } from "../src/rate-limit.js";

const handler = createHttpHandler();

function mcpRequest(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

const initialize = {
  jsonrpc: "2.0",
  id: 1,
  method: "initialize",
  params: {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "vitest", version: "0.0.0" },
  },
};

describe("http handler", () => {
  it("serves a health document with the tool list", async () => {
    const response = await handler(new Request("http://localhost/health"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as { status: string; tools: string[] };
    expect(body.status).toBe("ok");
    expect(body.tools).toContain("translate_rage_prompt");
  });

  it("answers the CORS preflight", async () => {
    const response = await handler(new Request("http://localhost/mcp", { method: "OPTIONS" }));
    expect(response.status).toBe(204);
    expect(response.headers.get("access-control-allow-origin")).toBe("*");
  });

  it("404s an unknown path as JSON, not a crash", async () => {
    const response = await handler(new Request("http://localhost/whatever"));
    expect(response.status).toBe(404);
    expect(response.headers.get("content-type")).toContain("application/json");
  });

  it("405s an unsupported method on /mcp", async () => {
    const response = await handler(new Request("http://localhost/mcp", { method: "PUT" }));
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toContain("POST");
  });

  it("handles an initialize + tools/call round trip with no session state", async () => {
    const initResponse = await handler(mcpRequest(initialize));
    expect(initResponse.status).toBe(200);
    const initBody = (await initResponse.json()) as { result?: { serverInfo?: { name: string } } };
    expect(initBody.result?.serverInfo?.name).toBe("rage-translator");
    expect(initResponse.headers.get("mcp-session-id")).toBeNull();

    const call = await handler(
      mcpRequest({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "translate_rage_prompt", arguments: { prompt: "this is bad" } },
      }),
    );
    expect(call.status).toBe(200);
    const callBody = (await call.json()) as {
      result?: { structuredContent?: { status: string; question?: string } };
    };
    expect(callBody.result?.structuredContent?.status).toBe("needs_clarification");
    expect(callBody.result?.structuredContent?.question).toBeTruthy();
  });

  it("rejects a malformed body without crashing", async () => {
    const response = await handler(
      new Request("http://localhost/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: "{not json",
      }),
    );
    expect([400, 200]).toContain(response.status);
    expect(response.status).not.toBe(500);
  });
});

describe("per-IP rate limit", () => {
  it("allows up to the limit, then answers 429 with Retry-After", async () => {
    const limiter = new MemoryRateLimiter({ limit: 3, windowMs: 60_000, maxKeys: 10 });
    const limited = createHttpHandler({ limiter });
    const headers = { "cf-connecting-ip": "203.0.113.7" };

    for (let attempt = 0; attempt < 3; attempt += 1) {
      const response = await limited(mcpRequest(initialize, headers));
      expect(response.status).toBe(200);
    }

    const blocked = await limited(mcpRequest(initialize, headers));
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toBeTruthy();
    const body = (await blocked.json()) as { error: { message: string } };
    expect(body.error.message).toContain("Rate limit");

    const other = await limited(mcpRequest(initialize, { "cf-connecting-ip": "198.51.100.9" }));
    expect(other.status).toBe(200);
  });

  it("counts per key in a sliding window and forgets old keys", () => {
    const limiter = new MemoryRateLimiter({ limit: 1, windowMs: 1_000, maxKeys: 2 });
    expect(limiter.check("a", 0).allowed).toBe(true);
    expect(limiter.check("a", 10).allowed).toBe(false);
    expect(limiter.check("a", 1_001).allowed).toBe(true);
    limiter.check("b", 1_002);
    limiter.check("c", 1_003);
    expect(limiter.check("d", 1_004).allowed).toBe(true);
  });

  it("reads the client address from the proxy headers it is likely to see", async () => {
    const { clientKey } = await import("../src/rate-limit.js");
    const withCf = new Request("http://x/", { headers: { "cf-connecting-ip": "1.2.3.4" } });
    expect(clientKey(withCf)).toBe("1.2.3.4");
    const withForwarded = new Request("http://x/", { headers: { "x-forwarded-for": "5.6.7.8, 9.9.9.9" } });
    expect(clientKey(withForwarded)).toBe("5.6.7.8");
    expect(clientKey(new Request("http://x/"))).toBe("unknown");
  });
});

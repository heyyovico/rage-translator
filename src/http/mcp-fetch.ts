import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { TOOL_NAMES } from "../tools.js";
import { MemoryRateLimiter, clientKey, type RateLimitOptions } from "../rate-limit.js";
import { createServer } from "../server.js";
import type { Translator } from "../translator/index.js";
import { VERSION } from "../version.js";

export interface HttpHandlerOptions {
  translator?: Translator;
  env?: Record<string, string | undefined>;
  limiter?: MemoryRateLimiter;
  rateLimit?: Partial<RateLimitOptions>;
  corsOrigin?: string;
}

const CORS_HEADERS: Record<string, string> = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers":
    "Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Last-Event-ID",
  "access-control-expose-headers": "Mcp-Session-Id, MCP-Protocol-Version",
  "access-control-max-age": "86400",
};

function withHeaders(response: Response, headers: Record<string, string>): Response {
  const merged = new Headers(response.headers);
  for (const [name, value] of Object.entries(headers)) merged.set(name, value);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers: merged });
}

function json(status: number, payload: unknown, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(payload, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...CORS_HEADERS, ...extra },
  });
}

/**
 * The single HTTP entry: stateless Streamable HTTP over web-standard
 * Request/Response, so the same code serves both a Cloudflare Worker and a
 * plain Node HTTP server. No sessions, no cookies, no per-user state; a fresh
 * MCP server and transport handle each request and are dropped afterwards.
 */
export function createHttpHandler(options: HttpHandlerOptions = {}): (request: Request) => Promise<Response> {
  const limiter = options.limiter ?? new MemoryRateLimiter(options.rateLimit);
  const cors = options.corsOrigin ? { ...CORS_HEADERS, "access-control-allow-origin": options.corsOrigin } : CORS_HEADERS;

  return async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    if (url.pathname === "/health" || url.pathname === "/") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return json(405, { error: "method_not_allowed", allow: "GET, HEAD" }, { allow: "GET, HEAD" });
      }
      return json(200, {
        status: "ok",
        name: "rage-translator",
        version: VERSION,
        tagline: "Say it angry. Ship it calm.",
        transport: "streamable-http",
        stateless: true,
        tools: Object.values(TOOL_NAMES),
        documentation: "https://github.com/heyyovico/ai-translatorrr",
      });
    }

    if (url.pathname !== "/mcp") {
      return json(404, { error: "not_found", paths: ["/mcp", "/health"] });
    }

    if (request.method === "POST") {
      const decision = limiter.check(clientKey(request));
      if (!decision.allowed) {
        return withHeaders(
          json(
            429,
            {
              jsonrpc: "2.0",
              error: {
                code: -32000,
                message: `Rate limit reached (${decision.retryAfterSeconds}s). This endpoint is shared and unauthenticated; run the server locally for heavy use: npx rage-translator-mcp`,
              },
              id: null,
            },
            { "retry-after": String(decision.retryAfterSeconds) },
          ),
          cors,
        );
      }
    }

    if (request.method !== "POST" && request.method !== "GET" && request.method !== "DELETE") {
      return json(
        405,
        { error: "method_not_allowed", allow: "POST, GET, DELETE, OPTIONS" },
        { allow: "POST, GET, DELETE, OPTIONS" },
      );
    }

    const server = createServer({ translator: options.translator, env: options.env });
    const transport = new WebStandardStreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    await server.connect(transport);
    try {
      const response = await transport.handleRequest(request);
      return withHeaders(response, cors);
    } finally {
      void server.close().catch(() => undefined);
    }
  };
}

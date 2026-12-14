import { createHttpHandler } from "./http/mcp-fetch.js";
import { DETERMINISTIC_ENGINE, resolveTranslator } from "./translator/index.js";

/**
 * Cloudflare Worker entry.
 *
 * Module scope runs once per isolate, so it is also where the best-effort
 * per-IP rate limiter lives (one per isolate; see src/rate-limit.ts). The
 * hosted endpoint always runs the keyless deterministic engine: it reads no
 * environment secrets and makes no model calls, whatever a deployment sets.
 */
const handler = createHttpHandler({
  translator: resolveTranslator({ RAGE_TRANSLATOR_ENGINE: DETERMINISTIC_ENGINE }),
  env: {},
});

export default {
  fetch(request: Request): Promise<Response> {
    return handler(request);
  },
};

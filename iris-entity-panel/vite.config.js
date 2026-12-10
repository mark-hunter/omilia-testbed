import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";
import { handleEntityRequest } from "./server/api.mjs";

const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self' data:",
  "connect-src 'self' http://localhost:8093 ws://localhost:8093",
  "frame-ancestors 'self' http://localhost:8080 http://127.0.0.1:8080",
].join("; ");

function apiPlugin() {
  return {
    name: "iris-entity-api",
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const requestUrl = new URL(request.url || "/", "http://localhost");
        if (!requestUrl.pathname.startsWith("/api/v1/entities")) return next();
        const result = await handleEntityRequest(request.method, requestUrl, request.headers.origin);
        response.writeHead(result.status, result.headers);
        response.end(result.status === 204 ? undefined : JSON.stringify(result.body));
      });
    },
  };
}

export default defineConfig({
  plugins: [vue(), apiPlugin()],
  server: {
    host: "127.0.0.1",
    port: 8093,
    strictPort: true,
    cors: { origin: ["null", "http://localhost:8093", "http://127.0.0.1:8093"] },
    headers: {
      "Content-Security-Policy": contentSecurityPolicy,
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
    },
  },
  test: {
    environment: "happy-dom",
    clearMocks: true,
    maxWorkers: 2,
    minWorkers: 1,
  },
});
import { defineConfig } from "vitest/config";
import vue from "@vitejs/plugin-vue";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleEntityRequest, handleTasksRequest } from "./server/api.mjs";
import { DEV_SECURITY_HEADERS, documentHeadersMiddleware } from "./server/dev-headers.mjs";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const port = Number(process.env.PORT || 8093);
const securityHeaders = DEV_SECURITY_HEADERS(port);

function devHeadersPlugin() {
  return {
    name: "iris-dev-security-headers",
    configureServer(server) {
      server.middlewares.use(documentHeadersMiddleware(port));
    },
  };
}

function apiPlugin() {
  return {
    name: "iris-entity-api",
    configureServer(server) {
      server.middlewares.use(async (request, response, next) => {
        const requestUrl = new URL(request.url || "/", "http://localhost");
        const tasksRequest = requestUrl.pathname.startsWith("/api/v1/tasks");
        if (!tasksRequest && !requestUrl.pathname.startsWith("/api/v1/entities")) return next();
        const handler = tasksRequest ? handleTasksRequest : handleEntityRequest;
        const result = await handler(request.method, requestUrl, request.headers.origin);
        response.writeHead(result.status, result.headers);
        response.end(result.status === 204 ? undefined : JSON.stringify(result.body));
      });
    },
  };
}

export default defineConfig({
  plugins: [vue(), devHeadersPlugin(), apiPlugin()],
  server: {
    host: "127.0.0.1",
    port,
    strictPort: true,
    cors: { origin: ["null", "http://localhost:8093", "http://127.0.0.1:8093", "http://localhost:8094", "http://127.0.0.1:8094"] },
    fs: { allow: [projectRoot] },
    headers: securityHeaders,
  },
  test: {
    environment: "happy-dom",
    environmentOptions: { happyDOM: { url: `http://localhost:${port}/` } },
    clearMocks: true,
    maxWorkers: 2,
    minWorkers: 1,
  },
});
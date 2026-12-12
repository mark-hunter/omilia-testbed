import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { handleEntityRequest, handleTasksRequest } from "./api.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist");
const mimeTypes = new Map([
  [".css", "text/css; charset=utf-8"],
  [".html", "text/html; charset=utf-8"],
  [".ico", "image/x-icon"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
]);
const securityHeaders = {
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self' http://localhost:8091 http://localhost:8096; frame-ancestors 'self' http://localhost:8080 http://127.0.0.1:8080",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
};

const server = createServer(async (request, response) => {
  const url = new URL(request.url || "/", "http://localhost");
  if (url.pathname.startsWith("/api/v1/entities") || url.pathname.startsWith("/api/v1/tasks")) {
    const handler = url.pathname.startsWith("/api/v1/tasks") ? handleTasksRequest : handleEntityRequest;
    const result = await handler(request.method, url, request.headers.origin || "");
    response.writeHead(result.status, result.headers);
    response.end(result.status === 204 ? undefined : JSON.stringify(result.body));
    return;
  }
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.writeHead(405, { ...securityHeaders, Allow: "GET, HEAD" });
    response.end();
    return;
  }

  let requestedPath;
  try {
    requestedPath = decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname);
  } catch {
    response.writeHead(400, securityHeaders);
    response.end("Bad request");
    return;
  }
  let filePath = path.resolve(root, `.${requestedPath}`);
  if (!filePath.startsWith(`${root}${path.sep}`)) {
    response.writeHead(404, securityHeaders);
    response.end("Not found");
    return;
  }
  try {
    if (!(await stat(filePath)).isFile()) throw new Error("Not a file");
  } catch {
    if (path.extname(requestedPath)) {
      response.writeHead(404, securityHeaders);
      response.end("Not found");
      return;
    }
    filePath = path.join(root, "index.html");
  }

  try {
    const content = await readFile(filePath);
    response.writeHead(200, {
      ...securityHeaders,
      "Access-Control-Allow-Origin": "*",
      "Cache-Control": "no-store",
      "Content-Length": content.length,
      "Content-Type": mimeTypes.get(path.extname(filePath)) || "application/octet-stream",
    });
    response.end(request.method === "HEAD" ? undefined : content);
  } catch {
    response.writeHead(404, securityHeaders);
    response.end("Not found");
  }
});

const port = Number(process.env.PORT || 8093);
server.listen(port, "127.0.0.1", () => console.log(`Iris entity panel listening at http://localhost:${port}`));
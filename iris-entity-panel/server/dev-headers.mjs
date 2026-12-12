export function DEV_SECURITY_HEADERS(port) {
  return {
    "Content-Security-Policy": [
      "default-src 'self'",
      "script-src 'self' 'unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "font-src 'self' data:",
      `connect-src 'self' http://localhost:8091 http://localhost:8096 ws://localhost:${port}`,
      "frame-ancestors 'self' http://localhost:8080 http://127.0.0.1:8080",
    ].join("; "),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  };
}

export function documentHeadersMiddleware(port) {
  const headers = DEV_SECURITY_HEADERS(port);
  return (request, response, next) => {
    const pathname = new URL(request.url || "/", "http://localhost").pathname;
    const acceptsHtml = request.headers.accept?.includes("text/html");
    const isDocument = ["GET", "HEAD"].includes(request.method) && (acceptsHtml || pathname === "/" || pathname.endsWith(".html"));
    const setHeader = response.setHeader.bind(response);
    response.setHeader = (name, value) => setHeader(name, isDocument && name.toLowerCase() === "cache-control" ? "no-store" : value);

    for (const [name, value] of Object.entries(headers)) response.setHeader(name, value);
    if (isDocument) {
      delete request.headers["if-none-match"];
      delete request.headers["if-modified-since"];
      response.setHeader("Cache-Control", "no-store");
    }
    next();
  };
}
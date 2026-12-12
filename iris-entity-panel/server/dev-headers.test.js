import { describe, expect, it, vi } from "vitest";
import { DEV_SECURITY_HEADERS, documentHeadersMiddleware } from "./dev-headers.mjs";

describe("Iris development security headers", () => {
  it("sets fresh CSP headers and disables conditional caching for HTML documents", () => {
    const request = {
      method: "GET",
      url: "/",
      headers: {
        accept: "text/html",
        "if-none-match": '"cached-e5-document"',
        "if-modified-since": "Thu, 10 Dec 2026 10:00:00 GMT",
      },
    };
    const setHeader = vi.fn();
    const response = { setHeader };
    const next = vi.fn(() => response.setHeader("Cache-Control", "no-cache"));

    documentHeadersMiddleware(8093)(request, response, next);

    expect(request.headers).not.toHaveProperty("if-none-match");
    expect(request.headers).not.toHaveProperty("if-modified-since");
    expect(setHeader).toHaveBeenCalledWith("Cache-Control", "no-store");
    expect(setHeader).toHaveBeenLastCalledWith("Cache-Control", "no-store");
    expect(setHeader).toHaveBeenCalledWith(
      "Content-Security-Policy",
      expect.stringContaining("connect-src 'self' http://localhost:8091 http://localhost:8096 ws://localhost:8093"),
    );
    expect(next).toHaveBeenCalledOnce();
  });

  it("keeps conditional validators for non-document requests while setting security headers", () => {
    const request = {
      method: "GET",
      url: "/api/v1/entities/device",
      headers: { accept: "application/json", "if-none-match": '"api-response"' },
    };
    const setHeader = vi.fn();
    const response = { setHeader };
    const next = vi.fn();

    documentHeadersMiddleware(8094)(request, response, next);

    expect(request.headers["if-none-match"]).toBe('"api-response"');
    expect(setHeader).toHaveBeenCalledWith("Content-Security-Policy", DEV_SECURITY_HEADERS(8094)["Content-Security-Policy"]);
    expect(setHeader).not.toHaveBeenCalledWith("Cache-Control", "no-store");
    expect(next).toHaveBeenCalledOnce();
  });
});
#!/usr/bin/env python3
"""Serve local demonstration HTML and dynamic Room-scoped status JSON."""

import json
import os
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlsplit


PORT = int(os.environ.get("INFO_SOURCE_PORT", "8092"))


class Handler(BaseHTTPRequestHandler):
    def send_cors_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Accept, Content-Type")
        self.send_header("Cache-Control", "no-store")

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_cors_headers()
        self.end_headers()

    def do_GET(self):
        request = urlsplit(self.path)
        query = parse_qs(request.query)
        room_id = query.get("room_id", [""])[0]
        room_alias = query.get("room_alias", [""])[0]

        if request.path == "/status":
            status = "alarm" if "infusion-pump" in room_alias else "warning"
            payload = json.dumps(
                {
                    "room_id": room_id,
                    "room_alias": room_alias,
                    "status": status,
                    "observed_at": int(time.time()),
                    "source": "local simulated information service",
                },
                separators=(",", ":"),
            ).encode()
            self.send_response(200)
            self.send_cors_headers()
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return

        if request.path == "/info":
            payload = b"""<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Independent Room Information</title>
<style>body{font:16px sans-serif;margin:1rem;color:#17212b}main{border-left:4px solid #1976a5;padding:.5rem 1rem}code{overflow-wrap:anywhere}</style></head>
<body><main><h2>Independent information source</h2>
<p>This content is served outside Element and receives explicit Room context.</p>
<p>Room ID: <code id="room-id"></code></p><p>Room alias: <code id="room-alias"></code></p>
<p>This local demonstration does not authorize access based on the supplied context.</p></main>
<script>
const context = new URLSearchParams(location.search);
document.querySelector("#room-id").textContent = context.get("room_id") || "not supplied";
document.querySelector("#room-alias").textContent = context.get("room_alias") || "not supplied";
</script></body></html>"""
            self.send_response(200)
            self.send_cors_headers()
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header(
                "Content-Security-Policy",
                "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
                "frame-ancestors http://localhost:8080 http://127.0.0.1:8080",
            )
            self.send_header("Referrer-Policy", "no-referrer")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return

        self.send_error(404)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Local information source: http://localhost:{PORT}/info", flush=True)
    server.serve_forever()
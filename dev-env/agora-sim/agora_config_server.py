#!/usr/bin/env python3
"""Serve the local, editable Agora Widget Container fixture."""

import json
import os
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit


CONFIG_PATHS = {
    "/widget-containers.json": Path(__file__).with_name("widget-containers.json"),
    "/presentation-endpoints.json": Path(__file__).with_name("presentation-endpoints.json"),
}
PORT = int(os.environ.get("AGORA_SIM_PORT", "8091"))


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
        config_path = CONFIG_PATHS.get(urlsplit(self.path).path)
        if not config_path:
            self.send_error(404)
            return

        try:
            payload = config_path.read_bytes()
            json.loads(payload)
        except (OSError, json.JSONDecodeError) as error:
            self.send_error(500, f"Unable to read Agora configuration: {error}")
            return

        self.send_response(200)
        self.send_cors_headers()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    print(f"Local Agora configuration: http://localhost:{PORT}/widget-containers.json", flush=True)
    server.serve_forever()
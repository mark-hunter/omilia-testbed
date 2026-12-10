#!/usr/bin/env python3
"""Invite the dedicated E5 account to the existing local E3 Rooms and Spaces."""

import json
import os
import time
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen


BASE_URL = os.environ.get("MATRIX_BASE_URL", "http://localhost:8008").rstrip("/")
SERVER_NAME = os.environ.get("MATRIX_SERVER_NAME", "omilia.local")
INVITER_USER = os.environ.get("MATRIX_TEST_USER", "testuser")
INVITER_PASSWORD = os.environ.get("MATRIX_TEST_PASSWORD", "test-password-local-only")
TARGET_USER = os.environ.get("MATRIX_E5_TEST_USER", "iris-e5-verifier")
ROOM_ALIASES = (
    "clinical-hospital",
    "clinical-emergency",
    "clinical-ward-4b",
    "room-triage",
    "room-infusion-pump",
    "operational-operations",
    "operational-medical-devices",
    "room-device-gateway",
)
INVITE_COOLDOWN_SECONDS = 15


def matrix_request(method, path, token=None, payload=None):
    headers = {}
    data = None
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    for attempt in range(6):
        request = Request(f"{BASE_URL}{path}", data=data, headers=headers, method=method)
        try:
            with urlopen(request, timeout=30) as response:
                body = response.read()
                return json.loads(body) if body else {}
        except HTTPError as error:
            try:
                error_body = json.loads(error.read())
            except (ValueError, AttributeError):
                error_body = {}
            if error.code == 429 and attempt < 5:
                try:
                    retry_after_ms = int(error_body.get("retry_after_ms", 1000))
                except (TypeError, ValueError):
                    retry_after_ms = 1000
                backoff_ms = 1000 * (2**attempt)
                time.sleep(min(max(retry_after_ms, backoff_ms), 30000) / 1000)
                continue
            details = error_body.get("errcode", "unknown Matrix error")
            if error.code == 429 and error_body.get("retry_after_ms") is not None:
                details = f"{details}; retry_after_ms={error_body['retry_after_ms']}"
            raise RuntimeError(f"Matrix API request failed ({error.code}, {details})") from None


def room_id_for_alias(token, alias):
    full_alias = quote(f"#{alias}:{SERVER_NAME}", safe="")
    return matrix_request("GET", f"/_matrix/client/v3/directory/room/{full_alias}", token)["room_id"]


def has_membership(token, room_id, user_id, membership):
    encoded_room = quote(room_id, safe="")
    response = matrix_request(
        "GET",
        f"/_matrix/client/v3/rooms/{encoded_room}/members?membership={membership}",
        token,
    )
    return any(event.get("state_key") == user_id for event in response.get("chunk", []))


def main():
    allowed_username_chars = "abcdefghijklmnopqrstuvwxyz0123456789._=-"
    if not TARGET_USER or not TARGET_USER.isascii() or any(char not in allowed_username_chars for char in TARGET_USER):
        raise SystemExit("MATRIX_E5_TEST_USER must be a simple local Matrix username")

    login = matrix_request(
        "POST",
        "/_matrix/client/v3/login",
        payload={
            "type": "m.login.password",
            "identifier": {"type": "m.id.user", "user": INVITER_USER},
            "password": INVITER_PASSWORD,
        },
    )
    token = login["access_token"]
    target_user_id = f"@{TARGET_USER}:{SERVER_NAME}"
    invited = 0
    try:
        for alias in ROOM_ALIASES:
            room_id = room_id_for_alias(token, alias)
            if has_membership(token, room_id, target_user_id, "join") or has_membership(token, room_id, target_user_id, "invite"):
                print(f"Already joined/invited: #{alias}:{SERVER_NAME}", flush=True)
                continue
            if invited:
                time.sleep(INVITE_COOLDOWN_SECONDS)
            matrix_request(
                "POST",
                f"/_matrix/client/v3/rooms/{quote(room_id, safe='')}/invite",
                token,
                {"user_id": target_user_id},
            )
            invited += 1
            print(f"Invited: #{alias}:{SERVER_NAME}", flush=True)
    finally:
        matrix_request("POST", "/_matrix/client/v3/logout", token, {})

    print(f"Invited {target_user_id} to {invited} seeded Room/Space entries; accept invitations through normal Element UI.")


if __name__ == "__main__":
    main()
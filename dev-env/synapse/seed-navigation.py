#!/usr/bin/env python3
"""Create the repeatable E3 clinical and operational Space/Room fixture."""

import json
import os
import struct
import time
import zlib
from urllib.error import HTTPError
from urllib.parse import quote
from urllib.request import Request, urlopen


BASE_URL = os.environ.get("MATRIX_BASE_URL", "http://localhost:8008").rstrip("/")
SERVER_NAME = os.environ.get("MATRIX_SERVER_NAME", "omilia.local")
USERNAME = os.environ.get("MATRIX_TEST_USER", "testuser")
PASSWORD = os.environ.get("MATRIX_TEST_PASSWORD", "test-password-local-only")
ENTITY_EVENT = "net.fhirfactory.harmonia.entity"

ENTITIES = {
    "clinical-hospital": {
        "name": "Northstar Hospital",
        "entityType": "hospital",
        "entityId": "urn:uuid:10000000-0000-4000-8000-000000000001",
        "status": "normal",
        "space": True,
    },
    "clinical-emergency": {
        "name": "Emergency Department",
        "entityType": "department",
        "entityId": "urn:uuid:20000000-0000-4000-8000-000000000001",
        "status": "normal",
        "space": True,
    },
    "clinical-ward-4b": {
        "name": "Ward 4B",
        "entityType": "ward",
        "entityId": "urn:uuid:30000000-0000-4000-8000-000000000001",
        "status": "normal",
        "space": True,
    },
    "room-triage": {
        "name": "Triage Room 1",
        "entityType": "room",
        "entityId": "urn:uuid:40000000-0000-4000-8000-000000000001",
        "status": "warning",
    },
    "room-infusion-pump": {
        "name": "Infusion Pump IP-042",
        "entityType": "device",
        "entityId": "urn:uuid:50000000-0000-4000-8000-000000000001",
        "status": "alarm",
    },
    "operational-operations": {
        "name": "Operations",
        "entityType": "department",
        "entityId": "urn:uuid:60000000-0000-4000-8000-000000000001",
        "status": "normal",
        "space": True,
    },
    "operational-medical-devices": {
        "name": "Medical Devices",
        "entityType": "department",
        "entityId": "urn:uuid:70000000-0000-4000-8000-000000000001",
        "status": "normal",
        "space": True,
    },
    "operational-integration": {
        "name": "Integration Services",
        "entityType": "integration",
        "entityId": "urn:uuid:80000000-0000-4000-8000-000000000001",
        "status": "normal",
        "space": True,
    },
    "room-device-gateway": {
        "name": "Device Gateway",
        "entityType": "device",
        "entityId": "urn:uuid:90000000-0000-4000-8000-000000000001",
        "status": "warning",
    },
    "room-interface-adapter": {
        "name": "Laboratory Interface Adapter",
        "entityType": "integration",
        "entityId": "urn:uuid:a0000000-0000-4000-8000-000000000001",
        "status": "normal",
    },
}

PARENTS = {
    "clinical-hospital": ["clinical-emergency", "clinical-ward-4b"],
    "clinical-emergency": ["room-triage"],
    "clinical-ward-4b": ["room-infusion-pump"],
    "operational-operations": ["operational-medical-devices", "operational-integration"],
    "operational-medical-devices": ["room-infusion-pump", "room-device-gateway"],
    "operational-integration": ["room-interface-adapter"],
}
CANONICAL_PARENTS = {"room-infusion-pump": "clinical-ward-4b"}

AVATAR_COLORS = {
    "hospital": (36, 90, 145),
    "department": (32, 126, 117),
    "ward": (82, 116, 87),
    "room": (119, 88, 153),
    "device": (184, 101, 28),
    "integration": (82, 91, 116),
}


def matrix_request(method, path, token=None, payload=None, data=None, content_type=None):
    headers = {}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"
    if content_type:
        headers["Content-Type"] = content_type
    for attempt in range(10):
        request = Request(f"{BASE_URL}{path}", data=data, headers=headers, method=method)
        try:
            with urlopen(request, timeout=30) as response:
                body = response.read()
                return json.loads(body) if body else {}
        except HTTPError as error:
            if error.code != 429 or attempt == 9:
                raise
            try:
                retry_after_ms = json.loads(error.read()).get("retry_after_ms", 1000)
            except ValueError:
                retry_after_ms = 1000
            time.sleep(min(max(retry_after_ms, 100), 10000) / 1000)


def get_state(token, room_id, event_type, state_key=""):
    path = f"/_matrix/client/v3/rooms/{quote(room_id, safe='')}/state/{event_type}/{quote(state_key, safe='')}"
    try:
        return matrix_request("GET", path, token)
    except HTTPError as error:
        if error.code == 404:
            return None
        raise


def put_state(token, room_id, event_type, content, state_key=""):
    if get_state(token, room_id, event_type, state_key) == content:
        return
    path = f"/_matrix/client/v3/rooms/{quote(room_id, safe='')}/state/{event_type}/{quote(state_key, safe='')}"
    matrix_request("PUT", path, token, content)


def encode_png(rgb):
    width = height = 64
    pixels = bytearray()

    def paint(x, y, color):
        offset = (y * width + x) * 3
        pixels[offset : offset + 3] = bytes(color)

    for _ in range(width * height):
        pixels.extend(rgb)

    white = (255, 255, 255)
    if rgb == AVATAR_COLORS["hospital"]:
        for coordinate in range(19, 45):
            paint(coordinate, 29, white)
            paint(coordinate, 34, white)
            paint(29, coordinate, white)
            paint(34, coordinate, white)
    elif rgb in (AVATAR_COLORS["department"], AVATAR_COLORS["ward"]):
        for x in range(19, 45):
            paint(x, 21, white)
            paint(x, 42, white)
        for y in range(21, 43):
            paint(19, y, white)
            paint(44, y, white)
        for x in (24, 31, 38):
            for y in (27, 35):
                paint(x, y, white)
            paint(x, 27, white)
    elif rgb == AVATAR_COLORS["room"]:
        for x in range(23, 41):
            paint(x, 20, white)
            paint(x, 43, white)
        for y in range(20, 44):
            paint(23, y, white)
            paint(40, y, white)
        for y in range(32, 34):
            paint(36, y, white)
    elif rgb == AVATAR_COLORS["device"]:
        for x in range(19, 45):
            paint(x, 22, white)
            paint(x, 39, white)
        for y in range(22, 40):
            paint(19, y, white)
            paint(44, y, white)
        for x in range(27, 37):
            paint(x, 43, white)
    else:
        for y in range(19, 46):
            paint(21, y, white)
            paint(42, y, white)
        for x in range(21, 43):
            paint(x, 19, white)
            paint(x, 45, white)
        for coordinate in range(25, 39):
            paint(coordinate, coordinate, white)
            paint(63 - coordinate, coordinate, white)

    def chunk(name, content):
        return (
            struct.pack(">I", len(content))
            + name
            + content
            + struct.pack(">I", zlib.crc32(name + content) & 0xFFFFFFFF)
        )

    scanlines = b"".join(b"\x00" + bytes(pixels[row * width * 3 : (row + 1) * width * 3]) for row in range(height))
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", struct.pack(">2I5B", width, height, 8, 2, 0, 0, 0))
        + chunk(b"IDAT", zlib.compress(scanlines))
        + chunk(b"IEND", b"")
    )


def login():
    result = matrix_request(
        "POST",
        "/_matrix/client/v3/login",
        payload={
            "type": "m.login.password",
            "identifier": {"type": "m.id.user", "user": USERNAME},
            "password": PASSWORD,
        },
    )
    return result["access_token"]


def get_room_by_alias(token, alias):
    encoded_alias = quote(f"#{alias}:{SERVER_NAME}", safe="")
    try:
        return matrix_request("GET", f"/_matrix/client/v3/directory/room/{encoded_alias}", token)["room_id"]
    except HTTPError as error:
        if error.code == 404:
            return None
        raise


def create_or_find_rooms(token):
    room_ids = {}
    for alias, entity in ENTITIES.items():
        room_id = get_room_by_alias(token, alias)
        if room_id is None:
            content = {
                "name": entity["name"],
                "preset": "private_chat",
                "room_alias_name": alias,
                "visibility": "private",
            }
            if entity.get("space"):
                content["creation_content"] = {"type": "m.space"}
            room_id = matrix_request("POST", "/_matrix/client/v3/createRoom", token, content)["room_id"]
        room_ids[alias] = room_id
        print(f"{alias}: {room_id}")
    return room_ids


def upload_avatar(token, entity_type):
    query = quote(f"filename=omilia-{entity_type}.png", safe="=&")
    result = matrix_request(
        "POST",
        f"/_matrix/media/v3/upload?{query}",
        token,
        data=encode_png(AVATAR_COLORS[entity_type]),
        content_type="image/png",
    )
    return result["content_uri"]


def apply_fixture(token, room_ids):
    avatars = {}
    for alias, entity in ENTITIES.items():
        room_id = room_ids[alias]
        current_avatar = (get_state(token, room_id, "m.room.avatar") or {}).get("url")
        entity_type = entity["entityType"]
        avatar = avatars.get(entity_type) or current_avatar or upload_avatar(token, entity_type)
        avatars[entity_type] = avatar
        put_state(token, room_id, "m.room.avatar", {"url": avatar})
        put_state(token, room_id, ENTITY_EVENT, {key: entity[key] for key in ("entityType", "entityId", "status")})

    for parent_alias, child_aliases in PARENTS.items():
        parent_id = room_ids[parent_alias]
        for child_alias in child_aliases:
            child_id = room_ids[child_alias]
            put_state(token, parent_id, "m.space.child", {"via": [SERVER_NAME]}, child_id)
            put_state(
                token,
                child_id,
                "m.space.parent",
                {"canonical": CANONICAL_PARENTS.get(child_alias, parent_alias) == parent_alias, "via": [SERVER_NAME]},
                parent_id,
            )


def main():
    supplied_token = os.environ.get("MATRIX_ACCESS_TOKEN")
    token = supplied_token or login()
    try:
        room_ids = create_or_find_rooms(token)
        apply_fixture(token, room_ids)
    finally:
        if not supplied_token:
            matrix_request("POST", "/_matrix/client/v3/logout", token, {})
    print("Navigation fixture is ready. Re-running this command updates the same rooms and state events.")


if __name__ == "__main__":
    main()
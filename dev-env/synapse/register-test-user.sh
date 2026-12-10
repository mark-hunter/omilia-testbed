#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
username="${MATRIX_TEST_USER:-testuser}"
password="${MATRIX_TEST_PASSWORD:-test-password-local-only}"

docker compose --file "${script_dir}/docker-compose.yml" exec -T synapse \
    register_new_matrix_user \
    -c /data/homeserver.yaml \
    -u "${username}" \
    -p "${password}" \
    http://localhost:8008
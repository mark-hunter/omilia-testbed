#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

if [[ -f "${script_dir}/data/homeserver.yaml" ]]; then
    printf 'Synapse configuration already exists at %s\n' "${script_dir}/data/homeserver.yaml"
    exit 0
fi

docker compose --file "${script_dir}/docker-compose.yml" run --rm synapse generate
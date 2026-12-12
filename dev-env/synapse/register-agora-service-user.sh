#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
username="${AGORA_MATRIX_LOCALPART:-agora-publisher}"
password="${AGORA_MATRIX_PASSWORD:-}"
credential_dir="${HOME}/.config/omilia-testbed"
credential_file="${credential_dir}/agora-matrix-service.env"

if [[ ! "${username}" =~ ^[a-z0-9._=-]{1,24}$ ]]; then
    printf 'AGORA_MATRIX_LOCALPART must be a simple local Matrix username.\n' >&2
    exit 2
fi
if [[ -z "${password}" ]]; then
    password="$(openssl rand -hex 32)"
fi
if [[ ! "${password}" =~ ^[A-Za-z0-9_-]{32,128}$ ]]; then
    printf 'AGORA_MATRIX_PASSWORD must be 32-128 URL-safe characters.\n' >&2
    exit 2
fi
if [[ -e "${credential_file}" ]]; then
    printf 'Agora credentials already exist at %s; reuse them rather than registering another identity.\n' "${credential_file}" >&2
    exit 1
fi

mkdir -p "${credential_dir}"
chmod 700 "${credential_dir}"
umask 077
temporary_file="$(mktemp "${credential_dir}/.agora-matrix-service.XXXXXX")"
cleanup() {
    if [[ -n "${temporary_file:-}" && -e "${temporary_file}" ]]; then
        rm -f -- "${temporary_file}"
    fi
}
trap cleanup EXIT
printf 'AGORA_MATRIX_USER=@%s:omilia.local\nAGORA_MATRIX_PASSWORD=%s\n' "${username}" "${password}" > "${temporary_file}"
chmod 600 "${temporary_file}"

docker compose --file "${script_dir}/docker-compose.yml" exec -T synapse \
    register_new_matrix_user \
    -c /data/homeserver.yaml \
    -u "${username}" \
    --no-admin \
    -p "${password}" \
    http://localhost:8008

mv -- "${temporary_file}" "${credential_file}"
temporary_file=""
trap - EXIT
printf 'Registered @%s:omilia.local. Credentials are stored outside the repository at %s (mode 600).\n' "${username}" "${credential_file}"
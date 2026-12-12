#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd -- "${script_dir}/../../../.." && pwd)"
element_dir="${repo_root}/element-web"
patch_dir="${script_dir}/../patches/element-web"
patch_files=("${patch_dir}"/*.patch)

apply_patch() {
    local patch_file="$1"
    shift
    local -a whitespace_options=()
    case "${patch_file##*/}" in
        0003-module-openid-token.patch|0004-module-slash-commands.patch|0005-module-slash-command-api-report.patch)
            whitespace_options=(--ignore-space-change)
            ;;
    esac
    sed -e '$a\' "${patch_file}" | git -C "${element_dir}" apply "${whitespace_options[@]}" "$@"
}

fail_on_conflict() {
    printf 'Element patch does not match the pinned source: %s\n' "$1" >&2
    exit 1
}

case "${1:-apply}" in
    apply)
        for patch_file in "${patch_files[@]}"; do
            if apply_patch "${patch_file}" --reverse --check 2>/dev/null; then
                printf 'Element patch is already applied: %s\n' "${patch_file}"
            elif apply_patch "${patch_file}" --check; then
                apply_patch "${patch_file}"
                printf 'Applied Element patch: %s\n' "${patch_file}"
            else
                fail_on_conflict "${patch_file}"
            fi
        done
        ;;
    check)
        for patch_file in "${patch_files[@]}"; do
            if apply_patch "${patch_file}" --reverse --check 2>/dev/null; then
                printf 'Element patch is applied: %s\n' "${patch_file}"
            elif apply_patch "${patch_file}" --check; then
                printf 'Element patch applies cleanly: %s\n' "${patch_file}"
            else
                fail_on_conflict "${patch_file}"
            fi
        done
        ;;
    revert)
        for ((i = ${#patch_files[@]} - 1; i >= 0; i--)); do
            patch_file="${patch_files[i]}"
            if apply_patch "${patch_file}" --reverse --check 2>/dev/null; then
                apply_patch "${patch_file}" --reverse
                printf 'Reverted Element patch: %s\n' "${patch_file}"
            elif apply_patch "${patch_file}" --check; then
                printf 'Element patch is not applied: %s\n' "${patch_file}"
            else
                fail_on_conflict "${patch_file}"
            fi
        done
        ;;
    *)
        printf 'Usage: %s [apply|check|revert]\n' "$0" >&2
        exit 2
        ;;
esac
#!/usr/bin/env bash
set -euo pipefail

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
repo_root="$(cd -- "${script_dir}/../../../.." && pwd)"
element_dir="${repo_root}/element-web"
patch_file="${script_dir}/../patches/element-web/0001-space-store-module-projections.patch"

apply_patch() {
    sed -e '$a\' "${patch_file}" | git -C "${element_dir}" apply "$@"
}

fail_on_conflict() {
    printf 'Element patch does not match the pinned source: %s\n' "${patch_file}" >&2
    exit 1
}

case "${1:-apply}" in
    apply)
        if apply_patch --reverse --check 2>/dev/null; then
            printf 'Element navigation patch is already applied.\n'
        elif apply_patch --check; then
            apply_patch
            printf 'Applied Element navigation patch.\n'
        else
            fail_on_conflict
        fi
        ;;
    check)
        if apply_patch --reverse --check 2>/dev/null; then
            printf 'Element navigation patch is applied.\n'
        elif apply_patch --check; then
            printf 'Element navigation patch applies cleanly.\n'
        else
            fail_on_conflict
        fi
        ;;
    revert)
        if apply_patch --reverse --check 2>/dev/null; then
            apply_patch --reverse
            printf 'Reverted Element navigation patch.\n'
        elif apply_patch --check; then
            printf 'Element navigation patch is not applied.\n'
        else
            fail_on_conflict
        fi
        ;;
    *)
        printf 'Usage: %s [apply|check|revert]\n' "$0" >&2
        exit 2
        ;;
esac
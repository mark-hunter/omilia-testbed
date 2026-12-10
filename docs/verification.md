# Baseline Verification

## Environment and pins

Verified on Linux x86_64 with Maven `3.9.12`, OpenJDK `25.0.5.1`, and Docker Compose `2.40.3`. The project requires JDK 21 or later and Maven 3.9 or later. Maven provisions Node `v26.15.0` and pnpm `12.18.0`, matching the pinned Element workspace's Node 26 and pnpm 12.18.0 requirements. Element Web is `v1.12.36` at commit `9eb31af15759ebfee2de5466d77a8af6b0a5da17`; the Synapse image is pinned to `matrixdotorg/synapse:v1.166.0`.

## Build and tests

| Command | Result |
|---|---|
| `mvn -pl omilia-client install -DskipTests` | Passed. Frozen pnpm install completed and Element's production web bundle was generated and installed into the local Maven repository. |
| `mvn test` | The upstream Vitest inventory ran through Element's `playwright-screenshots` wrapper and its matching Docker renderer. A complete four-worker run reported 10,298 passed, 31 skipped and 2 timed out; a repeat reported 10,297 passed, 31 skipped and 3 timed out. The timeout failures vary between runs and include the five-second `RoomListStoreV3`, `RoomSkipList`, and `ExportE2eKeysDialog` tests. The command therefore exits non-zero; no tests were skipped to conceal these failures and no upstream tests were changed. |

The Maven test execution sets `CI=true` to select Element's checked-in Linux visual baselines, `TZ=UTC` for deterministic date labels, `NX_DAEMON=false`, and a four-worker limit. The upstream screenshot wrapper starts the Playwright server image matching Element's pinned Playwright version (`1.65.0`). At four workers the browser suites completed without baseline mismatches; the remaining failures were timeouts in CPU-sensitive tests under this VM. Retest on a less constrained machine or in the upstream CI environment before treating the test suite as green.

The successful production build emitted non-fatal upstream webpack warnings (including MapLibre critical-dependency notices, CSS `postcss-calc` parse warnings and asset/entrypoint-size warnings). Maven also emitted a `sun.misc.Unsafe` deprecation warning. Neither prevented the bundle from building.

## Local runtime verification

1. `bash dev-env/synapse/generate-config.sh` generated the local Synapse config and signing key.
2. `docker compose -f dev-env/synapse/docker-compose.yml up -d` started Synapse with SQLite, bound only to `127.0.0.1:8008`.
3. `/_matrix/client/versions` returned HTTP 200 and a Matrix client version list. `bash dev-env/synapse/register-test-user.sh` registered `testuser`; a password login request to `/_matrix/client/v3/login` returned HTTP 200. The login response body, including its access token, was not printed.
4. `mvn -pl omilia-client -Pdev com.github.eirslett:frontend-maven-plugin:2.0.2:pnpm@start-dev-server` started Element's native development server. `http://127.0.0.1:8080/` and `/config.json` both returned HTTP 200; the served config identified `Omilia Testbed` and pointed to `http://localhost:8008` / `omilia.local`.

This verifies the development server and Matrix client API path, not an interactive browser sign-in or a browser-level end-to-end workflow. The test account and HTTP-only local services are for isolated development only; they are not production security settings. The local homeserver is configured not to accept public registrations and the published port is loopback-only.

## Reproduction

From a submodule-aware clone, run `mvn -pl omilia-client install -DskipTests`, then `mvn test` with Docker available. Generate/start the local homeserver and start the Element dev server using the commands in the root `README.md`. `docker compose ... down` stops Synapse and keeps the bind-mounted local data for the next run.
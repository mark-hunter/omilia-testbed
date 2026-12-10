# Omilia Testbed

An experimental Element Web development environment for exploring Harmonia's Agora/Omilia presentation model. Element Web remains pinned as an upstream Git submodule; this E3 prototype keeps its minimal, reproducible source patch outside the submodule and applies it with Maven.

## Prerequisites

- JDK 21 and Maven 3.9 or later
- Docker Engine with the Docker Compose plugin

## Quick start

Clone this repository with its pinned Element Web source:

```bash
git clone --recurse-submodules <repository-url>
cd omilia-testbed
```

Build Element Web and install the locked frontend dependencies. This applies the E3 patch in the submodule worktree; the patch is reversible with `bash omilia-client/src/main/scripts/element-patches.sh revert` and is not committed to Element's history:

```bash
mvn -pl omilia-client compile
```

Do not run `mvn test` for this prototype: it invokes the full upstream suite (10,331 tests). Use the focused checks instead:

```bash
omilia-client/target/node/node --test omilia-client/src/main/modules/omilia-navigation/model.test.js omilia-client/src/main/modules/omilia-navigation/index.test.js
cd element-web
../omilia-client/target/node/node ../omilia-client/target/node/node_modules/pnpm/bin/pnpm.mjs exec vitest run apps/web/src/stores/spaces/SpaceStore.test.ts --maxWorkers=2
cd ..
```

Generate the local Synapse configuration once, start the homeserver, and register a local development user:

```bash
bash dev-env/synapse/generate-config.sh
docker compose -f dev-env/synapse/docker-compose.yml up -d
bash dev-env/synapse/register-test-user.sh
python3 dev-env/synapse/seed-navigation.py
```

The seed command is idempotent: it resolves stable room aliases, then upserts entity metadata, avatars, and Space parent/child relations. It creates clinical and operational hierarchies with the same infusion-pump Room under Ward 4B and Medical Devices.

Start the Element development server:

```bash
mvn -pl omilia-client -Pdev com.github.eirslett:frontend-maven-plugin:2.0.2:pnpm@start-dev-server
```

Open <http://localhost:8080>. The testbed configuration connects to the local Synapse instance at <http://localhost:8008> using the server name `omilia.local`. The test account defaults to `testuser` / `test-password-local-only`; these credentials are for an isolated local experiment only.

Stop Synapse with:

```bash
docker compose -f dev-env/synapse/docker-compose.yml down
```

## Project structure

- The root Maven project provides version pins and aggregates the modules.
- `omilia-client` owns Element Web config, the external navigation module, the reproducible Element patch, and Maven's native pnpm install/build wiring.
- `element-web` is the upstream `v1.12.36` Git submodule; while this prototype is applied, its worktree has a documented local patch, but the gitlink, branch, and upstream history remain unchanged.
- `dev-env/synapse` contains a local-only Matrix homeserver definition and helper scripts; it is environment configuration, not a Maven module.
- `docs` records the upstream integration assessment, E3 navigation findings and maintenance implications, and the remaining E2–E7 experiment sequence.

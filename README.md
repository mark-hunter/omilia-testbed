# Omilia Testbed

An experimental Element Web development environment for exploring Harmonia's Agora/Omilia presentation model. Element Web remains pinned as an upstream Git submodule; the E3/E4 prototypes keep their minimal, reproducible source patches outside the submodule and apply them with Maven.

## Prerequisites

- JDK 21 and Maven 3.9 or later
- Docker Engine with the Docker Compose plugin

## Quick start

Clone this repository with its pinned Element Web source:

```bash
git clone --recurse-submodules <repository-url>
cd omilia-testbed
```

Build Element Web and install the locked frontend dependencies. This applies the ordered E3/E4 patch series in the submodule worktree; the patches are reversible with `bash omilia-client/src/main/scripts/element-patches.sh revert` and are not committed to Element's history:

```bash
mvn -pl omilia-client compile
```

Do not run `mvn test` for this prototype: it invokes the full upstream suite. Use the focused checks instead (Element tests are limited to two workers):

```bash
omilia-client/target/node/node --test omilia-client/src/main/modules/omilia-navigation/model.test.js omilia-client/src/main/modules/omilia-navigation/index.test.js omilia-client/src/main/modules/omilia-widget-containers/model.test.js omilia-client/src/main/modules/omilia-widget-containers/index.test.js
cd element-web
../omilia-client/target/node/node ../omilia-client/target/node/node_modules/pnpm/bin/pnpm.mjs exec vitest run apps/web/src/components/structures/RoomView.test.tsx --maxWorkers=2 -t "room content module callbacks"
../omilia-client/target/node/node ../omilia-client/target/node/node_modules/pnpm/bin/pnpm.mjs exec vitest run apps/web/src/stores/spaces/SpaceStore.test.ts apps/web/src/modules/ExtrasApi.test.tsx --maxWorkers=2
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

For E4, start the two local demonstration services in separate terminals:

```bash
python3 dev-env/agora-sim/agora_config_server.py
```

```bash
python3 dev-env/info-source/info_source_server.py
```

The Agora service reads `dev-env/agora-sim/widget-containers.json` for each request. Edit that file to change configured Room containers; the Element module polls for updates every 15 seconds. The independent information source listens on port 8092 and provides both a sandboxable HTML page and dynamic JSON status data. Both services bind to loopback and are demo-only.

For E5, install/build the independent Vue 3 / PrimeVue application and run its dev server in another terminal:

```bash
mvn -pl iris-entity-panel compile
mvn -pl iris-entity-panel -Pdev com.github.eirslett:frontend-maven-plugin:2.0.2:pnpm@start-iris-dev-server
```

The app is available at <http://localhost:8093> on its own; its standalone context picker can switch between the simulated pump and triage entities. The same app is configured in the Agora fixture for the pump and triage Rooms. See `docs/vue-widget-integration.md` for the context contract, security boundaries, focused checks, and integration assessment.

## E6 — Contextual navigation

E6 adds the framework-independent, versioned navigation representation documented in `harmonia-navigation-contract/README.md`, with the transport and security assessment in `docs/e6-contextual-navigation.md`. The Agora simulator now serves both `widget-containers.json` and `presentation-endpoints.json`. The Iris codebase can run as two independent presentation endpoints from the same Vue application:

Run the following commands in separate terminals:

```bash
PORT=8093 mvn -pl iris-entity-panel -Pdev com.github.eirslett:frontend-maven-plugin:2.0.2:pnpm@start-iris-dev-server
PORT=8094 mvn -pl iris-entity-panel -Pdev com.github.eirslett:frontend-maven-plugin:2.0.2:pnpm@start-iris-dev-server
```

The E6 fixture uses Omilia at <http://localhost:8080>, standalone Iris entity presentation at <http://localhost:8093>, and the independently hosted Iris workflow presentation at <http://localhost:8094>. Embedded Iris navigation is mediated by the Omilia host; standalone cross-application navigation uses registry-resolved deep links. These examples remain simulated and do not provide production authorization.

Start the Element development server:

```bash
mvn -pl omilia-client -Pdev com.github.eirslett:frontend-maven-plugin:2.0.2:pnpm@start-dev-server
```

Open <http://localhost:8080>. The testbed configuration connects to the local Synapse instance at <http://localhost:8008> using the server name `omilia.local`. The test account defaults to `testuser` / `test-password-local-only`; these credentials are for an isolated local experiment only.

Stop the two Python services with `Ctrl+C`, and stop Synapse with:

```bash
docker compose -f dev-env/synapse/docker-compose.yml down
```

## Project structure

- The root Maven project provides version pins and aggregates the modules.
- `omilia-client` owns Element Web config, the external navigation and widget-container modules, the ordered reproducible Element patch series, and Maven's native pnpm install/build wiring.
- `iris-entity-panel` owns the independent Vue/PrimeVue entity panel, its simulated API, and its own Maven-driven pnpm build/test/dev workflows.
- `element-web` is the upstream `v1.12.36` Git submodule; while the prototype patch series is applied, its worktree has documented local changes, but the gitlink, branch, and upstream history remain unchanged.
- `dev-env/synapse`, `dev-env/agora-sim`, and `dev-env/info-source` contain local-only homeserver, configuration, and content-source services; these are environment fixtures, not Maven modules.
- `docs` records the upstream integration assessment, E3 navigation, E4 Widget Container, E5 Vue integration findings, E6 contextual navigation, maintenance implications, and the remaining experiment sequence.

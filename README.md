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

Build Element Web and install the locked frontend dependencies. This applies the ordered E3/E4/E6.2/E6.4/E7 patch series in the submodule worktree; the patches are reversible with `bash omilia-client/src/main/scripts/element-patches.sh revert` and are not committed to Element's history:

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

## E6.2 — Embedded editing and collaboration publication

E6.2 adds a reusable Iris note editor backed by an independent Java Information Service and an Agora-governed publication boundary. Save does not publish; Save and notify and Save and comment request publication only after the Information Service confirms a committed operation. The Java Agora simulator verifies that operation, resolves the entity’s configured Room, applies a separate simulated Themis publication decision, and posts a concise Matrix event as its own service account. Encrypted Rooms are deliberately refused by this prototype.

See [`docs/e6.2-embedded-editing-collaboration-publication.md`](docs/e6.2-embedded-editing-collaboration-publication.md) for the architecture, security and reliability limitations, provisioning instructions, targeted test commands, failure fixtures, and browser evidence.

Run the focused checks from the repository root; do not run the root `mvn test` because it invokes upstream Element tests:

```bash
mvn -pl harmonia-sim-services test
node --test harmonia-collaboration-contract/collaboration-contract.test.js
node --test omilia-client/src/main/modules/omilia-widget-containers/model.test.js omilia-client/src/main/modules/omilia-widget-containers/index.test.js
cd iris-entity-panel && ./node_modules/.bin/vitest run --maxWorkers=2
```

## E6.3 — Rich and interactive Matrix messages

**Status:** Complete — 100% success; accepted after Solution Architect interactive verification.

E6.3 demonstrates Matrix formatted messages rendered through Element's existing sanitizer, plus compact `NAVIGATE` and server-authorized `EXECUTE` controls implemented in an Omilia module. It preserves normal `m.room.message` events and does not implement E7 commands or production Harmonia action processing. See [`docs/e6.3-rich-interactive-messages.md`](docs/e6.3-rich-interactive-messages.md) for the capability matrix, sanitizer findings, setup, security model, focused tests, live event evidence, browser scenario results and screenshots.

With the existing services running, enable and post the demo fixture as described in the E6.3 guide. It uses the configured pump Room and refuses encrypted Rooms; it does not reset Synapse or browser profiles.

## E6.4 — Inline icons

E6.4 extends the trusted Omilia message-action renderer with a small local SVG catalogue selected by semantic identifiers in v2 descriptors. It preserves v1 E6.3 actions and Element's formatted-message sanitizer. The separate icon demo includes contextual navigation, permitted and denied simulated operations, and an icon-only newspaper link to <https://smh.com.au>; see [`docs/e6.4-inline-icons.md`](docs/e6.4-inline-icons.md) for security boundaries, focused checks, and browser verification status.

## E7 — Native `/harmonia` command completion

**Status:** ACCEPTED WITH QUALIFICATIONS by the Solution Architect (simulated Harmonia services, Themis and identity integration; limited command vocabulary; production architecture deferred).

E7 registers `/harmonia` with Element's normal composer and provides dynamic, Room-aware completion for the simulated `entity --type=Node --action=List` operation. Agora independently validates syntax, authenticated identity, managed Room context, membership, and simulated Themis authorization; results are rendered locally and never posted as Matrix events. See [`docs/e7-harmonia-command-completion.md`](docs/e7-harmonia-command-completion.md) for setup, focused checks, security boundaries, and Element limitations.

## Project structure

- The root Maven project provides version pins and aggregates the modules.
- `omilia-client` owns Element Web config, the external navigation, widget-container, contextual-navigation, and message-action modules, the ordered reproducible Element patch series, and Maven's native pnpm install/build wiring.
- `harmonia-sim-services` contains the Java 21 simulated Information Service and Agora publication service; neither service is production Themis or Harmonia Core integration.
- `iris-entity-panel` owns the independent Vue/PrimeVue entity panel, its simulated API, and its own Maven-driven pnpm build/test/dev workflows.
- `element-web` is the upstream `v1.12.36` Git submodule; while the prototype patch series is applied, its worktree has documented local changes, but the gitlink, branch, and upstream history remain unchanged.
- `dev-env/synapse`, `dev-env/agora-sim`, and `dev-env/info-source` contain local-only homeserver, configuration, and content-source services; these are environment fixtures, not Maven modules.
- `docs` records the upstream integration assessment, E3 navigation, E4 Widget Container, E5 Vue integration findings, E6 contextual navigation, E6.2 editing/publication, E6.3 rich/interactive messages, maintenance implications, and the remaining experiment sequence.

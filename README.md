# Omilia Testbed

An experimental Element Web development environment for exploring Harmonia's Agora/Omilia presentation model. Element Web remains an unmodified upstream Git submodule; Maven orchestrates its native Node/pnpm build and the testbed-owned configuration.

## Prerequisites

- JDK 21 and Maven 3.9 or later
- Docker Engine with the Docker Compose plugin

## Quick start

Clone this repository with its pinned Element Web source:

```bash
git clone --recurse-submodules <repository-url>
cd omilia-testbed
```

Build Element Web and install the locked frontend dependencies:

```bash
mvn -pl omilia-client install -DskipTests
```

Run the upstream unit suite. Maven uses Element's own `playwright-screenshots` wrapper and its pinned Docker renderer for visual baselines, sets `CI=true` to select the checked-in Linux references, sets `TZ=UTC` for consistent date labels, and caps Vitest at four workers to reduce resource contention:

```bash
mvn test
```

Generate the local Synapse configuration once, start the homeserver, and register a local development user:

```bash
bash dev-env/synapse/generate-config.sh
docker compose -f dev-env/synapse/docker-compose.yml up -d
bash dev-env/synapse/register-test-user.sh
```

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
- `omilia-client` owns the Element Web config and invokes Element's native pnpm install, build, and Vitest test scripts.
- `element-web` is the upstream `v1.12.36` Git submodule; do not make testbed changes in it without first documenting the affected upstream files.
- `dev-env/synapse` contains a local-only Matrix homeserver definition and helper scripts; it is environment configuration, not a Maven module.
- `docs` records the upstream integration assessment, verification evidence, and recommended E2–E7 experiment sequence.

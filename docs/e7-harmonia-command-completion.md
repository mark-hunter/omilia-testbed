# E7 — Native `/harmonia` Command Completion

**Status:** ACCEPTED WITH QUALIFICATIONS — MVP functional experiment (see [Acceptance record](#acceptance-record))  
**Branch:** `feature/command-completion-in-chat`  
**Pinned Element Web revision:** `9eb31af15759ebfee2de5466d77a8af6b0a5da17` (unchanged)  
**Scope:** One simulated operation, `/harmonia entity --type=Node --action=List`

## Acceptance record

| Item | Record |
| --- | --- |
| Experiment | E7 — Native `/harmonia` Command Completion |
| Decision | **ACCEPTED WITH QUALIFICATIONS** |
| Date | 12 December 2026 |
| Authority | Solution Architect |
| Classification | MVP functional experiment, not a production Harmonia command framework |

### Accepted capabilities

- Native `/harmonia` command integration in Element's composer.
- Progressive resource, parameter and value completion.
- Provider-supplied contextual vocabulary.
- Simulated Role-aware completion.
- Independent execution-time authorisation.
- Successful execution of `/harmonia entity --type=Node --action=List`.
- Local-only result presentation.
- Command interception without Matrix publication.
- Preservation of normal messaging and E3–E6.4 functionality.

### Continuing qualifications

1. **Simulated services:** The Harmonia command service, its vocabulary provider and the synthetic Node results are Agora simulations, not production Harmonia services.
2. **Themis and identity integration:** Role assignment and command authorisation use the local `dev-env/agora-sim/themis-roles.json` fixture with Matrix OpenID identity verification. Production Themis policy, identity integration and Role management are not implemented.
3. **Limited command vocabulary:** Only `entity` / `Node` / `List` is executable. Contextual commands such as `/harmonia referrals --status=pending` remain future capability.
4. **Deferred production architecture:** No production command registry, parser framework, command history, governed collaboration publication or service hardening is implemented. The Element integration remains a reversible patch extension; WYSIWYG-composer completion is not covered.

These qualifications remain open and must be carried forward; they are not closed by this acceptance. The implementation and browser-verification evidence below are preserved unchanged.

### Post-acceptance repository state

- The external Element patches (`0001`–`0005`) were reverted with `omilia-client/src/main/scripts/element-patches.sh revert` after acceptance. The `element-web` submodule remains at `9eb31af15759ebfee2de5466d77a8af6b0a5da17` with a clean working tree; the patch files and patch-management script are retained. Re-apply them with `element-patches.sh apply` (or `mvn -pl omilia-client compile`) before running Omilia.
- The Omilia testbed services were stopped without deleting Synapse data, Matrix identities, Room history or the persistent Chromium profile.
- No E8 or subsequent work has been started.

## Result

E7 registers `/harmonia` with Element's normal composer slash-command registry. Element's existing `CommandProvider` supplies the command suggestion and dispatches progressive argument completions to the Omilia module. The provider obtains the vocabulary from Agora; the browser does not contain the Role-specific resource or parameter catalogue.

The demonstrated operation returns three synthetic Nodes. A concise result/error card is rendered in Element's existing local Room-content slot, remains in the current Room, and is visible only in the initiating browser. The command handler returns no Matrix message content, and the Agora command service never sends a Matrix event.

## Native Element integration and limits

Upstream Element supports slash-command registration and completion through its internal `Commands`/`CommandMap` and `CommandProvider`. Its module API does not expose a public dynamic slash-command registration API, so E7 adds the reversible `element-web/0004-module-slash-commands.patch` extension:

- `ExtrasApi.registerSlashCommand()` registers a validated module command in the normal command map with Element's action category.
- The existing composer continues to parse `/harmonia`; its built-in handling for `/foo` and all existing commands remains unchanged.
- `CommandProvider` refreshes its matcher as it runs and asks the module for suggestions after the exact command name. It replaces the full command text using Element's native selection and keyboard completion behavior.
- `Autocompleter` imposes a three-second provider timeout. E7 caches vocabulary responses by Room for 60 seconds to keep repeat completions responsive; Role changes are therefore reflected after cache expiry or a reload.
- `RoomView` renders the result through E6.4's joined-Room content callback. The card is local React UI, not a timeline event; dismissing it removes the local result.

Element's existing command-name matcher uses `\w` after `/`; `/harmonia` fits that grammar. E7 does not replace the composer or implement its own popup. This patch is a narrow integration extension, not an upstream-general command framework. WYSIWYG-specific completion is not covered; verification targets Element's normal composer. Unknown commands retain Element's existing unknown-command behavior.

## Vocabulary, identity, and Room context

The module uses the documented `ClientApi.requestOpenIdToken()` method. It sends the resulting Matrix OpenID bearer token to Agora and never reads or receives the Matrix access token, password, or server-side Matrix service credentials. Agora verifies the OpenID identity independently on both vocabulary and execution requests; browser-supplied user IDs and Roles are not accepted.

The Role fixture is `dev-env/agora-sim/themis-roles.json`. It is re-read for each request:

- `@testuser:omilia.local` and `@iris-e5-verifier:omilia.local` default to `Engineering`, which grants only `entity:List:Node`.
- Assigning an identity to `Restricted` returns an empty resource vocabulary and denies a manually entered execution with `command_not_authorized`.
- Role data is a local simulation, not production identity or Themis integration. Do not assign access on the basis of Room membership.

The module sends only Element's current `roomId` with the command. Agora resolves that Room against the configured managed-room aliases in `dev-env/agora-sim/widget-containers.json`, verifies the authenticated user's current membership, then applies Themis authorization independently. Membership identifies context but does not grant permission.

The only executable operation is the exact `entity` / `Node` / `List` combination. Agora validates the command and parameters before execution, and distinguishes these response categories:

| Failure | HTTP / code | Result category |
| --- | --- | --- |
| Invalid command | `400 command_invalid` | `validation` |
| Invalid parameter | `400 parameter_invalid` | `validation` |
| Missing/invalid OpenID identity | `401 invalid_identity` | `identity` |
| Unmanaged Room | `404 room_not_managed` | `context` |
| Not joined to the Room | `403 room_membership_required` | `context` |
| Themis denial | `403 command_not_authorized` | `authorisation` |
| Simulated operation failure | `503 command_execution_failed` | `execution` |

The command API is limited to `/api/v1/commands/vocabulary` and `/api/v1/commands/execute`. It accepts no shell, arbitrary operation, Matrix event body, or destination URL. Command execution does not invoke the publication service.

## Run locally

Use the existing testbed setup and persistent Chromium profile from the root `README.md`; do not reset Synapse or existing identities. Ensure the configured managed Rooms and their aliases exist, and run Element at `http://localhost:8080`.

Apply the ordered Element patches and build/copy the modules:

```bash
bash omilia-client/src/main/scripts/element-patches.sh apply
mvn -pl omilia-client compile
```

Start the Java Agora service in a separate terminal; it uses the existing local Matrix service credentials/configuration:

```bash
mvn -pl harmonia-sim-services exec:java -Dexec.mainClass=net.fhirfactory.harmonia.sim.agora.AgoraServerMain
```

Open a joined managed Room and type `/har`, select `/harmonia`, then complete the resource and parameters. The following are both valid:

```text
/harmonia entity --type=Node --action=List
/harmonia entity --action=List --type=Node
```

To demonstrate denial, edit the existing identity's Role in `themis-roles.json` to `Restricted`; no browser-provided Role is involved. To simulate an operation failure, start Agora with `E62_TEST_FAULTS=true` and send this loopback-only fault request without an `Origin` header:

```bash
curl -sS -X POST http://127.0.0.1:8095/api/v1/test/faults \
  -H 'Content-Type: application/json' -d '{"mode":"fail-next-command"}'
```

## Focused verification

Run the focused checks from the repository root; the root README explains why the full upstream Element suite is excluded:

```bash
node --test omilia-client/src/main/modules/omilia-harmonia-commands/model.test.js
mvn -pl harmonia-sim-services test
cd element-web
../omilia-client/target/node/node ../omilia-client/target/node/node_modules/pnpm/bin/pnpm.mjs exec vitest run apps/web/src/autocomplete/CommandProvider.test.ts apps/web/src/modules/ExtrasApi.test.tsx --maxWorkers=2
```

The Java tests cover provider filtering, both parameter orders, manual restricted-role denial, invalid syntax/parameters, identity failures, managed-room resolution, membership, execution faults, and the absence of Matrix sends. The Element tests cover native command registration, collision rejection, and progressive provider dispatch. Browser evidence should additionally confirm that ordinary messages and existing E3–E6.4 behavior remain intact in the persistent test profile.

## Browser evidence

Captured in the existing Chromium profile at `~/snap/chromium/common/omilia-testbed/e5-chromium-profile`; Synapse and existing identities were not reset. The active Room was `#room-infusion-pump:omilia.local`.

| Scenario | Evidence |
| --- | --- |
| Native `/har` completion appears in the existing composer | [Inline completion](e7-harmonia-command-completion.png) |
| Authorized command returns the three synthetic Nodes locally | [Success card](e7-harmonia-command-success.png) |
| Restricted Role hides the resource and denies manual entry | [Authorization denial](e7-harmonia-command-denied.png) |
| Invalid `--type=Device` parameter is categorized as validation | [Validation error](e7-harmonia-command-validation.png) |
| Fault-injected operation failure is categorized as execution | [Execution failure](e7-harmonia-command-execution-failure.png) |

For successful, denied, validation, and fault-injected executions, the observed Room event count stayed at 27 before and after submission, with zero timeline matches for the command text. Cancellation dismissed `Node` completion without publishing; ordinary text remained in the composer with no command suggestions; `/foo` displayed Element's native “Unknown Command” dialog and did not publish unless the user explicitly chooses “Send as message.”

## Limitations

- Vocabulary and Themis are fixtures; the command service is not the production Harmonia framework.
- Vocabulary cache entries last up to 60 seconds per Room, so a Role edit may not immediately remove an already displayed suggestion. Execution always re-authorizes.
- The current operation only demonstrates operational Node listing. No patient/referral command, generic command registry, parser framework, history, Role management, or publication command is implemented.
- Result cards are in-memory and local to one browser. They are intentionally not shared, persisted, or published to Matrix.
- WYSIWYG-specific completion and production auth/service hardening are out of scope.
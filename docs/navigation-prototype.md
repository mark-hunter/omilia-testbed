# E3 — Basic Navigation Prototype

## Objective and scope

This prototype compares Element's native Space/Room hierarchy and Module API with the smallest internal change needed for a second, virtual navigation projection. It uses local Synapse data to represent clinical and operational paths, display each Matrix Room as a Harmonia entity, and show one shared device Room under more than one Space without duplicating its Matrix identity.

E6's navigation-context contract, URLs, and cross-page round trips are explicitly out of scope. The custom entity state is presentation data only; it is not an authorization source and must not carry access tokens or identity credentials.

## Capability assessment

| Requirement | Existing capability | Prototype result |
|---|---|---|
| Clinical and operational hierarchy | Matrix `m.space.child` / `m.space.parent` state and native Element nested-Space navigation | The seed creates `Northstar Hospital > Emergency Department` and `Ward 4B`, plus `Operations > Medical Devices` and `Integration Services`. Rooms are children of their relevant Space. |
| Multi-path Room identity | A Room can have multiple `m.space.parent` relationships | `Infusion Pump IP-042` is one Room ID under both `Ward 4B` and `Medical Devices`; the clinical parent is marked canonical. |
| Entity-specific presentation | Native Matrix room names/avatars; Module API room-header callbacks | `m.room.avatar` gives native lists type-specific PNG icons. The external module reads validated `net.fhirfactory.harmonia.entity` state and renders an updating entity/status badge in the Room header. |
| Alternative Attention projection | Module API supports a Space-panel item and a visible-room callback; core SpaceStore does not use that callback to construct the room list for a module key | A narrow patch lets `SpaceStore` use the callback's room IDs and refresh the active module projection when its panel item changes. The module lists warning/alarm Rooms. |

## Fixture and entity state

Run `python3 dev-env/synapse/seed-navigation.py` after starting the local homeserver and registering the development account. The script resolves stable local room aliases before creating rooms, and on reruns updates the same custom entity state, avatars, and Space relations. It logs in as the configured local user; `MATRIX_BASE_URL`, `MATRIX_SERVER_NAME`, `MATRIX_TEST_USER`, and `MATRIX_TEST_PASSWORD` override the local defaults.

The custom `net.fhirfactory.harmonia.entity` state event has an empty state key and the fields `entityType`, canonical `urn:uuid:` `entityId`, and `status` (`normal`, `warning`, or `alarm`). The client validates these values before presentation. The status projection contains room-like entities in warning/alarm state; unknown or malformed metadata is excluded. Room state remains controlled by Matrix power levels and must not be trusted for clinical or operational access decisions.

## Extension boundary and upstream patch

The external module uses Element's Module API for its room-header callback, panel item, watched room-state snapshots, and visible-room callback. No React bundle is shipped: the module uses `window.React`, which Element exposes as part of the Module API contract before loading configured modules.

Module `load()` must not wait for the Matrix client. `apps/web/src/vector/init.tsx` awaits `ModuleLoader.start()`, which awaits every module's `load()`, before Element renders its first view, including the login screen. An earlier version of this module awaited `waitForClientStarted()` inside `load()`, so a logged-out start deadlocked and Element stayed blank with no console error. The module now registers its callbacks synchronously and starts room watching in the background; `index.test.js` covers this regression.

The pinned revision exposes `getVisibleRoomBySpaceKey`, but `SpaceStore.getSpaceFilteredRoomIds` did not consult it for module-added keys. The patch in `omilia-client/src/main/patches/element-web/0001-space-store-module-projections.patch` therefore changes only:

- `apps/web/src/modules/ExtrasApi.ts` — exports the existing panel-update event so `SpaceStore` can observe module item updates.
- `apps/web/src/stores/spaces/SpaceStore.ts` — returns module-provided visible room IDs for registered panel keys and emits `UPDATE_SELECTED_SPACE` when the active module projection changes.
- `apps/web/src/stores/spaces/SpaceStore.test.ts` — verifies room filtering and active-projection refresh.

`omilia-client/src/main/scripts/element-patches.sh` has `check`, idempotent ordered `apply`, and reverse-order `revert` actions for the external patch series. Maven applies the series during `initialize`; the Element submodule worktree is therefore dirty during the experiment, while the pinned gitlink, branch, and upstream history remain unchanged. A source-context mismatch fails fast. This E3-specific projection patch remains separate from E4's Room-content slot patch. The experiment does not create a fork, branch, or commit; a maintained fork should be proposed for architect review only if these narrow patches become ongoing product requirements.

## Run and verify

1. Build with `mvn -pl omilia-client compile`. This applies the patch, provisions locked frontend dependencies, copies `config.json` and the module into Element's web root, and builds the app.
2. Start Synapse, register the local test user, then run `python3 dev-env/synapse/seed-navigation.py` twice to check that aliases and relationships are reused.
3. Use Synapse's authenticated `/_matrix/client/v1/rooms/{roomId}/hierarchy` endpoint from the hospital and operations room IDs printed by the seeder to inspect the two native hierarchies and verify the shared infusion-pump room ID.
4. Start Element with the dev profile, open <http://localhost:8080>, and verify native Space navigation, type-specific icons, Room header status, and the `Attention` panel item.
5. Run the module tests (`model.test.js`, `index.test.js`) and the targeted `SpaceStore.test.ts` with `--maxWorkers=2` (commands are in the root `README.md`). Do not run `mvn test`; it launches the full upstream suite.

## Verification status

| Check | Result |
|---|---|
| Synapse fixture (seed run twice, `/hierarchy` API) | Passed: clinical and operational trees as designed; the infusion pump has one Room ID under both Ward 4B (canonical) and Medical Devices; reruns reuse the same rooms and skip unchanged state. |
| Module tests (`node --test`, model and module) | Passed 7/7. The startup-regression test fails against the earlier deadlocking module. |
| `SpaceStore.test.ts` with the patch (Vitest, 2 workers) | Passed 75/75, including the module-projection case. |
| Dev server serves `config.json` (with `modules`) and the module files | Passed. |
| Browser UI (login, Attention projection, Space filtering, header badge) | Passed on 2026-12-10 against the corrected module (one headless Playwright Chromium run, one worker; details below). Two earlier runs stopped at a blank page because of the startup deadlock described above. |

### Browser verification (2026-12-10)

One session was run against the dev server (`localhost:8080`, patched Element `9eb31af`, served module identical to `omilia-client/src/main/modules/omilia-navigation/`) and the seeded local Synapse, using the existing Playwright Chromium 1254 headless shell, `playwright-core` 1.65.0, one browser instance and no test runner. No browser was downloaded, and the upstream Vitest and Playwright suites were not run. The dev build was allowed to settle before the run; the dev server reported only the known upstream type-check errors in files the patch does not touch.

| Behaviour | Result | Observed evidence |
|---|---|---|
| Element loads normally | Passed | The login form rendered 2 s after navigation; password login reached the Space panel and the native home view ("Welcome testuser"). |
| Attention projection | Passed | The module's `Attention` item (⚑) appears in the Space panel below the native Spaces; selecting it lists exactly Device Gateway, Infusion Pump IP-042 and Triage Room 1, and not the normal-status Laboratory Interface Adapter. |
| Clinical Space navigation | Passed | `Northstar Hospital` lists Infusion Pump IP-042 and Triage Room 1 from its descendant Spaces, and not Device Gateway. |
| Operational Space navigation | Passed | `Operations` lists Laboratory Interface Adapter, Device Gateway and Infusion Pump IP-042, and not Triage Room 1. The infusion pump appears under both projections as the same Room (`#room-infusion-pump:omilia.local`). |
| Entity/status badge in Room header | Passed | Opening the infusion pump from the Operations room list shows a red `device · Alarm` badge next to Element's native header buttons; the header avatar is the seeded device image served from Synapse media (`/_matrix/media/v3/thumbnail/omilia.local/…`). |
| Ordinary Matrix navigation | Passed, with one harness failure | The native Home meta-space, both nested Spaces (with their expand controls) and the room list remain usable. The pump Room opened from the native list shows the normal timeline, "Invite to Operations" and the message composer. A scripted second click on Laboratory Interface Adapter timed out after 30 s because Element's native "Back up your chats" recovery-key popover covered the top of the room list; the check script did not dismiss the popover's `Not now` button. This is a test-harness limitation, not a navigation defect, and was not retried. |
| Console errors | No module errors | 23 browser console messages were captured, and none came from `omilia-navigation`. They are an expected 403 guest-registration attempt (guest access is disabled in the local Synapse), React 19 `element.ref` deprecation warnings from upstream components, a permissions-policy notice for `unload`, and resource 404s whose URLs were not captured (the optional `config.localhost.json`, which Element requests before `config.json`, is a known 404 in this setup). The script's keyword filter matched the guest-registration stack (`Module.loadSession`) and the React warnings and reported them as a failure; this is a filter false positive. |

After the run, the browser closed, and the dev server and all its child processes were stopped (port 8080 closed). Screenshots of the login, home, Attention, clinical, operational and Room-header views were captured in the session's scratch directory and are not committed.

To repeat the UI check manually, copy the module (`mvn -pl omilia-client generate-resources`), start the dev server, log in as `testuser`, dismiss Element's first-login recovery-key prompt, and confirm: (1) `Attention` lists Triage Room 1, Infusion Pump IP-042 and Device Gateway, but not Laboratory Interface Adapter; (2) `Northstar Hospital` shows Triage and the infusion pump but not Device Gateway; (3) `Operations` shows the infusion pump and Device Gateway but not Triage; (4) the infusion-pump Room header shows `device · Alarm` and the seeded device avatar.

## Known limitations

- The Module API is partly alpha and may change independently of the pinned Element application.
- The custom state is editable by users with sufficient room power and is not authoritative clinical data.
- The virtual projection is a small internal SpaceStore patch, not a fully general-purpose third-party projection API.
- The fixture is local development data only; it does not model production homeserver federation, clinical authorization, or data retention.
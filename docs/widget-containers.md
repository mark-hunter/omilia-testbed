# E4 — Persistent Widget Containers

## Objective and result

This experiment adds multiple persistent presentation containers to Agora-managed Rooms while leaving Element's normal timeline, composer, and unmanaged Room behavior in place. The fixture uses simulated Agora configuration and independently hosted local content; it is not a production authorization or clinical-information system.

The selected approach is an external Element Module API module plus one narrow Element Room-body extension. Container definitions live in `dev-env/agora-sim/widget-containers.json`, not in Matrix Room state and not in React component definitions. The configured pump Room shows a status feed, an independently hosted iframe, and a notice; the triage Room has a separate status feed and notice.

## Element capability assessment

| Existing capability | Reuse and limitation |
|---|---|
| Native Matrix Widgets | Element's AppsDrawer and Room widget presentation already support Matrix Widgets. Widget definitions are Room state, widget presentation/layout is partly per-user, users receive widget consent prompts, and Element's pinned/top presentation is limited to three pinned widgets. This is appropriate for native Matrix Widgets, but not for Agora-governed container identity, ordering, enabled state, or non-widget content. The experiment does not create or alter widget state. |
| Widget Module API | The available API exposes listing/moving native widgets, not a persistent Room-body presentation slot. It does not govern external containers or provide their lifecycle. |
| Element Module API 2.5.0 | Provides Space panel items, visible-room callbacks, Room header button callbacks, and credits attributions. It has no Room-body/timeline insertion callback. Header buttons are too constrained for persistent, multi-container content. |
| Room layout | `RoomView`'s timeline branch places the auxiliary panel, pinned-message banner, timeline, status area, and composer in order. A slot between the auxiliary panel and pinned-message banner keeps containers above the conversation without replacing timeline or composer behavior. |
| Embedded web content | A cross-origin `iframe` can host independently implemented content. A JSON status feed can instead be fetched by the module with `credentials: "omit"` and rendered as inert text. Neither approach automatically receives the Matrix Widget API. |

The external module uses `window.React`, as the E3 module does. It does not bundle Vue, PrimeVue, or a second React runtime. Native Matrix Widget communication mechanisms are not assumed for these independently hosted sources.

## Configuration and presentation behavior

The local configuration service at `http://localhost:8091/widget-containers.json` reads its JSON file on every request and sends `Cache-Control: no-store`. The module polls it every 15 seconds. The minimal schema includes a Room alias, container `id`, `type`, `title`, `source`, `order`, `enabled`, `presentation.collapsed`, `presentation.height`, and `refreshSeconds`.

The module validates the configuration, rejects unknown types, duplicate IDs, unsafe or non-allowlisted content URLs, URL credentials, and token/auth/secret-like query parameter names. It resolves configured aliases through the unauthenticated Matrix room-directory endpoint, then selects containers by the resolved Room ID. Failure to load Agora configuration clears the current managed presentation (fail closed). Unmanaged Rooms resolve to no containers.

The panel is rendered only in the joined Room timeline, above pinned messages. Its height is limited to 35% of the viewport with internal scrolling; individual content areas also have bounded heights. Each container has its own refresh and expand/collapse controls; a panel-wide collapse/expand control is also available. Status feeds refresh independently, iframes reload on their configured interval or manual refresh, and notices are static text. The message timeline and composer remain the normal Element components below the panel.

Agora configuration is the intended presentation state. A user's collapsed/expanded choice is local UI state stored in `localStorage`, keyed by both Room ID and container ID; it does not change Agora configuration or Matrix Room state. Returning to a Room uses its matching containers and its own UI-state keys. The callback's React host is keyed by Room ID so a Room switch remounts the presentation and drops prior Room content.

## Independent content and security boundary

`dev-env/info-source/info_source_server.py` is an independently implemented local source. Its HTML page reads explicit `room_id` and `room_alias` query parameters and displays them as text; its JSON endpoint returns dynamic, simulated status data. The server does not treat either value as proof of authorization.

Iframe content is restricted to configured allowed origins and rendered with `sandbox="allow-scripts"`, without `allow-same-origin`, `allow-forms`, or Matrix credentials. It also uses `referrerPolicy="no-referrer"`. Status requests use `credentials: "omit"`; Agora configuration and public alias resolution do likewise. The module does not expose a Matrix client bridge or token to embedded content. Room IDs/aliases in the content URL are context only, not credentials. The demo's wildcard CORS and HTTP endpoints are for loopback development only.

Configuration and client-side validation are not authorization controls. Sensitive production content would still require an independently enforced authorization and lifecycle contract in its source service, plus review of URL/referrer logging, origin policy, CSP, and data retention. The local storage collapse key is presentation state only and must not be used for access decisions.

## External patch inventory and maintenance

The pinned Element revision remains unchanged. `omilia-client/src/main/scripts/element-patches.sh` checks/applies patches in lexical order and reverts them in reverse order. Maven applies the series at `initialize`; `revert` returns the submodule worktree to its upstream baseline. No submodule changes are committed.

| Patch | Upstream file | Purpose and maintenance implication |
|---|---|---|
| `0001-space-store-module-projections.patch` | `apps/web/src/modules/ExtrasApi.ts` | Exports the existing Space-panel update event so the E3 projection can observe changes. |
| `0001-space-store-module-projections.patch` | `apps/web/src/stores/spaces/SpaceStore.ts` | Uses module-provided visible Room IDs for the Attention projection and refreshes the active projection. |
| `0001-space-store-module-projections.patch` | `apps/web/src/stores/spaces/SpaceStore.test.ts` | Tests the E3 module projection and active-space refresh. |
| `0002-room-content-module-slot.patch` | `apps/web/src/modules/ExtrasApi.ts` | Adds implementation-only Room content callback registration; the public Module API package is unchanged. Recheck this API boundary on every upstream update. |
| `0002-room-content-module-slot.patch` | `apps/web/src/components/structures/RoomView.tsx` | Renders callbacks between the auxiliary panel and pinned-message banner only for joined Rooms. This is the principal upstream conflict and accessibility/layout review point. |
| `0002-room-content-module-slot.patch` | `apps/web/src/components/structures/RoomView.test.tsx` | Tests joined and unjoined Room behavior. |

The E4 delta is limited to a callback list/method and a RoomView insertion point; it does not modify native widget state, timeline internals, message sending, or composer behavior. The patch can conflict when Element changes `ExtrasApi` or the Room timeline layout. A maintained fork is not justified for this prototype; if the slot becomes a product dependency, propose an upstream-supported Room-content API or a reviewed maintained patch/fork strategy.

## Targeted verification

Focused module tests:

```bash
node --test omilia-client/src/main/modules/omilia-widget-containers/model.test.js omilia-client/src/main/modules/omilia-widget-containers/index.test.js
```

Focused Element tests (maximum two workers):

```bash
cd element-web
../omilia-client/target/node/node ../omilia-client/target/node/node_modules/pnpm/bin/pnpm.mjs exec vitest run \
  apps/web/src/components/structures/RoomView.test.tsx --maxWorkers=2 -t "room content module callbacks"
../omilia-client/target/node/node ../omilia-client/target/node/node_modules/pnpm/bin/pnpm.mjs exec vitest run \
  apps/web/src/stores/spaces/SpaceStore.test.ts apps/web/src/modules/ExtrasApi.test.tsx --maxWorkers=2
```

For browser verification, seed the E3 Rooms, start the Agora and information-source servers in separate terminals, and start Element as described in the root `README.md`. Verify the pump Room's multiple containers and usable timeline/composer; collapse/expand and refresh controls; pump → triage → pump context changes; an unmanaged Room with no container panel; E3 Space/Attention navigation; and the independent iframe's displayed Room context. Change a container's `enabled`, `title`, or `order` in the Agora JSON and verify the presentation updates after polling. Capture a screenshot of the container panel and note any browser console or iframe/CSP limitations.

Do not run the full upstream Vitest or Playwright suites for this experiment. Keep Vitest at two workers maximum and browser verification to one browser instance.

## Browser evidence and limits

![Element Room with persistent Widget Containers above the timeline](widget-containers-evidence.png)

The single browser session verified a pump Room with three configured containers above the normal timeline and composer, including the independent iframe displaying the matching Room ID and alias. The E3 Attention projection remained accessible and linked to the pump Room. Switching between pump and triage Rooms selected their separate configurations; the unmanaged Device Gateway Room showed no container panel. Disabling `handover-note` in the Agora fixture removed it after a poll, and restoring the original config brought the three-container panel back. The browser DOM check confirmed that the timeline and composer stayed present during the configuration change. The iframe's refresh parameter advanced during the session, showing its timer-driven reload.

The browser accessibility snapshot exposed independent Expand/Collapse and Refresh controls plus a panel-wide Collapse all control, and the saved screenshot captures both collapsed and expanded containers. Click-driven expand/collapse and manual refresh transitions were not separately exercised, so those interactions remain to be confirmed in a future verification run. The screenshot includes Element's local desktop-notification prompt and the test Room's unencrypted-room notice; neither is part of the Widget Container implementation.

Focused automated tests were added for parsing, ordering, origin/credential filtering, multi-container rendering, Room selection/switching, unmanaged Rooms, fail-closed configuration, collapsed-state persistence, and timer cleanup. They were not run in this session after the instruction not to run additional test suites; the targeted commands above remain available for the next authorized verification.

### Disposable test identity requirement

Element required identity confirmation for the local `@testuser:omilia.local` account. Before proceeding, read-only inspection found zero encrypted events in the account's joined Rooms and zero backed-up room-key rows, but one active key-backup version, three cross-signing key records, and 12 device records. Following explicit authorization, the normal Element UI reset was performed only for this disposable test account. No Synapse configuration or database records were manually changed. Future browser sessions using this local account may require the same normal Element identity-reset procedure; do not apply it to any other or production account without explicit authorization.

## Recommendations for E5

Keep Agora definitions as data and keep the Room-host lifecycle in the Element module. The current callback is a minimal local extension seam, not a general-purpose widget framework. For Vue/PrimeVue content, prefer a separately hosted, sandboxed application with a narrow, versioned message contract or a similarly isolated integration boundary; avoid importing Vue into Element's React tree solely for this experiment. E5 should explicitly decide resize/refresh/lifecycle behavior, source authorization, `postMessage` origin validation, and whether an upstream Room-content extension API can replace `0002`.

Do not treat the supplied Room context, Room state, client-side allowlist, or local configuration as proof of authorization. Production Agora, Themis, cross-application navigation, and clinical processing remain out of scope.
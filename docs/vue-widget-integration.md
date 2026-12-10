# E5 — Vue/PrimeVue Widget Integration

## Objective and result

`iris-entity-panel` is an independently built Vue 3 / PrimeVue application. It runs by itself at `http://localhost:8093` and the identical build can be hosted in the E4 iframe container. It obtains simulated entity information from its own `/api/v1/entities` service; it does not call Element, read Matrix state, or receive Matrix credentials. The app displays the seeded Infusion Pump IP-042 in the operational projection and Triage Room 1 in the clinical projection.

This remains a demonstration. The sample observations and simulated access policy are not clinical/operational records, production authorization, or Themis integration.

## Integration and lifecycle

Agora owns the optional `context.entity` configuration on an iframe container:

```json
{
  "context": {
    "entity": {
      "type": "device",
      "instance": "urn:uuid:50000000-0000-4000-8000-000000000001",
      "scope": "operational"
    }
  }
}
```

The pump and triage fixture entries use their seeded canonical IDs. The E4 module validates this object and fails closed by omitting a malformed container. It appends `context_version=1`, `entity_type`, `entity_instance`, and `entity_scope` to that iframe's initial URL along with the existing `room_id` and `room_alias`. A `theme=light|dark` hint is derived from the host body's `cpd-theme-*` class. These values are initialization context only, not a credential, authorization assertion, or shared mutable state.

Ownership is deliberately narrow: Agora supplies the configured entity; Omilia supplies the current Matrix Room identity and iframe lifecycle; Iris validates both as untrusted input and owns its view and data request. In embedded mode, the application requires a Room identity and hides the standalone context picker. In standalone mode, the user selects from the two simulated examples; the app updates its URL using `history.pushState`. The dev/test examples use synthetic Matrix Room IDs, while the embedded Room IDs are supplied by the actual host. Room IDs are accepted in both the legacy `!opaque:server` form and the room-version-12 hash form (`!` plus 43 URL-safe base64 characters, no server name); the local Synapse creates the latter, so consumers must not assume a `:server` suffix.

Element's existing Room callback is keyed by Room ID and remounts its presentation on Room changes. Thus pump → triage → pump receives a fresh iframe URL for each Room. Within an app instance, changing context aborts the prior request, clears the previous entity immediately, and checks both the abort state and request generation before accepting a result. The app also polls its information source every 15 seconds and offers manual refresh.

## Communication alternatives considered

| Mechanism | Assessment |
|---|---|
| Initial URL configuration | Selected for the minimum non-secret initialization values. The host already builds a fresh URL per Room, no protocol listener is needed, and context ownership stays with Agora/Omilia. Validation and URL logging/privacy still matter. |
| Browser `postMessage` | Not adopted. It would add an ongoing protocol and lifecycle synchronization without a current need. If later required, both exact `event.origin` and message schema/version/source must be validated; the Vue app currently registers no message listener. |
| Matrix Widget API | Not adopted. The app is an Agora-configured content iframe, not a Matrix widget created from Matrix widget state. Giving it the Widget API would provide unnecessary access and couple its lifecycle to a different contract. |
| Independently hosted application API | Selected for business data. The app calls its own simulated service with `credentials: "omit"`; Element's React code does not proxy entity data. |

The context URL is explicitly versioned and small, so it can be mapped to a later E6 contract without implementing E6 now. Do not silently add an alternate message-based source of truth; E6 should define context ownership, change semantics, schema evolution, and trust/authorization separately.

## Presentation integration and isolation

The app uses PrimeVue Aura, an Inter/system font stack, responsive CSS, bounded fluid content, a room/entity header, severity tags, loading skeletons, retryable errors, attributes/activity tabs, sortable observations, and severity filtering. It consumes only a light/dark theme hint; it does not copy Element React components, internal theme state, or CSS selectors beyond observing the host's public body theme class.

An iframe is a separate document: host CSS variables, inherited typography, and runtime theme changes do not cross the boundary. The theme hint is captured when the host builds the iframe URL, so this prototype does not live-sync a later theme switch. A sandbox without `allow-same-origin` has an opaque origin (`Origin: null`); the local dev/API configuration permits that origin for the API and the dev server permits cross-origin module assets. This is intentionally a loopback-only experiment setting. Production should use HTTPS, a narrowly configured deployment origin, reviewed CSP and CORS, and a documented host/embed allowlist instead of broadly allowing opaque origins.

The iframe keeps E4's `sandbox="allow-scripts"` and `referrerPolicy="no-referrer"`; it does not gain forms, popups, same-origin access, or top navigation. CSP, `X-Content-Type-Options`, no-store API responses, and static-path traversal checks are applied by the independent server. PrimeVue runtime styles require `style-src 'unsafe-inline'`. The Vite development CSP additionally permits `unsafe-eval` for the development toolchain; it is not the production static-server policy. No credentials are placed in URLs; query strings contain only public context. Room membership/context is not treated as authorization: the sample API checks its own simulated entity/scope policy and returns 403/404/409 as appropriate.

## Application workflows and verification

Build and run independently (Maven installs the pinned Node/pnpm toolchain and uses the committed frozen lockfile):

```bash
mvn -pl iris-entity-panel compile
mvn -pl iris-entity-panel test
mvn -pl iris-entity-panel -Pdev com.github.eirslett:frontend-maven-plugin:2.0.2:pnpm@start-iris-dev-server
```

Use the standalone picker at `http://localhost:8093`. For an embedded check, follow the seed and local service startup commands in the root `README.md`, and run Element at `http://localhost:8080`. Open the pump Room, triage Room, then pump again. The pump should show the device alarm and operational attributes; triage should show the room attention status and clinical attributes. Confirm the timeline/composer, E3 navigation including Attention, and other existing E4 containers remain available; Device Gateway is deliberately unmanaged. Stop the Element, Iris, Agora, information-source, and Synapse processes after the session.

Focused existing host tests and navigation regressions:

```bash
node --test omilia-client/src/main/modules/omilia-widget-containers/model.test.js omilia-client/src/main/modules/omilia-widget-containers/index.test.js
node --test omilia-client/src/main/modules/omilia-navigation/model.test.js omilia-client/src/main/modules/omilia-navigation/index.test.js
```

The Iris Vitest configuration caps workers at two. Do not run full upstream Element Vitest or Playwright suites for E5. Browser verification is limited to one Chromium instance. The targeted app tests cover valid/missing/invalid context, app rendering, no-fetch for missing context, aborted/stale requests, unsolicited `postMessage` rejection-by-absence, API status cases, and host URL separation. Record actual browser evidence separately; an automated component test is not a substitute for the controlled integrated Room-switch check.

## Dedicated local Matrix identity and browser profile

Use the local Synapse helper to create one ordinary, dedicated account (`@iris-e5-verifier:omilia.local`). It generates a random password by default and stores the credentials outside the checkout at `~/.config/omilia-testbed/e5-matrix-test-user.env` with directory/file modes `0700`/`0600`. The helper refuses to overwrite an existing credential file. To reuse an identity after a partial setup, inspect that external file and continue with invitations rather than registering another account.

```bash
bash dev-env/synapse/register-e5-test-user.sh
set -a
source "$HOME/.config/omilia-testbed/e5-matrix-test-user.env"
set +a
python3 dev-env/synapse/invite-e5-test-user.py
```

The invitation helper uses the ordinary local `testuser` Matrix password login to invite the dedicated identity to the eight E3 fixture Spaces/Rooms needed for the clinical and operational navigation paths, plus Device Gateway for the unmanaged-container check, via the Matrix client API; it prints progress but never credentials or tokens. It spaces invitations to respect Synapse's local rate limit and can be rerun safely. Accept the invitations through Element's normal UI after signing in as the dedicated identity. The fixture's seed script must already have created the canonical aliases. Existing `testuser` cross-signing/device identity is not reset or changed.

Keep the Chromium profile outside the repository at `~/snap/chromium/common/omilia-testbed/e5-chromium-profile`; Snap Chromium can access its `common` data directory. Create that profile directory with mode `0700` and preserve it between runs:

```bash
mkdir -p "$HOME/snap/chromium/common/omilia-testbed/e5-chromium-profile"
chmod 700 "$HOME/snap/chromium/common/omilia-testbed/e5-chromium-profile"
/snap/bin/chromium --headless=new --remote-debugging-address=127.0.0.1 --remote-debugging-port=9222 --user-data-dir="$HOME/snap/chromium/common/omilia-testbed/e5-chromium-profile" --no-first-run --no-default-browser-check about:blank
chrome-devtools start --browserUrl http://127.0.0.1:9222
```

The profile contains sensitive Matrix session state; do not copy it, commit it, or remove/reset it automatically. If Element asks for an interactive device confirmation, recovery-key setup, or identity reset, stop and request the Solution Architect's participation rather than bypassing or automating that step. For recovery, use the externally stored account credential with normal Element login; do not reset cross-signing or discard the profile without explicit approval.

The persistent test identity and profile are for this local experiment only and must not be used for production data. Subsequent E5/E6 browser checks should reuse the same account/profile unless the Solution Architect approves a replacement.

## Verification evidence (2026-12-11)

Automated: `iris-entity-panel` Vitest 13/13 passed (2 workers), including the hash-form Room ID regression; the 17 focused E3/E4 host `node:test` checks passed; the production bundle rebuilt. The full upstream Element Vitest/Playwright suites were not run.

One headless Snap Chromium instance using the preserved `iris-e5-verifier` profile (normal Element session, recovery set up interactively by the Solution Architect) verified:

| Check | Result |
|---|---|
| Standalone, no context | Picker and “Choose an entity” prompt; no entity shown (the no-fetch behavior itself is covered by the App test). |
| Standalone pump → triage | Pump (device/operational, Alarm) then Triage Room 1 (room/clinical, Attention); URL updated; no pump content retained. |
| Embedded pump Room | Iris iframe (`sandbox="allow-scripts"`, `no-referrer`, no `allow`) receives the real Room ID and pump context and shows the pump; the Recent activity tab and Critical filter work inside the container. |
| Room switch pump → triage → pump | Each Room receives a fresh iframe URL with its own Room ID/entity; no cross-Room content found in either direction. |
| Unmanaged Device Gateway | No Iris iframe and no container region; composer present. |
| Matrix messaging | A message sent in the pump Room appeared in the timeline while the panel remained loaded. |
| Unsolicited `postMessage` | Object and string messages posted to the panel left its pump context unchanged. |
| E3 regression | Attention projection lists the pump Room; Ward 4B still contains it. |

The first embedded attempt showed “A valid Room identity is required”: the panel's validator expected a `:server` suffix, but the local Synapse uses hash-form room-version-12 IDs. The validator in `src/context.js` was corrected and the browser check repeated. Console errors observed were Element React development warnings (nested `<button>`, a missing list `key` in `RoomView`, `element.ref`), not Iris errors; they were not investigated further. Dark-theme presentation and the 15-second polling path were not exercised in the browser.

## Upstream modifications and recommendations

No additional Element source patch or fork is introduced for E5. The existing external E3/E4 patch series and pinned upstream revision `9eb31af15759ebfee2de5466d77a8af6b0a5da17` remain unchanged. The only host-side extension is additive validation and URL serialization in the existing external `omilia-widget-containers` module; containers with no `context` retain their E4 URLs and behavior.

Keep Iris applications independently owned, built, deployed, and responsible for their own data access and presentation. Keep Agora as configuration/context authority and Omilia as the presentation/lifecycle host. E6 should define a shared, versioned entity-context contract and lifecycle semantics before adding dynamic cross-window messaging. This prototype does not implement E6, production Agora/Themis authorization, or any production Iris service; stop for Solution Architect review after E5 verification.
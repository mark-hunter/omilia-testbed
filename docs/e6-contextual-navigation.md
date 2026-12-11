# E6 — Contextual Navigation

## Solution Architect acceptance decision

| Item | Record |
|---|---|
| Experiment | E6 — Contextual Navigation Contract |
| Decision | **ACCEPTED WITH QUALIFICATIONS** |
| Decision date | 11 December 2026 |
| Authority | Solution Architect |

**Acceptance basis.** The experiment has demonstrated a framework-independent, versioned navigation contract supporting contextual navigation between Omilia and independently hosted Iris applications. Verified capabilities include canonical entity identity preservation, Omilia-to-Iris navigation, Iris-to-Omilia navigation, independent Iris-to-Iris navigation, source/return context, deep linking, embedded presentation and handling of entities without associated Agora-managed Rooms. Targeted automated tests and browser verification passed.

**Continuing qualification.** The complete browser interaction initiated by clicking a navigation action inside an embedded, sandboxed Iris widget remains to be verified manually. The existing targeted host-message validation tests do not substitute for this end-to-end interaction (see [Browser evidence](#browser-evidence)).

**Disposition.**

- E6 experimental objectives are accepted with the qualification above.
- The outstanding manual verification item is preserved: an interactive click on an embedded, sandboxed Iris navigation action must be shown to produce host-mediated Omilia navigation with the expected target and source context.
- E6 is not production security or operational acceptance.
- E7 is deferred pending interactive exploration and architectural discussion with the Solution Architect.

The technical documentation and verification evidence below are preserved as recorded at review.

## Outcome and architecture

E6 establishes a minimal navigation contract for independently implemented Harmonia presentations. The navigation context names an application, canonical entity, functional perspective, target page/scope, and source presentation context; it does not name a Matrix Room as the entity. Full v1 field semantics, validation, serialization, and API are in [`harmonia-navigation-contract/README.md`](../harmonia-navigation-contract/README.md).

The prototype has three registry endpoints:

| Registry app | Local endpoint | Presentation |
|---|---|---|
| `omilia` | `http://localhost:8080/` | Existing Element Web application; the existing Module API registers `#/harmonia-navigate`. |
| `iris-entity-panel` | `http://localhost:8093/` | Independently hosted Vue/PrimeVue entity overview. |
| `iris-workflow` | `http://localhost:8094/` | A second, independently hosted instance of the same Vue application, rendering the workflow page. |

The Omilia fixture maps canonical entity URNs to Agora-managed Room aliases, and then resolves aliases to Matrix Room IDs for `api.navigation.openRoom`. The two identities are never conflated. The pump is available in operational, clinical, and organisational perspectives; triage is clinical. Ward 4B is a valid Iris location with no Agora Room mapping, which exercises the no-collaboration-target response.

## Transport assessment

| Mechanism | E6 decision | Reason and boundary |
|---|---|---|
| URL deep links | Selected for top-level transitions and direct links. | Query `hnc` is used by standalone Iris. Omilia uses its existing hash route `#/harmonia-navigate?hnc=...`; no Element/React internals are required. The registry resolves app IDs to URLs and checks page, UI scope, entity type, and endpoint availability metadata. |
| Browser history | Used as the ordinary navigation trail; `replaceState` updates Iris UI scope. | Return is another validated forward link built from `source`, while browser Back/Forward retains the user’s actual multi-step path. No centralized navigation-history service is introduced. |
| `postMessage` | Selected only when an embedded Iris iframe requests navigation from its host. | The host requires a registered iframe `contentWindow`, opaque origin `null` for the sandboxed fixture, a versioned schema, a configured Room/entity match, and user activation where available. It overwrites the source with the Omilia Room context and resolves the destination itself. |
| Matrix Widget API | Not used. | These are Agora-configured content iframes, not Matrix widgets whose authority comes from widget state. Widget API access would add an unnecessary Matrix-specific dependency. |
| Shared contract module | Selected as a small framework-free ESM JavaScript module. | Runtime validation, encoding, URL resolution, return construction, and message envelopes are shared without requiring Vue, React, TypeScript, or a common shell. |

The registry is deployment-owned configuration. Omilia, standalone Iris, and embedded Iris retain independent application code and data access. This is not a mandatory Omilia hub: Iris can link directly to the other Iris endpoint, and the receiving endpoint independently validates its context.

## Context lifecycle and security

- The `hnc` parameter contains base64url-encoded JSON with contract `harmonia.navigation`, version `1`; the encoded value is capped at 2048 characters. V1 rejects unknown fields, Matrix identifiers, invalid URNs, unsupported target pages/scopes/types, unnamespaced extensions, and credential-like extension keys.
- A direct deep link and refresh re-validate the complete context. Iris replaces only `target.ui.scope` in the address bar when the user changes tabs. A new entity creates a fresh context and the request watcher aborts and clears old entity/task data before accepting a new response.
- Return navigation uses source app/entity/page/scope, never an unvalidated return URL. `source.returnTo` is limited to one validated prior location; browser history handles additional transitions without introducing a navigation service.
- Navigation context is descriptive, not an authorization assertion. URLs can be logged or retained in history; no authentication token, credential, recovery key, or clinical detail belongs in context. Each destination authenticates and authorizes independently. The simulated API applies its own identity/type/scope checks; Matrix membership is not clinical authorization.
- Registry endpoints are restricted to configured HTTP(S) origins in this loopback experiment. Production must use HTTPS and a deployment-maintained origin allowlist. Registry availability is explicit metadata, not a discovery or health-check service; a stale Iris API request produces an application error, while a fully unavailable web origin remains subject to ordinary browser network failure.
- The sandbox omits `allow-same-origin`; the iframe therefore has an opaque origin. Host trust comes from the registered `contentWindow` identity plus the `null` origin policy, validated envelope, configured entity, and user activation check. This policy is deliberately limited to the local prototype and does not authenticate a widget by itself.
- The entity/Room mapping and Ward 4B data are fixtures. The local Matrix directory lookup omits credentials and can fail for a Room that is not publicly resolvable; production must use an Agora-owned authorized mapping service without treating entity identity as a Room ID.

## Interactive navigation asymmetry follow-up — 11 December 2026

The standalone Iris → Omilia failure was not caused by `Return to source`, browser history, or an Omilia-provided return destination. The collaboration action derives its target from the current entity context and resolves the Omilia presentation independently; `source` is constructed separately from the active Iris endpoint and optional prior source context. Standalone Iris is therefore able to construct the same valid Omilia target without an incoming `source`.

The confirmed browser root cause was a stale E5 document security policy. The E5 Iris `connect-src` allowed the same-origin entity API but not the Agora presentation registry at `http://localhost:8091`; consequently `loadPresentationEndpoints` failed while entity refresh requests to Iris still succeeded. The Vite document URL retained the same ETag across the E5/E6 policy change, and conditional document responses could be `304` without refreshing the cached CSP. Omilia-launched Iris URLs used a different URL and received the E6 policy, which made the behavior appear source-context-dependent. The visible raw `Failed to fetch` warning was this registry request failure; successful entity requests are unrelated and do not clear a navigation error.

The Iris development server now shares one E6 security-header definition across both ports and applies CSP, `nosniff`, and `no-referrer` to every response. HTML document requests have conditional validators removed and `Cache-Control: no-store` enforced even if Vite later attempts to set `no-cache`, preventing a stale document policy from persisting. Registry errors are reported as `Presentation registry is unavailable (…)`; a successful entity fetch is not treated as evidence that the separate presentation registry is available. The navigation action now builds a valid source page/scope for the current endpoint when the incoming page is not supported there (notably standalone `iris-workflow`), without changing the target entity or requiring source return data.

Focused regression verification passed 29 Iris tests at each of `PORT=8093` and `PORT=8094`, including both standalone (no incoming `hnc`) and Omilia-launched entry paths, canonical target entity preservation, source/return context distinction, registry failure messaging, source page fallback, document-header behavior, and the existing context/API tests. Live conditional requests to both Iris roots returned `200`, the port-specific E6 CSP including `localhost:8091`, and `Cache-Control: no-store`.

In Chromium, standalone Iris at both ports rendered the pump and each collaboration action emitted an Omilia `hnc` link with the canonical pump URN and its own Iris source context. Opening the link in a second Element tab initially showed the existing-session warning; I did not select “Continue” or disconnect that session. Instead, I replayed the standalone entity-panel and workflow targets in the already-open Omilia tab. Both resolved to the existing `#room-infusion-pump:omilia.local` Room, confirming standalone Iris → Omilia resolution without an Omilia-originated source context or a Matrix identity takeover.

## Demonstration sequence

1. Open an Agora-managed infusion-pump Room and select an operational, clinical, organisational, or workflow action. The standalone Iris endpoint receives the same canonical device URN and the requested UI page/scope.
2. Use Iris’s return link to reopen the exact Omilia Room/presentation context. The return is another registry-resolved `hnc` deep link.
3. From standalone Iris, open Omilia or the other Iris endpoint; from the independent workflow endpoint, return to the entity endpoint. Same Vue code at separate origins demonstrates that no shared frontend framework or Omilia entry point is required.
4. From the embedded Iris panel, request a transition. The iframe posts a structured request to its host; Omilia validates it, replaces its source context, and navigates the outer application. The iframe cannot navigate the surrounding browser directly.
5. Open Ward 4B in Iris and request Omilia. Iris can render the canonical location, while Omilia reports that no Agora-managed Room is configured and offers a source return where valid.
6. Change the selected entity or refresh a deep link. The destination must show only the requested entity; malformed or unsupported context is rejected without falling back to an old selection.

## Browser evidence

One Chromium instance used the existing E5 persistent browser-test profile. The observed sequence was Omilia pump Room → Iris clinical perspective → independent Iris workflow activity → Iris entity return → Ward 4B → Omilia no-Room response. The HNC URL and source label retained the canonical pump URN across the Iris-to-Iris transition; Ward 4B retained its distinct canonical location URN and was not substituted with a Matrix Room ID.

- [Omilia pump Room with Room navigation/arrival context](e6-omilia-return.png)
- [Iris entity panel embedded inside the Omilia Widget Container](e6-embedded-iris.png)
- [Standalone Iris clinical perspective with source and return context](e6-iris-standalone.png)
- [Independent Iris workflow endpoint with task view and return context](e6-iris-workflow.png)
- [Ward 4B response when no Agora-managed Room exists](e6-no-room.png)

The embedded Iris panel loaded inside the Omilia Widget Container with `host_origin` and the E6 actions visible in the Room content area. The browser controller did not make the nested sandboxed iframe button interactable, even after scrolling; therefore an actual click-through of the iframe-to-host message was not captured in Chromium. The exact message boundary is covered by the targeted E4 host test: registered `contentWindow`, opaque origin, schema, activation, host source override, target registry resolution, and rejection cases. Treat browser-level embedded activation as a remaining manual-review item rather than as demonstrated evidence.

**Outstanding manual verification (acceptance qualification):** the end-to-end click on a navigation action inside the embedded, sandboxed Iris widget remains open. The targeted host-message validation tests do not substitute for this interaction.

Automated results recorded for this experiment: the Node contract/Omilia/E3/E4 set passed 34 tests; the Iris/Vue suite passed 22 tests at each of `PORT=8093` and `PORT=8094`. No upstream Element or Playwright suite was run.

The E3/E4 native Space/Room navigation, attention projection, containers, and Matrix composer are left intact. No new Element patch or fork is introduced. The existing external E3 Space-projection and E4 Room-content-slot patches remain the only Element patch series; the E6 modules use the already available pinned Module API for `registerLocationRenderer`, `navigation.openRoom`, and Room content callbacks.

## Verification commands

Focused E3/E4/E6 host and contract tests (two Node test workers maximum):

```sh
node --test --test-concurrency=2 \
  harmonia-navigation-contract/navigation-contract.test.js \
  omilia-client/src/main/modules/omilia-navigation/model.test.js \
  omilia-client/src/main/modules/omilia-navigation/index.test.js \
  omilia-client/src/main/modules/omilia-contextual-navigation/model.test.js \
  omilia-client/src/main/modules/omilia-contextual-navigation/index.test.js \
  omilia-client/src/main/modules/omilia-widget-containers/model.test.js \
  omilia-client/src/main/modules/omilia-widget-containers/index.test.js
```

Run the Iris/Vue suite separately for each endpoint identity; both invocations cap Vitest at two workers:

```sh
cd iris-entity-panel
PORT=8093 pnpm test
PORT=8094 pnpm test
```

The browser demonstration uses the existing E5 persistent test identity/profile and one Chromium instance. Do not run full upstream Element or Playwright suites, reset a Matrix identity, or inspect recovery material for E6.

## Upstream modification inventory

| Item | E6 change | Maintenance |
|---|---|---|
| Pinned Element revision | Unchanged: `9eb31af15759ebfee2de5466d77a8af6b0a5da17`. | No branch, gitlink, fork, or upstream history change. |
| E3 external patch | No E6 delta. | Keep the existing ordered, reversible patch series. |
| E4 external patch | No E6 delta. | Keep the existing ordered, reversible patch series. |
| E6 routing | External modules and endpoint configuration only. | Verify Module API compatibility at a future Element upgrade; no Element source patch is needed. |

## Recommendation and E7 implications

E7 is deferred by the acceptance decision pending interactive exploration and architectural discussion with the Solution Architect. The implications below are input to that discussion, not authorization to begin E7.

Adopt registry-resolved, versioned deep links as the default cross-application navigation contract. Use browser history for navigation history and narrow `postMessage` host mediation only for embedded children that cannot own top-level navigation. Keep endpoint registration and entity-to-collaboration mapping separate: the former identifies a presentation, the latter maps a canonical entity to an Agora Room. Every destination remains responsible for authorization.

For a future E7 Grafana integration, register a Grafana presentation capability and page/scope in the same deployment registry, and pass canonical entity plus requested dashboard/panel perspective through this contract. Do not make Grafana, Omilia, or a central UI shell mandatory; do not put dashboard URLs or credentials in the context. E7, production Themis authorization, federation, production Agora, and production identity federation remain out of scope.
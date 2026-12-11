# Harmonia Navigation Context Contract

The contract is a framework-independent JSON representation for contextual navigation between independently hosted Harmonia presentations. Version 1 is validated and transported by ordinary URLs; it does not identify a Matrix Room, carry credentials, or grant access to the named entity.

## Version 1 fields

```json
{
  "contract": "harmonia.navigation",
  "version": 1,
  "target": {
    "app": "iris-entity-panel",
    "entity": { "type": "device", "instance": "urn:uuid:50000000-0000-4000-8000-000000000001", "scope": "operational" },
    "ui": { "page": "entity-overview", "scope": "activity" }
  },
  "source": {
    "app": "omilia",
    "entity": { "type": "device", "instance": "urn:uuid:50000000-0000-4000-8000-000000000001", "scope": "operational" },
    "ui": { "page": "collaboration-room", "scope": "timeline" }
  }
}
```

- `target.app` and `source.app` are registry identifiers, not URLs.
- `entity.type`, `entity.instance`, and `entity.scope` distinguish canonical entity identity from its functional perspective. The instance is a URN; Matrix IDs are invalid.
- `target.ui.page` selects a presentation capability and `target.ui.scope` selects its view, tab, activity, or panel.
- `source.ui` and the optional `source.entity` record the originating perspective for a meaningful return action. Optional `source.returnTo` stores one validated prior location, not an arbitrary URL or navigation-history service.
- Optional `intent`, `correlationId`, and `extensions` are non-authoritative hints. Extension keys must be reverse-domain namespaced and each encoded value is limited to 1024 UTF-8 bytes (16 keys maximum).

All v1 objects reject unknown fields. Tokens are bounded identifiers; the serialized base64url JSON value is limited to 2048 characters. Future incompatible contract changes use a new version. Add optional interoperable fields only through a later documented version; deployment-specific additions belong under namespaced `extensions`.

## Transport and endpoint registry

The `hnc` URL parameter contains `serializeNavigationContext(context)`. Query transport is used for standalone Iris pages. Element uses its existing hash router, so Omilia uses `#/harmonia-navigate?hnc=...`. `parseEndpointRegistry` validates the deployment-owned app registry (HTTP(S), no credentials/fragments, unique app/page IDs, supported pages/scopes/entity types, and an optional configured origin allowlist); `resolveNavigationUrl` validates the target before building the URL.

Embedded applications do not navigate the containing window. They send `createNavigationRequest(context)` to `window.parent` using the host origin supplied by the deployment. The receiver must validate `event.source` against its own registered iframe, check the configured origin/opaque-origin policy, validate the request envelope and context, and resolve the target from its own trusted registry. The contract parser alone is not a message-origin policy.

Return navigation creates another forward URL using `buildReturnContext`; browser history remains the multi-step navigation mechanism. URLs can be logged, copied, stored in browser history, and exposed to same-device observers, so context must stay minimal and must never include tokens, credentials, recovery keys, or sensitive clinical details. Destinations must independently authenticate and authorize access; a valid context is not authority.

## API and verification

The dependency-free ESM module exports context validation/serialization, registry parsing/target resolution, bounded return-context construction, and embedded-request envelope helpers. Run its targeted tests with:

```sh
node --test harmonia-navigation-contract/navigation-contract.test.js
```
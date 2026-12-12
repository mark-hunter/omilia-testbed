# Harmonia collaboration publication contract

This package defines the strict JSON boundary for E6.2 collaboration publication. It is technology-independent and contains no Matrix client or Element API access.

## Request

`createPublicationRequest` and `parsePublicationRequest` validate:

- contract name/version (`harmonia.collaboration-publication`, `1`);
- UUID `publicationId` and committed `operationId`, plus positive `operationVersion`;
- canonical `{type, instance, scope}` entity reference;
- target Matrix Room ID (legacy server-qualified and room-version-12 hash-only forms);
- `intent`: `notify` or `comment`; comments are required plain text up to 500 characters;
- optional `initiatingUserId`, which is not trusted when received from a widget.

Notifications cannot include commentary. Arbitrary Matrix event types, event JSON, destinations, URLs, credentials, and widget-provided display names are not part of this contract. The Omilia host overwrites the initiating identity from its authenticated module profile and binds the Room/entity to the registered iframe context.

```js
import { createPublicationRequest } from "./collaboration-contract.js";

const request = createPublicationRequest({
  publicationId: crypto.randomUUID(),
  operationId: committed.operationId,
  operationVersion: committed.version,
  entity: { type: "device", instance: "urn:uuid:50000000-0000-4000-8000-000000000001", scope: "operational" },
  targetRoomId: "!room:omilia.local",
  intent: "comment",
  comment: "Ready for operational review.",
});
```

Agora must independently verify the committed operation, resolve and validate the permitted collaboration context, and ask Themis for publication authorization. A valid request is not authorization to disclose.

## Result

The result carries a matching `publicationId`, `status` (`published`, `denied`, `failed`, or `conflict`), a concise status `message`, and optional Matrix `eventId`. On timeout, retry with the exact same request and `publicationId`; the prototype does not claim exactly-once delivery.

## Verification

```bash
node --test collaboration-contract.test.js
```

E6.2's simulated Themis, loopback HTTP relay, and process-local ledger are experimental only. See [`../docs/e6.2-embedded-editing-collaboration-publication.md`](../docs/e6.2-embedded-editing-collaboration-publication.md) for trust boundaries and limitations.
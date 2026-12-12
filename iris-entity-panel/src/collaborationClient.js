import { parsePublicationRequest, parsePublicationResult } from "../../harmonia-collaboration-contract/collaboration-contract.js";

export const PUBLICATION_MESSAGE_TYPE = "harmonia.collaboration.publish";
export const PUBLICATION_RESULT_TYPE = "harmonia.collaboration.result";

export function hostOriginFromLocation(location = window.location) {
  const candidate = new URLSearchParams(location.search).get("host_origin");
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    if (!["http:", "https:"].includes(url.protocol) || url.origin !== candidate || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function publishToOmilia(input, { hostOrigin = hostOriginFromLocation(), windowObject = window, timeoutMs = 10000 } = {}) {
  const request = parsePublicationRequest(input);
  const parent = windowObject.parent;
  if (!hostOrigin || !parent || parent === windowObject) return Promise.reject(new Error("No verified Omilia Room host is available"));

  return new Promise((resolve, reject) => {
    const timeout = windowObject.setTimeout(() => finish(new Error("Publication outcome is unknown; retry using the same publication ID")), timeoutMs);
    const onMessage = (event) => {
      if (event.source !== parent || event.origin !== hostOrigin || event.data?.type !== PUBLICATION_RESULT_TYPE) return;
      try {
        const result = parsePublicationResult(event.data.result);
        if (result.publicationId !== request.publicationId) return;
        finish(null, result);
      } catch {
        finish(new Error("Omilia returned an invalid publication result"));
      }
    };
    const finish = (error, result) => {
      windowObject.clearTimeout(timeout);
      windowObject.removeEventListener("message", onMessage);
      if (error) reject(error);
      else resolve(result);
    };

    windowObject.addEventListener("message", onMessage);
    parent.postMessage({ type: PUBLICATION_MESSAGE_TYPE, request }, hostOrigin);
  });
}
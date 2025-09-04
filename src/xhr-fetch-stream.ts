import { AbortError } from "./errors";
import type {
  FetchLike,
  FetchLikeInit,
  FetchLikeResponse,
  XHRConstructor,
  XMLHttpRequestLike,
} from "./types";
import { XhrResponse } from "./xhr-response";

const HEADERS_RECEIVED = 2;

/**
 * XMLHttpRequest-based fetch implementation for legacy environments
 * (or environments that do not implement fetch body streaming, like React Native)
 *
 * @param url - The URL to fetch
 * @param reqInit - Request initialization options
 * @returns Promise that resolves to a FetchLikeResponse
 * @internal
 */
export const xhrFetch: FetchLike = async (
  url: string | URL,
  reqInit: FetchLikeInit
): Promise<FetchLikeResponse> => {
  const urlString = url instanceof URL ? url.href : url;

  return new Promise((resolve, reject) => {
    const init = { ...reqInit };
    const xhr = getXhr();

    xhr.open("GET", urlString, true);

    // Set headers
    Object.entries(init.headers || {}).forEach(([key, value]) => {
      xhr.setRequestHeader(key, value);
    });

    // Handle credentials
    if (init.credentials === "include") {
      xhr.withCredentials = true;
    } else if (init.credentials === "omit") {
      xhr.withCredentials = false;
    }

    // Handle abort signal
    if (init.signal) {
      const onAbort = () => {
        xhr.abort();
        reject(new AbortError());
      };

      if ("aborted" in init.signal && init.signal.aborted) {
        onAbort();
        return;
      }

      if ("addEventListener" in init.signal) {
        init.signal.addEventListener("abort", onAbort);
      }
    }

    xhr.onreadystatechange = () => {
      if (xhr.readyState === HEADERS_RECEIVED) {
        resolve(new XhrResponse(xhr, urlString));
      }
    };

    xhr.onerror = () => {
      reject(
        new Error(`Failed to fetch: HTTP ${xhr.status} ${xhr.statusText}`)
      );
    };

    xhr.onabort = () => {
      reject(new AbortError());
    };

    xhr.ontimeout = () => {
      reject(new Error("Request timeout"));
    };

    try {
      xhr.send();
    } catch (error) {
      reject(error);
    }
  });
};

function getXhr(): XMLHttpRequestLike {
  const g = globalThis as Record<string, unknown>;
  const XHR = g.XMLHttpRequest;
  if (!XHR || typeof XHR !== "function") {
    throw new Error("XMLHttpRequest is not available");
  }

  return new (XHR as unknown as XHRConstructor)();
}

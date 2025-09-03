/**
 * Stripped down version of `fetch()`, only defining the parts we care about.
 * This ensures it should work with "most" fetch implementations.
 *
 * @public
 */
type FetchLike = (
  url: string | URL,
  init: EventSourceFetchInit
) => Promise<FetchLikeResponse>;

/**
 * Subset of `RequestInit` used for `fetch()` calls made by the `EventSource` class.
 * As we know that we will be passing certain values, we can be more specific and have
 * users not have to do optional chaining and similar for things that will always be there.
 *
 * @public
 */
interface EventSourceFetchInit {
  /** An AbortSignal to set request's signal. Typed as `any` because of polyfill inconsistencies. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  signal: { aborted: boolean } | any;

  /** A Headers object, an object literal, or an array of two-item arrays to set request's headers. */
  headers: {
    [key: string]: string;
  };

  /** A string indicating whether credentials will be sent with the request always, never, or only when sent to a same-origin URL. Sets request's credentials. */
  credentials?: "include" | "omit" | "same-origin";

  /** Controls how the request is cached. */
  cache?: "no-store";

  /** A string indicating whether request follows redirects, results in an error upon encountering a redirect, or returns the redirect (in an opaque fashion). Sets request's redirect. */
  redirect?: "error" | "follow" | "manual";
}

/**
 * Stripped down version of `ReadableStreamDefaultReader`, only defining the parts we care about.
 *
 * @public
 */
interface ReaderLike {
  read(): Promise<
    { done: false; value: unknown } | { done: true; value?: undefined }
  >;
  cancel(): Promise<void>;
}

/**
 * Minimal version of the `Response` type returned by `fetch()`.
 *
 * @public
 */
interface FetchLikeResponse {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  readonly body: { getReader(): ReaderLike } | Response["body"] | null;
  readonly url: string;
  readonly status: number;
  readonly redirected: boolean;
  readonly headers: { get(name: string): string | null };
}

// Minimal XMLHttpRequest interface for legacy environments
interface XMLHttpRequest {
  readonly readyState: number;
  readonly responseText: string;
  readonly responseURL: string;
  readonly status: number;
  readonly statusText: string;
  withCredentials: boolean;
  onreadystatechange: ((this: XMLHttpRequest, ev: unknown) => void) | null;
  onerror: ((this: XMLHttpRequest, ev: unknown) => void) | null;
  onabort: ((this: XMLHttpRequest, ev: unknown) => void) | null;
  onprogress: ((this: XMLHttpRequest, ev: unknown) => void) | null;
  ontimeout: ((this: XMLHttpRequest, ev: unknown) => void) | null;
  abort(): void;
  getResponseHeader(name: string): string | null;
  open(method: string, url: string, async?: boolean): void;
  send(data?: unknown): void;
  setRequestHeader(name: string, value: string): void;
}

const UNSENT = 0; // Also the state once cancelled
const HEADERS_RECEIVED = 2;
const DONE = 4;

// eslint-disable-next-line @typescript-eslint/no-redeclare
declare const XMLHttpRequest: {
  prototype: XMLHttpRequest;
  new (): XMLHttpRequest;
};

// TextEncoder interface for legacy environments
interface TextEncoder {
  encode(input?: string): Uint8Array;
}

// eslint-disable-next-line @typescript-eslint/no-redeclare
declare const TextEncoder: {
  prototype: TextEncoder;
  new (): TextEncoder;
};

/**
 * A streaming reader that reads chunks from an XMLHttpRequest progressively
 * Implements the ReaderLike interface to be compatible with EventSource
 */
class XhrStreamReader implements ReaderLike {
  private xhr: XMLHttpRequest;
  private position = 0;
  private cancelled = false;
  private encoder = new TextEncoder();
  private pendingReject: ((reason: Error) => void) | null = null;
  private pendingResolve:
    | ((
        value:
          | { done: false; value: Uint8Array }
          | { done: true; value?: undefined }
      ) => void)
    | null = null;

  constructor(xhr: XMLHttpRequest) {
    this.xhr = xhr;
    this.xhr.onprogress = () => this.handleProgress();
    this.xhr.onabort = () => this.cancel();

    // Since this is internal we can safely overwrite the existing handler
    this.xhr.onreadystatechange = () => {
      if (this.xhr.readyState === DONE && this.pendingResolve) {
        this.pendingResolve({ done: true, value: undefined });
        this.pendingResolve = null;
        this.pendingReject = null;
      }
    };
  }

  private handleProgress() {
    if (!this.pendingResolve || !this.pendingReject) return;

    if (this.isCancelled()) {
      this.pendingReject(getAbortError());
      return;
    }

    const responseText = this.xhr.responseText || "";
    const newContent = responseText.slice(this.position);

    if (newContent.length > 0) {
      this.position = responseText.length;
      const encoded = this.encoder.encode(newContent);
      this.pendingResolve({ done: false, value: encoded });
      this.pendingResolve = null;
      this.pendingReject = null;
    }
  }

  async read(): Promise<
    { done: false; value: Uint8Array } | { done: true; value?: undefined }
  > {
    return new Promise((resolve, reject) => {
      if (this.isCancelled()) {
        const abortError = new Error("Request aborted");
        abortError.name = "AbortError";
        reject(abortError);
        return;
      }

      if (this.xhr.readyState === DONE) {
        resolve({ done: true, value: undefined });
        return;
      }

      const responseText = this.xhr.responseText || "";
      const newContent = responseText.slice(this.position);

      if (newContent.length > 0) {
        this.position = responseText.length;
        const encoded = this.encoder.encode(newContent);
        resolve({ done: false, value: encoded });
        return;
      }

      this.pendingResolve = resolve;
      this.pendingReject = reject;
    });
  }

  private isCancelled() {
    return this.cancelled || this.xhr.readyState === UNSENT;
  }

  async cancel(): Promise<void> {
    this.cancelled = true;
    if (this.xhr.readyState !== DONE && this.xhr.readyState !== UNSENT) {
      this.xhr.abort();
    }
  }
}

/**
 * A minimal Response-like object that wraps an XMLHttpRequest
 * Implements the FetchLikeResponse interface for EventSource compatibility
 */
class XhrResponse implements FetchLikeResponse {
  readonly body: { getReader(): ReaderLike };
  readonly url: string;
  readonly status: number;
  readonly redirected: boolean;
  readonly headers: { get(name: string): string | null };

  constructor(xhr: XMLHttpRequest, originalUrl: string) {
    this.status = xhr.status;
    this.url = xhr.responseURL || originalUrl;
    this.redirected = this.url !== originalUrl;

    this.headers = {
      get: (name: string) => xhr.getResponseHeader(name),
    };

    this.body = {
      getReader: () => new XhrStreamReader(xhr),
    };
  }
}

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
  reqInit: EventSourceFetchInit
): Promise<FetchLikeResponse> => {
  const urlString = url instanceof URL ? url.href : url;

  return new Promise((resolve, reject) => {
    const init = { ...reqInit };
    const xhr = new XMLHttpRequest();
    let isAborted = false;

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
        isAborted = true;
        xhr.abort();
        reject(getAbortError());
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
      if (isAborted) {
        reject(getAbortError());
      } else {
        reject(
          new Error(`Failed to fetch: HTTP ${xhr.status} ${xhr.statusText}`)
        );
      }
    };

    xhr.onabort = () => {
      reject(getAbortError());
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

function getAbortError() {
  const abortError = new Error("Request aborted");
  abortError.name = "AbortError";
  return abortError;
}

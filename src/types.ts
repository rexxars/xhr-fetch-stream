/**
 * Stripped down version of `fetch()`, only defining the parts we care about.
 * This ensures it should work with "most" fetch implementations.
 *
 * @public
 */
export type FetchLike = (
  url: string | URL,
  init: FetchLikeInit
) => Promise<FetchLikeResponse>;

/**
 * Minimal version of the `Response` type returned by `fetch()`.
 *
 * @public
 */
export interface FetchLikeResponse {
  readonly body: { getReader(): ReaderLike } | Response["body"] | null;
  readonly url: string;
  readonly status: number;
  readonly redirected: boolean;
  readonly headers: { get(name: string): string | null };
}

/**
 * Subset of `RequestInit` used for `fetch()` calls made by this streaming implementation.
 * As we know that we will be passing certain values, we can be more specific and have
 * users not have to do optional chaining and similar for things that will always be there.
 *
 * @public
 */
export interface FetchLikeInit {
  /** An AbortSignal to set request's signal. Typed as `any` because of polyfill inconsistencies. */
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  signal: { aborted: boolean } | any;

  /** An object literal of request headers */
  headers?: {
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
export interface ReaderLike {
  read(): Promise<
    { done: false; value: unknown } | { done: true; value?: undefined }
  >;
  cancel(): Promise<void>;
}

/**
 * Minimal XMLHttpRequest-like interface for legacy environments
 *
 * @internal
 */
export interface XMLHttpRequestLike {
  readonly readyState: number;
  readonly responseText: string;
  readonly responseURL: string;
  readonly status: number;
  readonly statusText: string;
  withCredentials: boolean;
  onreadystatechange: ((this: XMLHttpRequestLike, ev: unknown) => void) | null;
  onabort: ((this: XMLHttpRequestLike, ev: unknown) => void) | null;
  onprogress: ((this: XMLHttpRequestLike, ev: unknown) => void) | null;
  onerror: ((this: XMLHttpRequestLike, ev: unknown) => void) | null;
  ontimeout: ((this: XMLHttpRequestLike, ev: unknown) => void) | null;
  abort(): void;
  getResponseHeader(name: string): string | null;
  open(method: string, url: string, async?: boolean): void;
  send(data?: unknown): void;
  setRequestHeader(name: string, value: string): void;
}

/**
 * Minimal XMLHttpRequest constructor interface for legacy environments
 *
 * @internal
 */
export type XHRConstructor = {
  new (): XMLHttpRequestLike;
  prototype: XMLHttpRequestLike;
};

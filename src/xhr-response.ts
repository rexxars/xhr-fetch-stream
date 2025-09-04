import type { XMLHttpRequestLike } from "./natives";
import type { FetchLikeResponse, ReaderLike } from "./types";
import { createXhrStreamReader } from "./xhr-stream-reader";

/**
 * A minimal Response-like object that wraps an XMLHttpRequest
 * Implements the FetchLikeResponse interface for EventSource compatibility
 *
 * @internal
 */
export class XhrResponse implements FetchLikeResponse {
  readonly body: { getReader(): ReaderLike };
  readonly url: string;
  readonly status: number;
  readonly redirected: boolean;
  readonly headers: { get(name: string): string | null };

  constructor(xhr: XMLHttpRequestLike, originalUrl: string) {
    this.status = xhr.status;
    this.url = xhr.responseURL || originalUrl;
    this.redirected = this.url !== originalUrl;

    this.headers = {
      get: (name: string) => xhr.getResponseHeader(name),
    };

    this.body = {
      getReader: () => createXhrStreamReader(xhr),
    };
  }
}

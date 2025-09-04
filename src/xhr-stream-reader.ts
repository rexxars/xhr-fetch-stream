import { AbortError } from "./errors";
import { getTextEncoder, type XMLHttpRequestLike } from "./natives";
import type { ReaderLike } from "./types";

const UNSENT = 0; // Also the state once cancelled
const DONE = 4;

/**
 * A streaming reader that reads chunks from an XMLHttpRequest progressively
 * Implements the ReaderLike interface to be compatible with EventSource
 *
 * @internal
 */
export class XhrStreamReader implements ReaderLike {
  private xhr: XMLHttpRequestLike;
  private position = 0;
  private cancelled = false;
  private encoder = getTextEncoder();
  private pendingReject: ((reason: Error) => void) | null = null;
  private pendingResolve:
    | ((
        value:
          | { done: false; value: Uint8Array }
          | { done: true; value?: undefined }
      ) => void)
    | null = null;

  constructor(xhr: XMLHttpRequestLike) {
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
      this.pendingReject(new AbortError());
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
        reject(new AbortError());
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
        resolve({ done: false, value: this.encoder.encode(newContent) });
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
    if (this.pendingReject) {
      this.pendingReject(new AbortError());
    }
  }
}

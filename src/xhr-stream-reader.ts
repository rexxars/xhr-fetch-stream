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
  private pendingRead: {
    resolve: (
      value:
        | { done: false; value: Uint8Array }
        | { done: true; value?: undefined }
    ) => void;
    reject: (reason: Error) => void;
  } | null = null;

  constructor(xhr: XMLHttpRequestLike) {
    this.xhr = xhr;
    this.xhr.onprogress = () => this.handleProgress();
    this.xhr.onabort = () => this.cancel();

    // Since this is internal we can safely overwrite the existing handler
    this.xhr.onreadystatechange = () => {
      if (this.xhr.readyState === DONE && this.pendingRead) {
        this.resolvePendingRead();
      }
    };
  }

  private getNewContent(): { content: string; hasContent: boolean } {
    const responseText = this.xhr.responseText || "";
    const newContent = responseText.slice(this.position);
    return {
      content: newContent,
      hasContent: newContent.length > 0,
    };
  }

  private consumeContent(content: string): Uint8Array {
    this.position += content.length;
    return this.encoder.encode(content);
  }

  private resolvePendingRead() {
    if (!this.pendingRead) return;

    const { content, hasContent } = this.getNewContent();

    if (hasContent) {
      const encoded = this.consumeContent(content);
      this.pendingRead.resolve({ done: false, value: encoded });
      this.pendingRead = null;
    } else if (this.xhr.readyState === DONE) {
      this.pendingRead.resolve({ done: true, value: undefined });
      this.pendingRead = null;
    }
    // If no content and not done, keep the pending promise alive
  }

  private handleProgress() {
    if (!this.pendingRead) return;

    if (this.isCancelled()) {
      this.pendingRead.reject(new AbortError());
      this.pendingRead = null;
      return;
    }

    this.resolvePendingRead();
  }

  async read(): Promise<
    { done: false; value: Uint8Array } | { done: true; value?: undefined }
  > {
    return new Promise((resolve, reject) => {
      if (this.isCancelled()) {
        reject(new AbortError());
        return;
      }

      const { content, hasContent } = this.getNewContent();

      if (hasContent) {
        const encoded = this.consumeContent(content);
        resolve({ done: false, value: encoded });
        return;
      }

      if (this.xhr.readyState === DONE) {
        resolve({ done: true, value: undefined });
        return;
      }

      this.pendingRead = { resolve, reject };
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
    if (this.pendingRead) {
      this.pendingRead.reject(new AbortError());
      this.pendingRead = null;
    }
  }
}

import { AbortError } from "./errors";
import { getTextEncoder, type XMLHttpRequestLike } from "./natives";
import type { ReaderLike } from "./types";

const UNSENT = 0; // Also the state once cancelled
const DONE = 4;

/**
 * Creates a streaming reader that reads chunks from an XMLHttpRequest progressively
 * Returns an object that implements the ReaderLike interface to be compatible with EventSource
 *
 * @internal
 */
export const createXhrStreamReader = (xhr: XMLHttpRequestLike): ReaderLike => {
  let position = 0;
  let cancelled = false;
  const encoder = getTextEncoder();
  let pendingRead: {
    resolve: (
      value:
        | { done: false; value: Uint8Array }
        | { done: true; value?: undefined },
    ) => void;
    reject: (reason: Error) => void;
  } | null = null;

  function getNewContent(): { content: string; hasContent: boolean } {
    const responseText = xhr.responseText || "";
    const newContent = responseText.slice(position);
    return {
      content: newContent,
      hasContent: newContent.length > 0,
    };
  }

  function consumeContent(content: string): Uint8Array {
    position += content.length;
    return encoder.encode(content);
  }

  function isCancelled() {
    return cancelled || xhr.readyState === UNSENT;
  }

  function resolvePendingRead() {
    if (!pendingRead) return;

    const { content, hasContent } = getNewContent();

    if (hasContent) {
      const encoded = consumeContent(content);
      pendingRead.resolve({ done: false, value: encoded });
      pendingRead = null;
    } else if (xhr.readyState === DONE) {
      pendingRead.resolve({ done: true, value: undefined });
      pendingRead = null;
    }
    // If no content and not done, keep the pending promise alive
  }

  function handleProgress() {
    if (!pendingRead) return;

    if (isCancelled()) {
      pendingRead.reject(new AbortError());
      pendingRead = null;
      return;
    }

    resolvePendingRead();
  }

  async function read(): Promise<
    { done: false; value: Uint8Array } | { done: true; value?: undefined }
  > {
    return new Promise((resolve, reject) => {
      if (isCancelled()) {
        reject(new AbortError());
        return;
      }

      const { content, hasContent } = getNewContent();

      if (hasContent) {
        const encoded = consumeContent(content);
        resolve({ done: false, value: encoded });
        return;
      }

      if (xhr.readyState === DONE) {
        resolve({ done: true, value: undefined });
        return;
      }

      pendingRead = { resolve, reject };
    });
  }

  async function cancel(): Promise<void> {
    cancelled = true;
    if (xhr.readyState !== DONE && xhr.readyState !== UNSENT) {
      xhr.abort();
    }
    if (pendingRead) {
      pendingRead.reject(new AbortError());
      pendingRead = null;
    }
  }

  // Set up event handlers
  xhr.onprogress = handleProgress;
  xhr.onabort = () => cancel();

  // Since this is internal we can safely overwrite the existing handler
  xhr.onreadystatechange = () => {
    if (xhr.readyState === DONE && pendingRead) {
      resolvePendingRead();
    }
  };

  return { read, cancel };
};

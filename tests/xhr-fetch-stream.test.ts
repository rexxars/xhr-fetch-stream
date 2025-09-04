import { describe, it, expect } from "vitest";
import { xhrFetch } from "../src/xhr-fetch-stream";

describe("xhrFetch with real XMLHttpRequest", () => {
  it("should work with real API endpoint", async () => {
    const apiUrl = "https://espenhov.api.sanity.io/v1/ping";

    const response = await xhrFetch(apiUrl, {
      headers: {},
      cache: "no-store",
      redirect: "follow",
      signal: { aborted: false },
    });

    expect(response.status).toBe(200);
    expect(response.url).toBe(apiUrl);

    // Test streaming
    const reader = response.body?.getReader();
    expect(reader).toBeDefined();

    if (reader) {
      const decoder = new TextDecoder();
      const chunks: string[] = [];

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(decoder.decode(value));
        }
      }

      const fullText = chunks.join("");
      expect(fullText).toBe("PONG");
    }
  });

  it("should handle URL objects", async () => {
    const apiUrl = new URL("https://espenhov.api.sanity.io/v1/ping");

    const response = await xhrFetch(apiUrl, {
      headers: {},
      cache: "no-store",
      redirect: "follow",
      signal: { aborted: false },
    });

    expect(response.status).toBe(200);
    expect(response.url).toBe(apiUrl.href);
  });

  it("should handle abort signal", async () => {
    const abortController = new AbortController();
    const apiUrl = "https://espenhov.api.sanity.io/v1/ping";

    const fetchPromise = xhrFetch(apiUrl, {
      headers: {},
      cache: "no-store",
      redirect: "follow",
      signal: abortController.signal,
    });

    // Abort immediately
    abortController.abort();

    await expect(fetchPromise).rejects.toThrow("Aborted");
  });

  it("should handle credentials setting", async () => {
    const apiUrl = "https://espenhov.api.sanity.io/v1/users/me";

    // This should not throw with credentials: include
    const response = await xhrFetch(apiUrl, {
      headers: {},
      cache: "no-store",
      redirect: "follow",
      credentials: "include",
      signal: { aborted: false },
    });

    expect(response.status).toBe(200);
  });

  it("should stream response body progressively", async () => {
    const apiUrl = "https://espenhov.api.sanity.io/v1/ping";

    const response = await xhrFetch(apiUrl, {
      headers: {},
      cache: "no-store",
      redirect: "follow",
      signal: { aborted: false },
    });

    const reader = response.body?.getReader();
    expect(reader).toBeDefined();

    if (reader) {
      const decoder = new TextDecoder();
      const chunks: string[] = [];
      let chunkCount = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(decoder.decode(value));
          chunkCount++;
        }
      }

      const fullText = chunks.join("");
      expect(fullText).toBe("PONG");
      // We should get at least one chunk
      expect(chunkCount).toBeGreaterThan(0);
    }
  });

  it("should handle reader cancellation", async () => {
    const apiUrl = "https://espenhov.api.sanity.io/v1/ping";

    const response = await xhrFetch(apiUrl, {
      headers: {},
      cache: "no-store",
      redirect: "follow",
      signal: { aborted: false },
    });

    const reader = response.body?.getReader();
    expect(reader).toBeDefined();

    if (reader) {
      // Cancel the reader
      await reader.cancel();

      // Reading after cancel should reject
      await expect(reader.read()).rejects.toThrow("Aborted");
    }
  });

  it("should handle invalid URLs appropriately", async () => {
    const invalidUrl = "https://this-domain-should-not-exist-12345.com/test";

    await expect(
      xhrFetch(invalidUrl, {
        headers: {},
        cache: "no-store",
        redirect: "follow",
        signal: { aborted: false },
      })
    ).rejects.toThrow();
  });

  it("should set request headers correctly", async () => {
    const apiUrl = "https://espenhov.api.sanity.io/v1/ping";

    // This tests that headers don't cause errors
    const response = await xhrFetch(apiUrl, {
      headers: { "X-Custom-Header": "test-value" },
      cache: "no-store",
      redirect: "follow",
      signal: { aborted: false },
    });

    expect(response.status).toBe(200);
  });

  describe("AbortController cancellation tests", () => {
    const EXPORT_ENDPOINT =
      "https://espenhov.api.sanity.io/v1/data/export/production";
    const SSE_ENDPOINT =
      "https://espenhov.api.sanity.io/v1/data/listen/production?query=1&evs_preamble=1";
    const getSseUrl = (name: string = "") =>
      name
        ? `${SSE_ENDPOINT}&evs_last_event_id=${encodeURIComponent(name)}`
        : SSE_ENDPOINT;

    it("should handle immediate cancellation before request starts", async () => {
      const abortController = new AbortController();

      // Abort immediately before making the request
      abortController.abort();

      await expect(
        xhrFetch(getSseUrl("immediate-before"), {
          headers: {},
          cache: "no-store",
          redirect: "follow",
          signal: abortController.signal,
        })
      ).rejects.toThrow("Aborted");
    });

    it("should handle cancellation immediately after request starts", async () => {
      const abortController = new AbortController();

      const fetchPromise = xhrFetch(getSseUrl("immediate-after"), {
        headers: {},
        cache: "no-store",
        redirect: "follow",
        signal: abortController.signal,
      });

      // Abort very quickly after starting
      setTimeout(() => abortController.abort(), 1);

      await expect(fetchPromise).rejects.toThrow("Aborted");
    });

    it("should handle cancellation during streaming", async () => {
      const abortController = new AbortController();

      const response = await xhrFetch(getSseUrl("request-abort"), {
        headers: {},
        cache: "no-store",
        redirect: "follow",
        signal: abortController.signal,
      });

      expect(response.status).toBe(200);

      const reader = response.body?.getReader();
      expect(reader).toBeDefined();

      if (reader) {
        const decoder = new TextDecoder();
        const chunks: string[] = [];
        let chunkCount = 0;

        try {
          while (chunkCount < 3) {
            const { done, value } = await reader.read();
            if (done) {
              break;
            }
            if (value) {
              chunks.push(decoder.decode(value));
              chunkCount++;

              // Now abort while streaming
              if (chunkCount === 1) {
                abortController.abort();
              }
            }
          }

          // Next read should throw
          await expect(reader.read()).rejects.toThrow("Aborted");
        } catch (error) {
          // If we get an abort error during the initial reads, that's also valid
          expect(error.name).toBe("AbortError");
        }
      }
    });

    it("should handle reader cancellation during streaming", async () => {
      try {
        const response = await xhrFetch(EXPORT_ENDPOINT, {
          headers: {},
          cache: "no-store",
          redirect: "follow",
          signal: { aborted: false },
        });

        expect(response.status).toBe(200);

        const reader = response.body?.getReader();
        expect(reader).toBeDefined();

        if (reader) {
          const decoder = new TextDecoder();
          let chunkCount = 0;

          try {
            while (chunkCount < 2) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                decoder.decode(value); // Just decode, don't store
                chunkCount++;
              }
            }

            // Cancel the reader mid-stream
            await reader.cancel();

            // Subsequent reads should reject
            await expect(reader.read()).rejects.toThrow("Aborted");
          } catch (error) {
            // Stream might end naturally or be cancelled - both are valid
            expect(error.name).toBe("AbortError");
          }
        }
      } catch (error) {
        // If we get an abort error, that's expected
        expect(error.name).toBe("AbortError");
      }
    });

    it("should handle multiple abort calls gracefully", async () => {
      const abortController = new AbortController();

      const fetchPromise = xhrFetch(getSseUrl("multiple-abort"), {
        headers: {},
        cache: "no-store",
        redirect: "follow",
        signal: abortController.signal,
      });

      // Multiple abort calls should not cause issues
      abortController.abort();
      abortController.abort();
      abortController.abort();

      await expect(fetchPromise).rejects.toThrow("Aborted");
    });

    it("should handle cancellation with different timing", async () => {
      // Test various timing scenarios
      const timings = [10, 50, 100, 200];

      for (const delay of timings) {
        const abortController = new AbortController();

        const fetchPromise = xhrFetch(getSseUrl("abort-timing"), {
          headers: {},
          cache: "no-store",
          redirect: "follow",
          signal: abortController.signal,
        });

        // Abort after specific delay
        setTimeout(() => abortController.abort(), delay);

        await expect(fetchPromise).rejects.toThrow("Aborted");
      }
    });
  });
});

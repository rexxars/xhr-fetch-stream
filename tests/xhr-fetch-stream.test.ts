import { describe, it, expect } from "vitest";
import { xhrFetch } from "../src/xhr-fetch-stream";

describe("xhrFetch with real XMLHttpRequest", () => {
  it("should work with data URLs", async () => {
    const dataUrl = "data:text/plain,Hello%20World!";

    const response = await xhrFetch(dataUrl, {
      headers: {},
      cache: "no-store",
      redirect: "follow",
      signal: { aborted: false },
    });

    expect(response.status).toBe(200);
    expect(response.url).toBe(dataUrl);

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
      expect(fullText).toBe("Hello World!");
    }
  });

  it("should handle URL objects", async () => {
    const dataUrl = new URL("data:text/plain,Test%20URL%20Object");

    const response = await xhrFetch(dataUrl, {
      headers: {  },
      cache: "no-store",
      redirect: "follow",
      signal: { aborted: false },
    });

    expect(response.status).toBe(200);
    expect(response.url).toBe(dataUrl.href);
  });

  it("should handle abort signal", async () => {
    const abortController = new AbortController();
    const dataUrl = "data:text/plain,This%20should%20be%20aborted";

    const fetchPromise = xhrFetch(dataUrl, {
      headers: {  },
      cache: "no-store",
      redirect: "follow",
      signal: abortController.signal,
    });

    // Abort immediately
    abortController.abort();

    await expect(fetchPromise).rejects.toThrow("Request aborted");
  });

  it("should handle credentials setting", async () => {
    const dataUrl = "data:text/plain,Test%20credentials";

    // This should not throw with credentials: include
    const response = await xhrFetch(dataUrl, {
      headers: {  },
      cache: "no-store",
      redirect: "follow",
      credentials: "include",
      signal: { aborted: false },
    });

    expect(response.status).toBe(200);
  });

  it("should stream response body progressively", async () => {
    // Use a longer data URL to test streaming
    const longText =
      "This is a longer text that should be streamed in chunks when using XMLHttpRequest with onprogress events";
    const dataUrl = `data:text/plain,${encodeURIComponent(longText)}`;

    const response = await xhrFetch(dataUrl, {
      headers: {  },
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
      expect(fullText).toBe(longText);
      // We should get at least one chunk
      expect(chunkCount).toBeGreaterThan(0);
    }
  });

  it("should handle reader cancellation", async () => {
    const dataUrl = "data:text/plain,Test%20cancellation";

    const response = await xhrFetch(dataUrl, {
      headers: {  },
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
      await expect(reader.read()).rejects.toThrow("Request aborted");
    }
  });

  it("should handle invalid URLs appropriately", async () => {
    const invalidUrl = "https://this-domain-should-not-exist-12345.com/test";

    await expect(
      xhrFetch(invalidUrl, {
        headers: {  },
        cache: "no-store",
        redirect: "follow",
        signal: { aborted: false },
      })
    ).rejects.toThrow();
  });

  it("should set request headers correctly", async () => {
    const dataUrl = "data:text/plain,Header%20test";

    // This tests that headers don't cause errors (we can't easily inspect them with data URLs)
    const response = await xhrFetch(dataUrl, {
      headers: {
        ,
        "X-Custom-Header": "test-value",
      },
      cache: "no-store",
      redirect: "follow",
      signal: { aborted: false },
    });

    expect(response.status).toBe(200);
  });

  describe("AbortController cancellation tests", () => {
    const SSE_ENDPOINT =
      "https://espenhov.api.sanity.io/v1/data/listen/production?query=1";

    it("should handle immediate cancellation before request starts", async () => {
      const abortController = new AbortController();

      // Abort immediately before making the request
      abortController.abort();

      await expect(
        xhrFetch(SSE_ENDPOINT, {
          headers: {  },
          cache: "no-store",
          redirect: "follow",
          signal: abortController.signal,
        })
      ).rejects.toThrow("Request aborted");
    });

    it("should handle cancellation immediately after request starts", async () => {
      const abortController = new AbortController();

      const fetchPromise = xhrFetch(SSE_ENDPOINT, {
        headers: {  },
        cache: "no-store",
        redirect: "follow",
        signal: abortController.signal,
      });

      // Abort very quickly after starting
      setTimeout(() => abortController.abort(), 1);

      await expect(fetchPromise).rejects.toThrow("Request aborted");
    });

    it("should handle cancellation during streaming", async () => {
      const abortController = new AbortController();

      try {
        const response = await xhrFetch(SSE_ENDPOINT, {
          headers: {  },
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
            // Read some chunks first
            while (chunkCount < 3) {
              const { done, value } = await reader.read();
              if (done) break;
              if (value) {
                chunks.push(decoder.decode(value));
                chunkCount++;
              }
            }

            // Now abort while streaming
            abortController.abort();

            // Next read should throw
            await expect(reader.read()).rejects.toThrow("Request aborted");
          } catch (error) {
            // If we get an abort error during the initial reads, that's also valid
            expect(error.name).toBe("AbortError");
          }
        }
      } catch (error) {
        // If the initial request fails due to network issues, skip this test
        if (error.message.includes("Failed to fetch")) {
          console.log("Skipping test due to network failure");
          return;
        }
        throw error;
      }
    });

    it("should handle reader cancellation during streaming", async () => {
      try {
        const response = await xhrFetch(SSE_ENDPOINT, {
          headers: {  },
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
            // Read a few chunks first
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
            await expect(reader.read()).rejects.toThrow("Request aborted");
          } catch (error) {
            // Stream might end naturally or be cancelled - both are valid
            expect(error.name).toBe("AbortError");
          }
        }
      } catch (error) {
        if (error.message.includes("Failed to fetch")) {
          console.log("Skipping test due to network failure");
          return;
        }
        throw error;
      }
    });

    it("should properly cleanup resources when cancelled", async () => {
      const abortController = new AbortController();

      try {
        const response = await xhrFetch(SSE_ENDPOINT, {
          headers: {  },
          cache: "no-store",
          redirect: "follow",
          signal: abortController.signal,
        });

        const reader = response.body?.getReader();
        expect(reader).toBeDefined();

        if (reader) {
          // Start reading
          const readPromise = reader.read();

          // Abort immediately
          abortController.abort();

          // The read should be rejected
          await expect(readPromise).rejects.toThrow("Request aborted");

          // Further reads should also reject
          await expect(reader.read()).rejects.toThrow("Request aborted");
        }
      } catch (error) {
        if (error.message.includes("Failed to fetch")) {
          console.log("Skipping test due to network failure");
          return;
        }
        throw error;
      }
    });

    it("should handle multiple abort calls gracefully", async () => {
      const abortController = new AbortController();

      const fetchPromise = xhrFetch(SSE_ENDPOINT, {
        headers: {  },
        cache: "no-store",
        redirect: "follow",
        signal: abortController.signal,
      });

      // Multiple abort calls should not cause issues
      abortController.abort();
      abortController.abort();
      abortController.abort();

      await expect(fetchPromise).rejects.toThrow("Request aborted");
    });

    it("should handle cancellation with different timing", async () => {
      // Test various timing scenarios
      const timings = [10, 50, 100, 200];

      for (const delay of timings) {
        const abortController = new AbortController();

        const fetchPromise = xhrFetch(SSE_ENDPOINT, {
          headers: {  },
          cache: "no-store",
          redirect: "follow",
          signal: abortController.signal,
        });

        // Abort after specific delay
        setTimeout(() => abortController.abort(), delay);

        try {
          await expect(fetchPromise).rejects.toThrow("Request aborted");
        } catch (error) {
          // If we get a network failure instead of abort, that's also acceptable
          // as the timing might cause the network error to happen first
          if (error.message && error.message.includes("Failed to fetch")) {
            console.log(`Network failure for delay ${delay}ms - acceptable`);
            continue;
          }
          throw error;
        }
      }
    });
  });
});

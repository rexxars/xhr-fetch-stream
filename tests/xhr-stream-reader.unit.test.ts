import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createXhrStreamReader } from "../src/xhr-stream-reader";
import { AbortError } from "../src/errors";
import type { ReaderLike } from "../src/types";

// Mock XMLHttpRequest
class MockXMLHttpRequest {
  public readyState = 0; // UNSENT
  public responseText = "";

  public onprogress: (() => void) | null = null;
  public onabort: (() => void) | null = null;
  public onreadystatechange: (() => void) | null = null;

  private aborted = false;

  abort() {
    this.readyState = 0; // UNSENT
    this.aborted = true;
    this.onabort?.();
  }

  // Test helpers
  simulateProgress(text: string) {
    this.responseText = text;
    this.onprogress?.();
  }

  simulateStateChange(readyState: number) {
    this.readyState = readyState;
    this.onreadystatechange?.();
  }

  simulateAbort() {
    this.abort();
  }

  isAborted() {
    return this.aborted;
  }
}

describe("XhrStreamReader unit tests", () => {
  let mockXhr: MockXMLHttpRequest;
  let reader: ReaderLike;

  beforeEach(() => {
    mockXhr = new MockXMLHttpRequest();
    // Set to active state to avoid being considered cancelled
    mockXhr.readyState = 2; // HEADERS_RECEIVED
    reader = createXhrStreamReader(mockXhr as any);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it("should set up event handlers on construction", () => {
    expect(mockXhr.onprogress).toBeDefined();
    expect(mockXhr.onabort).toBeDefined();
    expect(mockXhr.onreadystatechange).toBeDefined();
  });

  it("should read available content immediately", async () => {
    mockXhr.responseText = "Hello World";

    const result = await reader.read();

    expect(result.done).toBe(false);
    expect(new TextDecoder().decode(result.value)).toBe("Hello World");
  });

  it("should return done when readyState is DONE", async () => {
    mockXhr.simulateStateChange(4); // DONE

    const result = await reader.read();

    expect(result.done).toBe(true);
    expect(result.value).toBeUndefined();
  });

  it("should handle progressive content", async () => {
    mockXhr.responseText = "Hello";

    const result1 = await reader.read();
    expect(new TextDecoder().decode(result1.value)).toBe("Hello");

    // Simulate more content arriving
    mockXhr.responseText = "Hello World";
    const result2 = await reader.read();
    expect(new TextDecoder().decode(result2.value)).toBe(" World");
  });

  it("should wait for progress events when no new content", async () => {
    mockXhr.responseText = "Initial";
    await reader.read(); // Consume initial content

    // Start a read that should wait
    const readPromise = reader.read();

    // Simulate progress event with new content
    setTimeout(() => {
      mockXhr.simulateProgress("Initial New Content");
    }, 10);

    const result = await readPromise;
    expect(new TextDecoder().decode(result.value)).toBe(" New Content");
  });

  it("should resolve pending read when request completes", async () => {
    mockXhr.responseText = "Initial";
    await reader.read(); // Consume initial content

    // Start a read that should wait
    const readPromise = reader.read();

    // Simulate request completion
    setTimeout(() => {
      mockXhr.simulateStateChange(4); // DONE
    }, 10);

    const result = await readPromise;
    expect(result.done).toBe(true);
  });

  it("should reject on cancel", async () => {
    await reader.cancel();

    await expect(reader.read()).rejects.toThrow("Aborted");
  });

  it("should abort XHR on cancel when active", async () => {
    const abortSpy = vi.spyOn(mockXhr, "abort");
    mockXhr.readyState = 2; // HEADERS_RECEIVED - active state

    await reader.cancel();

    expect(abortSpy).toHaveBeenCalled();
  });

  it("should not abort XHR on cancel when already done", async () => {
    const abortSpy = vi.spyOn(mockXhr, "abort");
    mockXhr.readyState = 4; // DONE

    await reader.cancel();

    expect(abortSpy).not.toHaveBeenCalled();
  });

  it("should not abort XHR on cancel when already unsent", async () => {
    const abortSpy = vi.spyOn(mockXhr, "abort");
    mockXhr.readyState = 0; // UNSENT

    await reader.cancel();

    expect(abortSpy).not.toHaveBeenCalled();
  });

  it("should reject pending reads on cancel", async () => {
    mockXhr.responseText = "Initial";
    await reader.read(); // Consume initial content

    const readPromise = reader.read(); // This will wait

    setTimeout(() => reader.cancel(), 10);

    await expect(readPromise).rejects.toThrow("Aborted");
  });

  it("should handle XHR abort event", async () => {
    mockXhr.responseText = "Initial";
    await reader.read(); // Consume initial content

    const readPromise = reader.read(); // This will wait

    setTimeout(() => mockXhr.simulateAbort(), 10);

    await expect(readPromise).rejects.toThrow("Aborted");
  });

  it("should detect cancellation from XHR state", async () => {
    mockXhr.readyState = 0; // UNSENT (cancelled state)

    await expect(reader.read()).rejects.toThrow("Aborted");
  });

  it("should handle empty responseText", async () => {
    mockXhr.responseText = "";

    // Should wait for content since there's nothing to read
    const readPromise = reader.read();

    setTimeout(() => {
      mockXhr.simulateProgress("Content");
    }, 10);

    const result = await readPromise;
    expect(new TextDecoder().decode(result.value)).toBe("Content");
  });

  it("should handle null responseText", async () => {
    // @ts-ignore - testing edge case
    mockXhr.responseText = null;

    const readPromise = reader.read();

    setTimeout(() => {
      mockXhr.responseText = "Content";
      mockXhr.simulateProgress("Content");
    }, 10);

    const result = await readPromise;
    expect(new TextDecoder().decode(result.value)).toBe("Content");
  });

  it("should handle progress event with no new content", async () => {
    mockXhr.responseText = "Content";
    await reader.read(); // Consume content

    const readPromise = reader.read(); // Wait for more

    // Progress event but no new content
    setTimeout(() => {
      mockXhr.onprogress?.();
    }, 10);

    // Should still be waiting, so complete the request
    setTimeout(() => {
      mockXhr.simulateStateChange(4); // DONE
    }, 20);

    const result = await readPromise;
    expect(result.done).toBe(true);
  });

  it("should handle multiple consecutive reads", async () => {
    const results = [];

    mockXhr.responseText = "Part1";
    results.push(await reader.read());

    mockXhr.responseText = "Part1Part2";
    results.push(await reader.read());

    mockXhr.responseText = "Part1Part2Part3";
    results.push(await reader.read());

    mockXhr.simulateStateChange(4); // DONE
    results.push(await reader.read());

    expect(new TextDecoder().decode(results[0].value)).toBe("Part1");
    expect(new TextDecoder().decode(results[1].value)).toBe("Part2");
    expect(new TextDecoder().decode(results[2].value)).toBe("Part3");
    expect(results[3].done).toBe(true);
  });

  it("should handle cancellation during progress handling", async () => {
    mockXhr.responseText = "Initial";
    await reader.read(); // Consume initial content

    const readPromise = reader.read(); // This will wait

    // Cancel during progress handling
    mockXhr.onprogress = () => {
      reader.cancel();
    };

    setTimeout(() => {
      mockXhr.simulateProgress("Initial More");
    }, 10);

    await expect(readPromise).rejects.toThrow("Aborted");
  });

  it("should return response body when request completes without progress events", async () => {
    // Simulate a scenario where XHR completes without emitting progress events
    // but has response content that needs to be read
    mockXhr.responseText = "Response content from server";

    // Simulate request going directly to DONE state without progress events
    mockXhr.simulateStateChange(4); // DONE

    const result = await reader.read();

    expect(result.done).toBe(false);
    expect(new TextDecoder().decode(result.value)).toBe(
      "Response content from server",
    );

    // Next read should indicate completion
    const result2 = await reader.read();
    expect(result2.done).toBe(true);
  });

  it("should return remaining content when state changes to DONE with pending read", async () => {
    mockXhr.responseText = "Initial";
    await reader.read(); // Consume initial content

    // Start a read that will wait
    const readPromise = reader.read();

    // Simulate more content arriving and request completing without progress event
    setTimeout(() => {
      mockXhr.responseText = "Initial Additional content";
      mockXhr.simulateStateChange(4); // DONE
    }, 10);

    const result = await readPromise;
    expect(result.done).toBe(false);
    expect(new TextDecoder().decode(result.value)).toBe(" Additional content");

    // Next read should indicate completion
    const result2 = await reader.read();
    expect(result2.done).toBe(true);
  });
});

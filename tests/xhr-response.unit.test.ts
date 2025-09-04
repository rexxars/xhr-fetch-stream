import { describe, it, expect, vi, beforeEach } from "vitest";
import { XhrResponse } from "../src/xhr-response";
import { createXhrStreamReader } from "../src/xhr-stream-reader";

// Mock XMLHttpRequest
class MockXMLHttpRequest {
  public status = 200;
  public responseURL = "";
  private headers: Record<string, string> = {};

  getResponseHeader(name: string): string | null {
    return this.headers[name] || null;
  }

  setResponseHeaders(headers: Record<string, string>) {
    this.headers = headers;
  }
}

// Mock createXhrStreamReader
vi.mock("../src/xhr-stream-reader", () => ({
  createXhrStreamReader: vi.fn().mockImplementation(() => ({
    read: vi.fn(),
    cancel: vi.fn(),
  })),
}));

describe("XhrResponse unit tests", () => {
  let mockXhr: MockXMLHttpRequest;

  beforeEach(() => {
    mockXhr = new MockXMLHttpRequest();
    vi.clearAllMocks();
  });

  it("should initialize with correct status", () => {
    mockXhr.status = 404;
    const response = new XhrResponse(mockXhr as any, "https://example.com");

    expect(response.status).toBe(404);
  });

  it("should use responseURL when available", () => {
    mockXhr.responseURL = "https://redirected.com/path";
    const response = new XhrResponse(mockXhr as any, "https://example.com");

    expect(response.url).toBe("https://redirected.com/path");
  });

  it("should fallback to original URL when responseURL is empty", () => {
    mockXhr.responseURL = "";
    const response = new XhrResponse(mockXhr as any, "https://example.com");

    expect(response.url).toBe("https://example.com");
  });

  it("should detect redirected when URLs differ", () => {
    mockXhr.responseURL = "https://redirected.com/path";
    const response = new XhrResponse(mockXhr as any, "https://example.com");

    expect(response.redirected).toBe(true);
  });

  it("should not be redirected when URLs are the same", () => {
    mockXhr.responseURL = "https://example.com";
    const response = new XhrResponse(mockXhr as any, "https://example.com");

    expect(response.redirected).toBe(false);
  });

  it("should not be redirected when responseURL is empty", () => {
    mockXhr.responseURL = "";
    const response = new XhrResponse(mockXhr as any, "https://example.com");

    expect(response.redirected).toBe(false);
  });

  it("should provide headers interface", () => {
    mockXhr.setResponseHeaders({
      "Content-Type": "application/json",
      Authorization: "Bearer token",
    });

    const response = new XhrResponse(mockXhr as any, "https://example.com");

    expect(response.headers.get("Content-Type")).toBe("application/json");
    expect(response.headers.get("Authorization")).toBe("Bearer token");
    expect(response.headers.get("Non-Existent")).toBe(null);
  });

  it("should provide body with getReader method", () => {
    const response = new XhrResponse(mockXhr as any, "https://example.com");

    expect(response.body).toBeDefined();
    expect(typeof response.body.getReader).toBe("function");
  });

  it("should create XhrStreamReader when getReader is called", () => {
    const response = new XhrResponse(mockXhr as any, "https://example.com");
    const reader = response.body.getReader();

    expect(createXhrStreamReader).toHaveBeenCalledWith(mockXhr);
    expect(reader).toBeDefined();
  });

  it("should handle null responseURL", () => {
    // @ts-ignore - testing edge case
    mockXhr.responseURL = null;
    const response = new XhrResponse(mockXhr as any, "https://example.com");

    expect(response.url).toBe("https://example.com");
    expect(response.redirected).toBe(false);
  });

  it("should handle undefined responseURL", () => {
    // @ts-ignore - testing edge case
    mockXhr.responseURL = undefined;
    const response = new XhrResponse(mockXhr as any, "https://example.com");

    expect(response.url).toBe("https://example.com");
    expect(response.redirected).toBe(false);
  });

  it("should preserve all response properties as readonly", () => {
    const response = new XhrResponse(mockXhr as any, "https://example.com");

    // These should be readonly - TypeScript will catch compilation errors
    expect(response.body).toBeDefined();
    expect(response.url).toBeDefined();
    expect(response.status).toBeDefined();
    expect(response.redirected).toBeDefined();
    expect(response.headers).toBeDefined();
  });
});

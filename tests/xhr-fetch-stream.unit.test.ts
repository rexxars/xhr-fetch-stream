import { describe, it, expect, vi, beforeEach } from "vitest";
import { xhrFetch_ } from "../src/xhr-fetch-stream";
import { XhrResponse } from "../src/xhr-response";

// Mock XMLHttpRequest
class MockXMLHttpRequest {
  public readyState = 0;
  public status = 200;
  public statusText = "OK";
  public responseText = "";
  public responseURL = "";
  public withCredentials = false;

  private headers: Record<string, string> = {};
  private requestHeaders: Record<string, string> = {};
  private _sentSuccessfully = false;

  public onreadystatechange: (() => void) | null = null;
  public onprogress: (() => void) | null = null;
  public onerror: (() => void) | null = null;
  public onabort: (() => void) | null = null;
  public ontimeout: (() => void) | null = null;

  open(method: string, url: string, async: boolean) {
    this.responseURL = url;
  }

  setRequestHeader(name: string, value: string) {
    this.requestHeaders[name] = value;
  }

  getResponseHeader(name: string): string | null {
    return this.headers[name] || null;
  }

  send() {
    // Only simulate headers received if no error/timeout/abort will happen
    this._sentSuccessfully = true;
    setTimeout(() => {
      if (this._sentSuccessfully) {
        this.readyState = 2; // HEADERS_RECEIVED
        this.onreadystatechange?.();
      }
    }, 0);
  }

  abort() {
    this._sentSuccessfully = false;
    this.readyState = 0; // UNSENT
    this.onabort?.();
  }

  // Test helpers
  setStatus(status: number, statusText = "") {
    this.status = status;
    this.statusText = statusText;
  }

  setResponseHeaders(headers: Record<string, string>) {
    this.headers = headers;
  }

  simulateError() {
    this._sentSuccessfully = false;
    setTimeout(() => this.onerror?.(), 0);
  }

  simulateTimeout() {
    this._sentSuccessfully = false;
    setTimeout(() => this.ontimeout?.(), 0);
  }
}

describe("xhrFetch unit tests", () => {
  let mockXhr: MockXMLHttpRequest;
  let MockXHRConstructor: any;

  beforeEach(() => {
    mockXhr = new MockXMLHttpRequest();
    MockXHRConstructor = vi.fn(() => mockXhr);
  });

  it("should create XHR request with correct URL", async () => {
    const spy = vi.spyOn(mockXhr, "open");

    const promise = xhrFetch_(
      "https://example.com/test",
      {},
      MockXHRConstructor,
    );

    expect(spy).toHaveBeenCalledWith("GET", "https://example.com/test", true);
    await promise;
  });

  it("should handle URL objects", async () => {
    const spy = vi.spyOn(mockXhr, "open");
    const url = new URL("https://example.com/test");

    const promise = xhrFetch_(url, {}, MockXHRConstructor);

    expect(spy).toHaveBeenCalledWith("GET", "https://example.com/test", true);
    await promise;
  });

  it("should set request headers", async () => {
    const spy = vi.spyOn(mockXhr, "setRequestHeader");

    const promise = xhrFetch_(
      "https://example.com",
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer token",
        },
      },
      MockXHRConstructor,
    );

    expect(spy).toHaveBeenCalledWith("Content-Type", "application/json");
    expect(spy).toHaveBeenCalledWith("Authorization", "Bearer token");
    await promise;
  });

  it("should set withCredentials for include", async () => {
    const promise = xhrFetch_(
      "https://example.com",
      {
        credentials: "include",
      },
      MockXHRConstructor,
    );

    expect(mockXhr.withCredentials).toBe(true);
    await promise;
  });

  it("should set withCredentials to false for omit", async () => {
    mockXhr.withCredentials = true; // Start with true
    const promise = xhrFetch_(
      "https://example.com",
      {
        credentials: "omit",
      },
      MockXHRConstructor,
    );

    expect(mockXhr.withCredentials).toBe(false);
    await promise;
  });

  it("should handle already aborted signal", async () => {
    const signal = { aborted: true, addEventListener: vi.fn() };

    await expect(
      xhrFetch_("https://example.com", { signal }, MockXHRConstructor),
    ).rejects.toThrow("Aborted");
  });

  it("should handle abort signal during request", async () => {
    const mockAddEventListener = vi.fn();
    const signal = { aborted: false, addEventListener: mockAddEventListener };
    const abortSpy = vi.spyOn(mockXhr, "abort");

    const promise = xhrFetch_(
      "https://example.com",
      { signal },
      MockXHRConstructor,
    );

    expect(mockAddEventListener).toHaveBeenCalledWith(
      "abort",
      expect.any(Function),
    );

    // Simulate abort
    const abortHandler = mockAddEventListener.mock.calls[0][1];
    abortHandler();

    expect(abortSpy).toHaveBeenCalled();
    await expect(promise).rejects.toThrow("Aborted");
  });

  it("should reject on XHR error", async () => {
    mockXhr.setStatus(404, "Not Found");

    const promise = xhrFetch_("https://example.com", {}, MockXHRConstructor);
    // Simulate error before headers received - no setTimeout needed
    mockXhr.simulateError();

    await expect(promise).rejects.toThrow(
      "Failed to fetch: HTTP 404 Not Found",
    );
  });

  it("should reject on XHR timeout", async () => {
    const promise = xhrFetch_("https://example.com", {}, MockXHRConstructor);
    mockXhr.simulateTimeout();

    await expect(promise).rejects.toThrow("Request timeout");
  });

  it("should reject on XHR abort", async () => {
    const promise = xhrFetch_("https://example.com", {}, MockXHRConstructor);
    // Abort immediately, before headers are received
    mockXhr.abort();

    await expect(promise).rejects.toThrow("Aborted");
  });

  it("should return XhrResponse on success", async () => {
    mockXhr.setStatus(200, "OK");
    mockXhr.setResponseHeaders({ "Content-Type": "application/json" });

    const response = await xhrFetch_(
      "https://example.com",
      {},
      MockXHRConstructor,
    );

    expect(response).toBeInstanceOf(XhrResponse);
    expect(response.status).toBe(200);
    expect(response.url).toBe("https://example.com");
  });

  it("should handle XMLHttpRequest unavailable", async () => {
    // Pass null to force the function to use globalThis.XMLHttpRequest (which we'll delete)
    const originalXMLHttpRequest = globalThis.XMLHttpRequest;
    // @ts-ignore
    delete globalThis.XMLHttpRequest;

    await expect(xhrFetch_("https://example.com", {})).rejects.toThrow(
      "XMLHttpRequest is not available",
    );

    globalThis.XMLHttpRequest = originalXMLHttpRequest;
  });

  it("should handle send() exceptions", async () => {
    vi.spyOn(mockXhr, "send").mockImplementation(() => {
      throw new Error("Network error");
    });

    await expect(
      xhrFetch_("https://example.com", {}, MockXHRConstructor),
    ).rejects.toThrow("Network error");
  });
});

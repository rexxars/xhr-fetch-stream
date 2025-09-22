/**
 * Minimal XMLHttpRequest-like interface for legacy environments
 *
 * @internal
 */
export interface XMLHttpRequestLike {
  readonly readyState: number
  readonly responseText: string
  readonly responseURL: string
  readonly status: number
  readonly statusText: string
  withCredentials: boolean
  onreadystatechange: ((this: XMLHttpRequestLike, ev: unknown) => void) | null
  onabort: ((this: XMLHttpRequestLike, ev: unknown) => void) | null
  onprogress: ((this: XMLHttpRequestLike, ev: unknown) => void) | null
  onerror: ((this: XMLHttpRequestLike, ev: unknown) => void) | null
  ontimeout: ((this: XMLHttpRequestLike, ev: unknown) => void) | null
  abort(): void
  getResponseHeader(name: string): string | null
  open(method: string, url: string, async?: boolean): void
  send(data?: unknown): void
  setRequestHeader(name: string, value: string): void
}

/**
 * Minimal XMLHttpRequest constructor interface for legacy environments
 *
 * @internal
 */
export type XmlHttpRequestLikeConstructor = {
  new (): XMLHttpRequestLike
  prototype: XMLHttpRequestLike
}

/**
 * Minimal TextEncoder interface for legacy environments
 *
 * @internal
 */
export interface TextEncoderLike {
  encode(input?: string | undefined): Uint8Array
}

/**
 * Get an instance of a TextEncoder
 *
 * @returns A TextEncoder-like instance
 * @internal
 */
export function getTextEncoder(): TextEncoderLike {
  const g = globalThis as Record<string, unknown>
  const TextEncoder = g['TextEncoder'] as unknown as {new (): TextEncoderLike}
  if (
    !TextEncoder ||
    typeof TextEncoder !== 'function' ||
    typeof TextEncoder.constructor !== 'function'
  ) {
    throw notAvailable('TextEncoder')
  }

  return new TextEncoder()
}

/**
 * Get an instance of XMLHttpRequest-like object.
 *
 * @param xhr - Optional XMLHttpRequest constructor (mostly for mocking)
 * @returns An instance of XMLHttpRequest-like object
 * @internal
 */
export function getXhr(
  xhr?: XmlHttpRequestLikeConstructor,
): XMLHttpRequestLike {
  const g = globalThis as Record<string, unknown>
  const XHR = xhr || g['XMLHttpRequest']
  if (!XHR || typeof XHR !== 'function') {
    throw notAvailable('XMLHttpRequest')
  }

  return new (XHR as unknown as XmlHttpRequestLikeConstructor)()
}

function notAvailable(name: string): Error {
  return new Error(`${name} is not available`)
}

import "@testing-library/jest-dom/vitest"
import { afterEach, vi } from "vitest"
import { cleanup } from "@testing-library/react"

// jsdom lacks a few browser APIs that Radix and the app rely on.
class ResizeObserver { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = ResizeObserver as unknown as typeof globalThis.ResizeObserver
window.matchMedia = window.matchMedia || ((query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }) as unknown as MediaQueryList)
Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || function () {}
Element.prototype.hasPointerCapture = Element.prototype.hasPointerCapture || (() => false)
Element.prototype.releasePointerCapture = Element.prototype.releasePointerCapture || (() => {})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); localStorage.clear(); sessionStorage.clear() })

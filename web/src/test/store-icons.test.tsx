import { describe, expect, it } from "vitest"
import { render } from "@testing-library/react"
import { StoreIcon } from "@/components/platform-icon"

describe("store icons", () => {
  it("shows the App Store and Google Play logos for both RevenueCat and release store names", () => {
    const fills = (store: string) => [...render(<StoreIcon store={store} />).container.querySelectorAll("path")].map((p) => p.getAttribute("fill"))
    for (const store of ["app_store", "mac_app_store"]) expect(fills(store)).toEqual([expect.stringMatching(/^url\(#/), "#fff"])
    for (const store of ["play_store", "play"]) expect(fills(store)).toEqual(["#ea4335", "#fbbc04", "#4285f4", "#34a853"])
    // Two App Store logos on a page keep separate gradients.
    const { container } = render(<><StoreIcon store="app_store" /><StoreIcon store="app_store" /></>)
    const ids = [...container.querySelectorAll("linearGradient")].map((g) => g.id)
    expect(new Set(ids).size).toBe(2)
  })
})

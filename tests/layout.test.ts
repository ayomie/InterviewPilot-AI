import { describe, expect, it } from 'vitest'
import { DEFAULT_COACH_RECT, fitToDisplays, toFractions, toPixels } from '../src/shared/layout'
import { DEFAULT_SETTINGS, SettingsSchema } from '../src/shared/ipc'

describe('coaching panel layout', () => {
  it('keeps the panel inside the page and at least its minimum size', () => {
    expect(toPixels({ x: 0.9, y: 0.9, w: 0.5, h: 0.5 }, 1000, 800)).toEqual({ x: 500, y: 400, w: 500, h: 400 })
    expect(toPixels({ x: 0, y: 0, w: 0.05, h: 0.05 }, 1000, 800)).toEqual({ x: 0, y: 0, w: 320, h: 240 })
    // Container smaller than the minimum: fill it rather than overflow.
    expect(toPixels(DEFAULT_COACH_RECT, 300, 200)).toEqual({ x: 0, y: 0, w: 300, h: 200 })
  })

  it('stores position as fractions so it survives window resizes', () => {
    const px = toPixels(DEFAULT_COACH_RECT, 1200, 800)
    const f = toFractions(px, 1200, 800)
    const again = toPixels(f, 1600, 1000)
    expect(again.x / 1600).toBeCloseTo(DEFAULT_COACH_RECT.x, 2)
    expect(again.w / 1600).toBeCloseTo(DEFAULT_COACH_RECT.w, 2)
  })
})

describe('focus window on multiple monitors', () => {
  const laptop = { x: 0, y: 0, w: 1440, h: 875 }
  const external = { x: 1440, y: -200, w: 2560, h: 1415 }

  it('keeps a window that is on any connected display', () => {
    const b = { x: 2000, y: 100, w: 420, h: 620 }
    expect(fitToDisplays(b, [laptop, external])).toEqual(b)
  })

  it('brings a window back when its monitor is unplugged', () => {
    const r = fitToDisplays({ x: 3000, y: 100, w: 420, h: 620 }, [laptop])
    expect(r).toEqual({ x: 1020, y: 100, w: 420, h: 620 })
  })

  it('shrinks a window that is larger than the remaining display', () => {
    const r = fitToDisplays({ x: 3000, y: -150, w: 2000, h: 1200 }, [laptop])
    expect(r).toEqual({ x: 0, y: 0, w: 1440, h: 875 })
  })
})

describe('appearance settings', () => {
  it('defaults are valid and Standard mode is solid', () => {
    expect(() => SettingsSchema.parse(DEFAULT_SETTINGS)).not.toThrow()
    expect(DEFAULT_SETTINGS['ui.viewMode']).toBe('standard')
    expect(DEFAULT_SETTINGS['ui.windowOpacity']).toBe(1)
  })

  it('rejects opacity that would make text unreadable', () => {
    expect(SettingsSchema.shape['ui.windowOpacity'].safeParse(0.1).success).toBe(false)
    expect(SettingsSchema.shape['ui.panelOpacity'].safeParse(0.05).success).toBe(false)
  })
})

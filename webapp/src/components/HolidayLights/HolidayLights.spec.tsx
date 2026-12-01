import { render, screen } from '@testing-library/react'
import HolidayLights from './HolidayLights'

let originalResizeObserver: typeof ResizeObserver | undefined

beforeEach(() => {
  originalResizeObserver = window.ResizeObserver
  // Without it the component reads the width once and stops listening, which is all these specs need.
  ;(window as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver = undefined
})

afterEach(() => {
  ;(window as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver = originalResizeObserver
  jest.restoreAllMocks()
})

const givenTheBarIsWide = (px: number) => jest.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(px)

describe('when the bar has no width yet', () => {
  beforeEach(() => {
    givenTheBarIsWide(0)
  })

  it('should draw nothing', () => {
    render(<HolidayLights />)
    expect(screen.getByTestId('holiday-lights')).toBeEmptyDOMElement()
  })
})

describe('when the bar has a width', () => {
  describe('and it does not divide into whole spans', () => {
    beforeEach(() => {
      givenTheBarIsWide(300)
    })

    it('should round up to whole spans of three bulbs, so the string never stops short of the right edge', () => {
      render(<HolidayLights />)
      expect(screen.getAllByTestId('holiday-bulb')).toHaveLength(9)
    })
  })

  describe('and it spans several bulbs', () => {
    beforeEach(() => {
      givenTheBarIsWide(480)
    })

    it('should never put the same colour on two neighbouring bulbs', () => {
      render(<HolidayLights />)
      const colors = screen.getAllByTestId('holiday-bulb').map(bulb => bulb.style.getPropertyValue('--bulb'))
      expect(colors.slice(1).every((color, i) => color !== colors[i])).toBe(true)
    })
  })

  describe('and assistive technology reads the page', () => {
    beforeEach(() => {
      givenTheBarIsWide(240)
    })

    it('should be hidden from it', () => {
      render(<HolidayLights />)
      expect(screen.getByTestId('holiday-lights')).toHaveAttribute('aria-hidden', 'true')
    })
  })
})

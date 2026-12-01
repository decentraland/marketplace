import { act, render, screen } from '@testing-library/react'
import Snowfall from './Snowfall'

type ReducedMotion = { set: (reduce: boolean) => void }

let originalMatchMedia: typeof window.matchMedia

const givenReducedMotion = (reduce: boolean): ReducedMotion => {
  const listeners: Array<() => void> = []
  const query = {
    matches: reduce,
    addEventListener: (_: string, listener: () => void) => listeners.push(listener),
    removeEventListener: jest.fn()
  }
  window.matchMedia = jest.fn().mockReturnValue(query)
  return {
    set: (next: boolean) => {
      query.matches = next
      listeners.forEach(listener => listener())
    }
  }
}

beforeEach(() => {
  originalMatchMedia = window.matchMedia
})

afterEach(() => {
  window.matchMedia = originalMatchMedia
  jest.restoreAllMocks()
})

describe('when the reader has not asked for less motion', () => {
  let motion: ReducedMotion

  beforeEach(() => {
    motion = givenReducedMotion(false)
  })

  it('should render a canvas for the requested depth, hidden from assistive technology', () => {
    render(<Snowfall depth="front" />)
    const canvas = screen.getByTestId('snowfall-front')
    expect(canvas.tagName).toBe('CANVAS')
    expect(canvas).toHaveAttribute('data-depth', 'front')
    expect(canvas).toHaveAttribute('aria-hidden', 'true')
  })

  describe('and turns reduced motion on while the page is open', () => {
    it('should stop snowing', () => {
      render(<Snowfall depth="back" />)
      act(() => motion.set(true))
      expect(screen.queryByTestId('snowfall-back')).not.toBeInTheDocument()
    })
  })
})

describe('when the reader asked for less motion', () => {
  beforeEach(() => {
    givenReducedMotion(true)
  })

  it('should render nothing', () => {
    render(<Snowfall depth="back" />)
    expect(screen.queryByTestId('snowfall-back')).not.toBeInTheDocument()
  })
})

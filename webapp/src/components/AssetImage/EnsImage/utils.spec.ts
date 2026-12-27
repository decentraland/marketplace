describe('when drawing the image of a NAME', () => {
  const originalFontFace = global.FontFace
  const originalImage = global.Image

  let load: jest.Mock
  let context: Record<string, unknown> & { fillText: jest.Mock; drawImage: jest.Mock }
  let canvas: HTMLCanvasElement
  let drawnTexts: { text: string; font: unknown }[]
  let drawImage: typeof import('./utils').drawImage

  // The font starts loading when the module is imported, so each test imports it again
  const importModule = () => {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      drawImage = (require('./utils') as typeof import('./utils')).drawImage
    })
  }

  beforeEach(() => {
    load = jest.fn()
    global.FontFace = jest.fn(() => ({ load })) as unknown as typeof FontFace
    global.Image = class {
      onload?: () => void
      set src(_value: string) {
        setTimeout(() => this.onload?.())
      }
    } as unknown as typeof Image
    canvas = document.createElement('canvas')
    drawnTexts = []
    context = {
      canvas,
      fillRect: jest.fn(),
      beginPath: jest.fn(),
      moveTo: jest.fn(),
      lineTo: jest.fn(),
      quadraticCurveTo: jest.fn(),
      closePath: jest.fn(),
      clip: jest.fn(),
      createLinearGradient: jest.fn(() => ({ addColorStop: jest.fn() })),
      fillText: jest.fn((text: string) => drawnTexts.push({ text, font: context.font })),
      drawImage: jest.fn()
    }
    jest.spyOn(canvas, 'getContext').mockReturnValue(context as unknown as CanvasRenderingContext2D)
    jest.spyOn(console, 'warn').mockImplementation(() => undefined)
  })

  afterEach(() => {
    global.FontFace = originalFontFace
    global.Image = originalImage
    jest.restoreAllMocks()
  })

  describe('and the font fails to load', () => {
    let error: Error

    beforeEach(() => {
      error = new Error('A network error occurred.')
      load.mockRejectedValueOnce(error)
      importModule()
    })

    it('should handle the failure without anything having been drawn', async () => {
      await new Promise(resolve => setTimeout(resolve))
      expect(console.warn).toHaveBeenCalledWith(expect.any(String), error)
    })

    it('should draw the name and the logo with a fallback font', async () => {
      await drawImage(canvas, 'aName', 100, 100)
      expect(drawnTexts).toEqual([
        { text: 'aName', font: expect.stringMatching(/sans-serif$/) },
        { text: 'DCL.ETH', font: expect.stringMatching(/sans-serif$/) }
      ])
      expect(context.drawImage).toHaveBeenCalled()
    })
  })

  describe('and the font takes a while to load', () => {
    let finishLoading: () => void

    beforeEach(() => {
      load.mockReturnValueOnce(new Promise<void>(resolve => (finishLoading = resolve)))
      importModule()
    })

    it('should draw the name with it only once it has loaded', async () => {
      const drawing = drawImage(canvas, 'aName', 100, 100)
      await new Promise(resolve => setTimeout(resolve))
      expect(drawnTexts).toEqual([])

      finishLoading()
      await drawing

      expect(drawnTexts[0]).toEqual({ text: 'aName', font: expect.stringContaining('Inter') })
      expect(console.warn).not.toHaveBeenCalled()
    })
  })
})

import { campaignThemeEvent, isInThemeEvent, themeEventImages, ThemeEvent } from './campaignEvent'

describe('when looking up the event a theme ships', () => {
  describe('and the theme ships one', () => {
    let event: ThemeEvent | null

    beforeEach(() => {
      event = campaignThemeEvent('holidays')
    })

    it('should name every item as a lowercased contract and an item id', () => {
      expect(event?.items.every(id => /^0x[0-9a-f]{40}-\d+$/.test(id))).toBe(true)
    })

    it('should name each item once, since a duplicate would cost a slot in the catalogue request', () => {
      expect(new Set(event?.items).size).toBe(event?.items.length)
    })

    it('should also take in the collections creators tag jollydays', () => {
      expect(event?.tags).toEqual(['jollydays'])
    })
  })

  describe('and the theme ships none', () => {
    it('should return null, leaving the event to the CMS campaign', () => {
      expect(campaignThemeEvent('halloween')).toBeNull()
    })
  })

  describe('and no theme is running', () => {
    it('should return null', () => {
      expect(campaignThemeEvent(null)).toBeNull()
    })
  })
})

describe('when picking the artwork for a language', () => {
  let event: ThemeEvent

  beforeEach(() => {
    event = campaignThemeEvent('holidays') as ThemeEvent
  })

  describe('and the artwork was drawn in that language', () => {
    it.each(['es', 'zh'] as const)('should return the %s artwork', locale => {
      expect(themeEventImages(event, locale)).toBe(event.banner.images[locale])
    })
  })

  describe('and no artwork was drawn in that language', () => {
    it('should fall back to the English artwork', () => {
      expect(themeEventImages(event, 'fr')).toBe(event.banner.images.en)
    })
  })
})

describe('when checking whether an item belongs to an event', () => {
  let event: ThemeEvent

  beforeEach(() => {
    event = { ...(campaignThemeEvent('holidays') as ThemeEvent), items: ['0xabc0000000000000000000000000000000000001-2'] }
  })

  describe('and the event names it', () => {
    it('should match it whatever the casing of the contract', () => {
      expect(isInThemeEvent(event, '0xABC0000000000000000000000000000000000001', '2')).toBe(true)
    })
  })

  describe('and the event names another item of the same collection', () => {
    it('should not match it', () => {
      expect(isInThemeEvent(event, '0xabc0000000000000000000000000000000000001', '3')).toBe(false)
    })
  })

  describe('and its collection was tagged into the event', () => {
    it('should match any item of it, whatever the casing of the contract', () => {
      expect(isInThemeEvent(event, '0xdef0000000000000000000000000000000000002', '5', ['0xDEF0000000000000000000000000000000000002'])).toBe(
        true
      )
    })
  })
})

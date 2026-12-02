import holidaysEn from '../../images/campaign/holidays/banner-en.webp'
import holidaysEs from '../../images/campaign/holidays/banner-es.webp'
import holidaysMobileEn from '../../images/campaign/holidays/banner-mobile-en.webp'
import holidaysMobileEs from '../../images/campaign/holidays/banner-mobile-es.webp'
import holidaysMobileZh from '../../images/campaign/holidays/banner-mobile-zh.webp'
import holidaysZh from '../../images/campaign/holidays/banner-zh.webp'
import type { CampaignTheme } from './campaignTheme'

type ArtLocale = 'en' | 'es' | 'zh'

export type ThemeEvent = {
  /** Translation key for the event's name: its tab, and its badge on an item's page. */
  labelKey: string
  /** Builder tags creators put on their own collections to join the event, on top of `items`. */
  tags: string[]
  /**
   * Every item the event names itself, as `<contract>-<itemId>` with a lowercased contract. Whole collections are
   * listed item by item because the catalogue intersects `id` with `contractAddress` rather than unioning
   * them, so an event cannot ask for both at once.
   */
  items: string[]
  /** The banner every campaign slot shows while the event runs, in place of the CMS one. */
  banner: {
    /** The headline drawn into the artwork, for assistive technology. */
    headlineKey: string
    ctaKey: string
    /** Locales without their own artwork get the English one. */
    images: Record<ArtLocale, { desktop: string; mobile: string }>
  }
}

const THEME_EVENTS: Partial<Record<CampaignTheme, ThemeEvent>> = {
  holidays: {
    labelKey: 'campaign.holidays.tab',
    tags: ['jollydays'],
    items: [
      // Santa's Helper Collection
      '0xff520a78567d6c8c604fbf55a00e2660f08abc65-0',
      '0xff520a78567d6c8c604fbf55a00e2660f08abc65-1',
      '0xff520a78567d6c8c604fbf55a00e2660f08abc65-2',
      '0xff520a78567d6c8c604fbf55a00e2660f08abc65-3',
      '0xff520a78567d6c8c604fbf55a00e2660f08abc65-4',
      '0xff520a78567d6c8c604fbf55a00e2660f08abc65-5',
      '0xff520a78567d6c8c604fbf55a00e2660f08abc65-6',
      // Sweet and Striped, Candy Cane Hat included
      '0x0ed5826bfbcfb17924ca40fcf80b93b6219220d8-0',
      '0x0ed5826bfbcfb17924ca40fcf80b93b6219220d8-1',
      '0x0ed5826bfbcfb17924ca40fcf80b93b6219220d8-2',
      '0x0ed5826bfbcfb17924ca40fcf80b93b6219220d8-3',
      '0x0ed5826bfbcfb17924ca40fcf80b93b6219220d8-4',
      '0x0ed5826bfbcfb17924ca40fcf80b93b6219220d8-5',
      // Winter Edition
      '0x92f5bb286d34a4fd2a94611811985e7cd0af9887-0',
      '0x92f5bb286d34a4fd2a94611811985e7cd0af9887-1',
      // Quilted Winter Sets
      '0x3d2f96faf466d203b778b079abd4435b8d3fc803-0',
      '0x3d2f96faf466d203b778b079abd4435b8d3fc803-1',
      '0x3d2f96faf466d203b778b079abd4435b8d3fc803-2',
      '0x3d2f96faf466d203b778b079abd4435b8d3fc803-3',
      '0x916a896318f2ac178862c7ebfd072b39a6b438cd-0', // Santa's Hat 2025
      '0xb40941e690d7ad18abf6db0a5276375f035239e9-1', // Frosty The SnowMask
      '0x8d15b04d0338e260a375bd0f9320c982c2f0bd00-0', // It's Lit Xmas Sweater
      '0x4f7e5e7f3e4f6a2b0ceb1ebb005de21d57f200f0-0', // Cringe Sweater
      '0xe9feeb733476d4f31c49873f3cbadc949e2e3d57-0', // Merry Kiss My Ass
      '0xb6b7117589fab0dd6416b116d3e40dc6ea4cfe7b-0', // Santa's Slay Beard & Mustache
      '0x10a078868e6d8c21e1eb40d99ed0fae88dddaacb-0', // Xmas Deer
      '0x10a078868e6d8c21e1eb40d99ed0fae88dddaacb-2', // Xmas White Deer
      '0xe1e22e48719342ab746841b21dac98d4a8c13496-2' // Santa Wings
    ],
    banner: {
      headlineKey: 'campaign.holidays.headline',
      ctaKey: 'campaign.holidays.cta',
      images: {
        en: { desktop: holidaysEn, mobile: holidaysMobileEn },
        es: { desktop: holidaysEs, mobile: holidaysMobileEs },
        zh: { desktop: holidaysZh, mobile: holidaysMobileZh }
      }
    }
  }
}

/**
 * The event the running theme ships in the bundle, or `null` when the CMS campaign decides. While it runs it
 * replaces the CMS campaign on every event surface, so a seasonal event goes out with the flag alone.
 */
export function campaignThemeEvent(theme: CampaignTheme | null): ThemeEvent | null {
  return (theme && THEME_EVENTS[theme]) || null
}

const isArtLocale = (locale: string): locale is ArtLocale => locale === 'en' || locale === 'es' || locale === 'zh'

/** The event's banner artwork in the reader's language. */
export function themeEventImages(event: ThemeEvent, locale: string): { desktop: string; mobile: string } {
  return event.banner.images[isArtLocale(locale) ? locale : 'en']
}

/** Whether an item belongs to the event, by name or through a collection tagged into it. */
export function isInThemeEvent(event: ThemeEvent, contract: string, itemId: string, taggedContracts: string[] = []): boolean {
  const address = contract.toLowerCase()
  return event.items.includes(`${address}-${itemId}`) || taggedContracts.some(tagged => tagged.toLowerCase() === address)
}

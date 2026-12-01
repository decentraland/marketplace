import { fireEvent, screen } from '@testing-library/react'
import { getAnalytics } from 'decentraland-dapps/dist/modules/analytics/utils'
import { campaignThemeEvent, ThemeEvent } from '../../../modules/features/campaignEvent'
import { renderWithProviders } from '../../../utils/test'
import CampaignArtBanner from './CampaignArtBanner'

jest.mock('decentraland-dapps/dist/modules/analytics/utils', () => ({
  ...jest.requireActual<Record<string, unknown>>('decentraland-dapps/dist/modules/analytics/utils'),
  getAnalytics: jest.fn()
}))

const SLOT = 'marketplaceHomepageBanner'

let event: ThemeEvent
let track: jest.Mock

const renderBanner = (initialEntries?: string[]) =>
  renderWithProviders(<CampaignArtBanner slot={SLOT} theme="holidays" event={event} />, { initialEntries })

beforeEach(() => {
  event = campaignThemeEvent('holidays') as ThemeEvent
  track = jest.fn()
  ;(getAnalytics as jest.Mock).mockReturnValue({ track })
})

afterEach(() => {
  jest.resetAllMocks()
})

describe('when the banner is shown outside the event page', () => {
  beforeEach(() => {
    renderBanner(['/'])
  })

  it('should draw the artwork in the reader language', () => {
    expect(screen.getByTestId('campaign-art-banner').querySelector('img')).toHaveAttribute('src', event.banner.images.en.desktop)
  })

  it('should name the event for assistive technology, since its headline is lettering inside the artwork', () => {
    expect(screen.getByRole('heading', { name: 'JollyDays: get your backpack ready' })).toBeInTheDocument()
  })

  it('should offer a button that opens the event page', () => {
    expect(screen.getByRole('link', { name: 'Explore collection' }).getAttribute('href')).toMatch(/^\/campaign\?/)
  })

  it('should send a click anywhere on the artwork where the button goes', () => {
    expect(screen.getByTestId('campaign-art-banner-link')).toHaveAttribute(
      'href',
      screen.getByTestId('campaign-art-banner-cta').getAttribute('href')
    )
  })

  it('should keep the banner-wide link out of the tab order and away from screen readers', () => {
    const link = screen.getByTestId('campaign-art-banner-link')
    expect([link.getAttribute('aria-hidden'), link.getAttribute('tabindex')]).toEqual(['true', '-1'])
  })

  describe('and the reader presses the button', () => {
    beforeEach(() => {
      fireEvent.click(screen.getByTestId('campaign-art-banner-cta'))
    })

    it('should report the click as one on the button', () => {
      expect(track).toHaveBeenCalledWith('CLICK_BANNER', { id: 'theme-holidays', location: SLOT, target: 'cta' })
    })
  })

  describe('and the reader clicks the artwork', () => {
    beforeEach(() => {
      fireEvent.click(screen.getByTestId('campaign-art-banner-link'))
    })

    it('should report the click as one on the art', () => {
      expect(track).toHaveBeenCalledWith('CLICK_BANNER', { id: 'theme-holidays', location: SLOT, target: 'art' })
    })
  })
})

describe('when the banner is shown on the event page', () => {
  beforeEach(() => {
    renderBanner(['/campaign?section=wearables'])
  })

  it('should leave out the button and the banner-wide link, which would lead to the page already open', () => {
    expect([screen.queryByTestId('campaign-art-banner-cta'), screen.queryByTestId('campaign-art-banner-link')]).toEqual([null, null])
  })
})

describe('when the banner is shown inside the iOS app', () => {
  beforeEach(() => {
    renderBanner(['/?view=mobile-iap'])
  })

  it('should leave out the button and the banner-wide link, as the app hides the event tab too', () => {
    expect([screen.queryByTestId('campaign-art-banner-cta'), screen.queryByTestId('campaign-art-banner-link')]).toEqual([null, null])
  })
})

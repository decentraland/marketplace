import { screen } from '@testing-library/react'
import { RootState } from '../../modules/reducer'
import { locations } from '../../modules/routing/locations'
import { renderWithProviders } from '../../utils/test'
import Navigation from './Navigation'
import NavigationContainer from './Navigation.container'
import { NavigationTab, Props } from './Navigation.types'

// A desktop viewport. decentraland-ui's Tabs picks its layout with media queries jsdom cannot answer, so it is
// reduced to plain containers: this spec is about what the bar holds, not how Tabs lays it out.
jest.mock('decentraland-ui', () => {
  const Pass = ({ children }: { children?: React.ReactNode }) => <div>{children}</div>
  const Tabs = Object.assign(Pass, { Left: Pass, Right: Pass, Tab: Pass })
  return {
    ...jest.requireActual<Record<string, unknown>>('decentraland-ui'),
    Tabs,
    Mobile: () => null,
    useMobileMediaQuery: () => false
  }
})

jest.mock('../../modules/iap/useIAP', () => ({
  useIsIAP: () => false
}))

const renderNavigation = (props: Partial<Props> = {}) =>
  renderWithProviders(
    <Navigation
      isCampaignBrowserEnabled={false}
      isConnected={true}
      onOpenBuyManaWithFiatModal={jest.fn()}
      onClearFilters={jest.fn()}
      {...props}
    />
  )

describe('Navigation', () => {
  describe('when the user is signed in', () => {
    it('should show the activity icon linking to the activity page', () => {
      renderNavigation()
      expect(screen.getByTestId('navigation-activity')).toHaveAttribute('href', locations.activity())
      expect(screen.getByRole('link', { name: 'Activity' })).toBe(screen.getByTestId('navigation-activity'))
    })

    describe('and the activity page is open', () => {
      it('should mark the icon as the current page', () => {
        renderNavigation({ activeTab: NavigationTab.ACTIVITY })
        expect(screen.getByTestId('navigation-activity')).toHaveAttribute('aria-current', 'page')
      })
    })
  })

  describe('when the user is not signed in', () => {
    it('should not show the activity icon', () => {
      renderNavigation({ isConnected: false })
      expect(screen.queryByTestId('navigation-activity')).not.toBeInTheDocument()
    })
  })

  describe('when the holiday skin is on', () => {
    it('should hang the string of lights from the bar', () => {
      renderNavigation({ campaignTheme: 'holidays' })
      expect(screen.getByTestId('holiday-lights')).toBeInTheDocument()
    })
  })

  describe('when another skin is on', () => {
    it('should not hang the lights', () => {
      renderNavigation({ campaignTheme: 'halloween' })
      expect(screen.queryByTestId('holiday-lights')).not.toBeInTheDocument()
    })
  })
})

describe('Navigation container', () => {
  describe('when the running theme ships its own event', () => {
    let preloadedState: Partial<RootState>

    beforeEach(() => {
      preloadedState = {
        features: {
          data: {
            marketplace: {
              name: 'marketplace',
              flags: { 'marketplace-campaign-browser': true },
              variants: {
                'marketplace-campaign-browser': { name: 'holidays', enabled: true, payload: { type: 'string', value: 'holidays' } }
              }
            }
          },
          hasLoadedInitialFlags: true,
          loading: [],
          error: null
        }
      } as unknown as Partial<RootState>
    })

    it('should name the event tab after it, with no campaign in the CMS', () => {
      renderWithProviders(<NavigationContainer />, { preloadedState })
      expect(screen.getByRole('link', { name: 'JollyDays' }).getAttribute('href')).toMatch(/^\/campaign\?/)
    })
  })
})

import { render, screen } from '@testing-library/react'
import { AssetType } from '../../../modules/asset/types'
import { campaignThemeEvent, ThemeEvent } from '../../../modules/features/campaignEvent'
import { Section } from '../../../modules/vendor/decentraland'
import { VendorName } from '../../../modules/vendor/types'
import CampaignBrowserPage from './CampaignBrowserPage'
import { Props } from './CampaignBrowserPage.types'

// The page decides WHAT the grid selects; the grid, the banner and the layout are exercised on their own.
jest.mock('../../AssetBrowse', () => ({
  AssetBrowse: (props: { ids?: string[]; contracts?: string[] }) => (
    <div data-testid="asset-browse" data-ids={props.ids?.join(',')} data-contracts={props.contracts?.join(',')} />
  )
}))
jest.mock('../../CampaignBanner', () => () => null)
jest.mock('../../PageLayout', () => ({ PageLayout: ({ children }: { children: React.ReactNode }) => <>{children}</> }))

let props: Props

const baseProps = (): Props => ({
  vendor: VendorName.DECENTRALAND,
  assetType: AssetType.ITEM,
  section: Section.WEARABLES,
  onFetchEventContracts: jest.fn(),
  contracts: {},
  isCampaignBrowserEnabled: true,
  campaignTag: 'halloween',
  campaignItemIds: ['0xdef0000000000000000000000000000000000002-0'],
  additionalCampaignTags: [],
  isFetchingEvent: false,
  themeEvent: null,
  themeEventItems: [],
  isThemeEventSettled: true,
  isFetchingTaggedItems: false,
  onFetchTaggedItems: jest.fn()
})

afterEach(() => {
  jest.resetAllMocks()
})

describe('when the running theme ships its own event', () => {
  let event: ThemeEvent
  let eventItems: string[]

  beforeEach(() => {
    event = campaignThemeEvent('holidays') as ThemeEvent
    eventItems = [...event.items, '0x331d9824e1fca875aba4ae0fd65ae41e1ad2ab2a-0']
    props = { ...baseProps(), themeEvent: event, themeEventItems: eventItems }
  })

  describe('and its tagged collections have been looked up', () => {
    it("should browse the event's items, tagged ones included, rather than the CMS campaign's", () => {
      render(<CampaignBrowserPage {...props} />)
      expect(screen.getByTestId('asset-browse')).toHaveAttribute('data-ids', eventItems.join(','))
    })

    it('should not resolve any tag again', () => {
      render(<CampaignBrowserPage {...props} />)
      expect(props.onFetchEventContracts).not.toHaveBeenCalled()
      expect(props.onFetchTaggedItems).not.toHaveBeenCalled()
    })
  })

  describe('and its tagged collections have not been looked up yet', () => {
    beforeEach(() => {
      props = { ...props, isThemeEventSettled: false }
    })

    it("should look up the event's own tags, not the CMS one", () => {
      render(<CampaignBrowserPage {...props} />)
      expect(props.onFetchTaggedItems).toHaveBeenCalledWith(['jollydays'])
      expect(props.onFetchEventContracts).not.toHaveBeenCalled()
    })

    it('should hold the grid until they are, so it does not open on a partial list', () => {
      render(<CampaignBrowserPage {...props} />)
      expect(screen.queryByTestId('asset-browse')).not.toBeInTheDocument()
    })

    describe('and a lookup is already running', () => {
      beforeEach(() => {
        props = { ...props, isFetchingTaggedItems: true }
      })

      it('should not start another one', () => {
        render(<CampaignBrowserPage {...props} />)
        expect(props.onFetchTaggedItems).not.toHaveBeenCalled()
      })
    })
  })
})

describe('when the CMS campaign names its items', () => {
  beforeEach(() => {
    props = { ...baseProps(), contracts: { halloween: [] } }
  })

  it('should browse those items', () => {
    render(<CampaignBrowserPage {...props} />)
    expect(screen.getByTestId('asset-browse')).toHaveAttribute('data-ids', props.campaignItemIds.join(','))
  })
})

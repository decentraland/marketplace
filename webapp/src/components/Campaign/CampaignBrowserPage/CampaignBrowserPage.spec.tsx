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
  themeEvent: null
})

afterEach(() => {
  jest.resetAllMocks()
})

describe('when the running theme ships its own event', () => {
  let event: ThemeEvent

  beforeEach(() => {
    event = campaignThemeEvent('holidays') as ThemeEvent
    props = { ...baseProps(), themeEvent: event }
  })

  it("should browse the event's own items rather than the CMS campaign's", () => {
    render(<CampaignBrowserPage {...props} />)
    expect(screen.getByTestId('asset-browse')).toHaveAttribute('data-ids', event.items.join(','))
  })

  it('should not resolve the CMS tag into collections', () => {
    render(<CampaignBrowserPage {...props} />)
    expect(props.onFetchEventContracts).not.toHaveBeenCalled()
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

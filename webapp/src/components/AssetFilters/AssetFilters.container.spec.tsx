import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Section } from '../../modules/vendor/decentraland'
import { marketplaceAPI } from '../../modules/vendor/decentraland/marketplace/api'
import { nftMarketplaceAPI, PriceFilterExtraOption } from '../../modules/vendor/decentraland/nft/api'
import { rentalsAPI } from '../../modules/vendor/decentraland/rentals/api'
import { renderWithProviders, waitForComponentToFinishLoading } from '../../utils/test'
import AssetFiltersContainer from './AssetFilters.container'

jest.mock('../../modules/vendor/decentraland/rentals/api')
jest.mock('../../modules/vendor/decentraland/marketplace/api')

let fetchPricesMock: jest.SpyInstance

beforeEach(() => {
  fetchPricesMock = jest.spyOn(nftMarketplaceAPI, 'fetchPrices').mockResolvedValue({})
  jest.spyOn(nftMarketplaceAPI, 'fetchEstateSizes').mockResolvedValue({})
  ;(marketplaceAPI.fetchEstateSizes as jest.Mock).mockResolvedValue({})
  ;(rentalsAPI.getRentalListingsPrices as jest.Mock).mockResolvedValue({})
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('when the filters modal picks a land section while the url is on a section without a price category', () => {
  // The mobile filters modal keeps its pending choice in `values` until it is applied, so the url still
  // says `section=all`. The land branch it renders must price LAND, not the url's section.
  it('should render the price filter and fetch the prices of the section picked in the modal', async () => {
    const screen = renderAssetFiltersContainer(
      { section: Section.LAND },
      '/accounts/0x0000000000000000000000000000000000000001?assetType=nft&section=all&vendor=decentraland'
    )
    await waitForComponentToFinishLoading(screen)

    expect(screen.getByText(t('filters.price'))).toBeInTheDocument()
    expect(fetchPricesMock).toHaveBeenCalledWith(expect.objectContaining({ category: PriceFilterExtraOption.LAND }))
  })
})

describe('when there are no pending values', () => {
  it('should fetch the prices of the section in the url', async () => {
    const screen = renderAssetFiltersContainer(undefined, '/browse?section=land')
    await waitForComponentToFinishLoading(screen)

    expect(fetchPricesMock).toHaveBeenCalledWith(expect.objectContaining({ category: PriceFilterExtraOption.LAND }))
  })
})

function renderAssetFiltersContainer(values: { section: Section } | undefined, url: string) {
  return renderWithProviders(<AssetFiltersContainer values={values} onFilterChange={jest.fn()} />, { initialEntries: [url] })
}

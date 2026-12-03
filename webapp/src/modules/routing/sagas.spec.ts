import { BigNumber, ethers } from 'ethers'
import { call, getContext, select } from 'redux-saga/effects'
import { expectSaga } from 'redux-saga-test-plan'
import {
  ChainId,
  EmotePlayMode,
  GenderFilterOption,
  Item,
  ItemSortBy,
  ListingStatus,
  NFTCategory,
  Network,
  Order,
  Rarity
} from '@dcl/schemas'
import { getSigner } from 'decentraland-dapps/dist/lib/eth'
import { getMainTag } from 'decentraland-dapps/dist/modules/campaign/selectors'
import { Route } from 'decentraland-transactions/crossChain'
import { DCLRegistrar__factory } from '../../contracts/factories/DCLRegistrar__factory'
import { AssetStatusFilter } from '../../utils/filters'
import { AssetType } from '../asset/types'
import { claimNameSuccess, claimNameTransactionSubmitted } from '../ens/actions'
import { REGISTRAR_ADDRESS } from '../ens/sagas'
import { ENS } from '../ens/types'
import { getData as getEventData, getThemeEventItems } from '../event/selectors'
import { fetchFavoritedItemsRequest } from '../favorites/actions'
import { campaignThemeEvent, ThemeEvent } from '../features/campaignEvent'
import { getCampaignThemeEvent, getIsBidsOffChainEnabled, getIsOffchainPublicNFTOrdersEnabled } from '../features/selectors'
import { buyItemCrossChainSuccess, buyItemSuccess, fetchItemsRequest, fetchTrendingItemsRequest } from '../item/actions'
import { ItemBrowseOptions } from '../item/types'
import { NFT } from '../nft/types'
import { cancelOrderSuccess, createOrderSuccess, executeOrderSuccess } from '../order/actions'
import { getPage, getView } from '../ui/browse/selectors'
import { View } from '../ui/types'
import { VendorName } from '../vendor'
import { PAGE_SIZE } from '../vendor/api'
import { Section } from '../vendor/decentraland'
import { browse, clearFilters, fetchAssetsFromRoute as fetchAssetsFromRouteAction } from './actions'
import { locations } from './locations'
import { fetchAssetsFromRoute, getNewBrowseOptions, routingSaga } from './sagas'
import { getCurrentLocationAddress } from './selectors'
import { BrowseOptions, SortBy } from './types'
import { getCurrentBrowseOptions } from './url-parser'
import { buildBrowseURL } from './utils'

let pushMock: jest.Mock

beforeEach(() => {
  jest.spyOn(Date, 'now').mockReturnValue(100)
  pushMock = jest.fn()
})

afterEach(() => {
  jest.clearAllMocks()
})

describe('when handling the clear filters request action', () => {
  let browseOptions: BrowseOptions
  let browseOptionsWithoutFilters: BrowseOptions
  let pathname: string
  let search: string
  let currentLocationAddress: string

  beforeEach(() => {
    browseOptions = {
      assetType: AssetType.ITEM,
      address: '0x...',
      vendor: VendorName.DECENTRALAND,
      section: Section.LAND,
      page: 1,
      view: View.MARKET,
      sortBy: SortBy.NAME,
      search: 'aText',
      onlyOnSale: true,
      isMap: false,
      isFullscreen: false,
      rarities: [Rarity.EPIC],
      wearableGenders: [GenderFilterOption.FEMALE],
      contracts: ['aContract'],
      network: Network.ETHEREUM,
      emotePlayMode: [EmotePlayMode.SIMPLE],
      minPrice: '1',
      maxPrice: '100',
      minEstateSize: '1',
      maxEstateSize: '2'
    }
    browseOptionsWithoutFilters = { ...browseOptions }
    delete browseOptionsWithoutFilters.rarities
    delete browseOptionsWithoutFilters.wearableGenders
    delete browseOptionsWithoutFilters.network
    delete browseOptionsWithoutFilters.contracts
    delete browseOptionsWithoutFilters.emotePlayMode
    delete browseOptionsWithoutFilters.minPrice
    delete browseOptionsWithoutFilters.maxPrice
    delete browseOptionsWithoutFilters.minEstateSize
    delete browseOptionsWithoutFilters.maxEstateSize
    delete browseOptionsWithoutFilters.search
    delete browseOptionsWithoutFilters.onlyOnSale
    browseOptionsWithoutFilters.page = 1
    pathname = 'aPath'
    search = 'aSearch'
    currentLocationAddress = '0x0000000000000000000000000000000000000000'
  })
  describe('and the filters are set', () => {
    it('should build a browseURL without the filter values that got resetted', () => {
      return expectSaga(routingSaga)
        .provide([
          [call(getCurrentBrowseOptions, search, pathname, View.MARKET), browseOptions],
          [getContext('history'), { location: { pathname, search }, push: pushMock }],
          [select(getView), View.MARKET],
          [select(getPage), 1],
          [select(getCurrentLocationAddress, pathname), currentLocationAddress],
          [select(getEventData), {}],
          [call(fetchAssetsFromRoute, browseOptionsWithoutFilters), Promise.resolve()]
        ])
        .dispatch(clearFilters())
        .run({ silenceTimeout: true })
        .then(() => {
          expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, browseOptionsWithoutFilters))
        })
    })
  })

  describe('and the onlyOnSale filter is set to "true"', () => {
    it("should fetch assets and change the URL by clearing the filter's browse options and restarting the page counter", () => {
      return expectSaga(routingSaga)
        .provide([
          [call(getCurrentBrowseOptions, search, pathname, View.MARKET), browseOptions],
          [getContext('history'), { location: { pathname, search }, push: pushMock }],
          [select(getView), View.MARKET],
          [select(getPage), 1],
          [select(getCurrentLocationAddress, pathname), currentLocationAddress],
          [select(getEventData), {}],
          [call(fetchAssetsFromRoute, browseOptionsWithoutFilters), Promise.resolve()]
        ])
        .dispatch(clearFilters())
        .run({ silenceTimeout: true })
        .then(() => {
          expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, browseOptionsWithoutFilters))
        })
    })

    describe('and it is not the LAND section', () => {
      describe('and the asset type is Item', () => {
        it("should fetch assets and change the URL by clearing the filter's browse options and restarting the page counter and delete the onlyOnSale filter", () => {
          return expectSaga(routingSaga)
            .provide([
              [
                call(getCurrentBrowseOptions, search, pathname, View.MARKET),
                {
                  ...browseOptions,
                  onlyOnSale: false,
                  section: Section.COLLECTIONS,
                  assetType: AssetType.NFT
                }
              ],
              [select(getPage), 1],
              [select(getView), View.MARKET],
              [select(getCurrentLocationAddress, pathname), currentLocationAddress],
              [getContext('history'), { location: { pathname, search }, push: pushMock }],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, browseOptionsWithoutFilters), Promise.resolve()]
            ])
            .dispatch(clearFilters())
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(
                buildBrowseURL(pathname, {
                  ...browseOptionsWithoutFilters,
                  section: Section.COLLECTIONS,
                  assetType: AssetType.NFT,
                  status: AssetStatusFilter.ON_SALE
                })
              )
            })
        })
      })
      describe('and the asset type is NFT', () => {
        describe('and it is the My Assets view (current account)', () => {
          it("should fetch assets and change the URL by clearing the filter's browse options and keeping the On Sale filter off so all assets are shown", () => {
            return expectSaga(routingSaga)
              .provide([
                [
                  call(getCurrentBrowseOptions, search, pathname, View.MARKET),
                  {
                    ...browseOptions,
                    onlyOnSale: true,
                    section: Section.WEARABLES,
                    assetType: AssetType.NFT,
                    view: View.CURRENT_ACCOUNT
                  }
                ],
                [select(getPage), 1],
                [select(getView), View.MARKET],
                [select(getCurrentLocationAddress, pathname), currentLocationAddress],
                [getContext('history'), { location: { pathname, search }, push: pushMock }],
                [select(getEventData), {}],
                [call(fetchAssetsFromRoute, browseOptionsWithoutFilters), Promise.resolve()]
              ])
              .dispatch(clearFilters())
              .run({ silenceTimeout: true })
              .then(() => {
                expect(pushMock).toHaveBeenCalledWith(
                  buildBrowseURL(pathname, {
                    ...browseOptionsWithoutFilters,
                    section: Section.WEARABLES,
                    onlyOnSale: false,
                    assetType: AssetType.NFT
                  })
                )
              })
          })
        })
      })
    })
  })
})

describe('when handling the fetchAssetsFromRoute request action', () => {
  it('should fetch trending items when providing the WEARABLES_TRENDING section', () => {
    const browseOptions: BrowseOptions = {
      address: '0x...',
      vendor: VendorName.DECENTRALAND,
      section: Section.WEARABLES_TRENDING
    } as BrowseOptions

    return expectSaga(routingSaga)
      .provide([
        [call(getNewBrowseOptions, browseOptions), browseOptions],
        [select(getPage), 1],
        [getContext('history'), { location: { pathname: '/market' } }]
      ])
      .put(fetchTrendingItemsRequest())
      .dispatch(fetchAssetsFromRouteAction(browseOptions))
      .run({ silenceTimeout: true })
  })

  it('should fetch emotes items when providing the EMOTES section', () => {
    const address = '0x...'
    const browseOptions: BrowseOptions = {
      address,
      assetType: AssetType.ITEM,
      vendor: VendorName.DECENTRALAND,
      section: Section.EMOTES,
      view: View.ACCOUNT,
      page: 1
    }

    const filters: ItemBrowseOptions = {
      view: browseOptions.view,
      page: browseOptions.page,
      filters: {
        first: 24,
        skip: 0,
        sortBy: ItemSortBy.CHEAPEST,
        creator: [address],
        category: NFTCategory.EMOTE,
        isWearableHead: false,
        isWearableAccessory: false,
        isOnSale: undefined,
        wearableCategory: undefined,
        emoteCategory: undefined,
        isWearableSmart: undefined,
        search: undefined,
        rarities: undefined,
        contractAddresses: undefined,
        wearableGenders: undefined,
        emotePlayMode: undefined,
        minPrice: undefined,
        maxPrice: undefined,
        network: undefined,
        emoteHasGeometry: undefined,
        emoteHasSound: undefined,
        emoteOutcomeType: undefined
      }
    }

    return expectSaga(routingSaga)
      .provide([
        [call(getNewBrowseOptions, browseOptions), browseOptions],
        [select(getPage), 1],
        [getContext('history'), { location: { pathname: '/account' } }]
      ])
      .put(fetchItemsRequest(filters))
      .dispatch(fetchAssetsFromRouteAction(browseOptions))
      .run({ silenceTimeout: true })
  })

  it('should fetch favorited items when providing the LISTS section', () => {
    const browseOptions: BrowseOptions = {
      page: 1,
      address: '0x...',
      vendor: VendorName.DECENTRALAND,
      section: Section.LISTS,
      view: View.LISTS
    } as BrowseOptions

    const filters: ItemBrowseOptions = {
      view: browseOptions.view,
      page: browseOptions.page,
      section: browseOptions.section as Section,
      filters: {
        first: 24,
        skip: 0
      }
    }

    return expectSaga(routingSaga)
      .provide([
        [call(getNewBrowseOptions, browseOptions), browseOptions],
        [select(getPage), 1],
        [getContext('history'), { location: { pathname: '/lists' } }]
      ])
      .put(fetchFavoritedItemsRequest(filters))
      .dispatch(fetchAssetsFromRouteAction(browseOptions))
      .run({ silenceTimeout: true })
  })

  describe('and the section is WEARABLES', () => {
    describe('and there is a page in previous state', () => {
      const pageInState = 1
      const address = '0x...'
      const browseOptions: BrowseOptions = {
        address,
        vendor: VendorName.DECENTRALAND,
        section: Section.WEARABLES,
        onlyOnSale: true,
        page: pageInState + 1,
        assetType: AssetType.ITEM
      } as BrowseOptions
      const filters: ItemBrowseOptions = {
        view: browseOptions.view,
        page: browseOptions.page,
        filters: {
          first: (browseOptions.page! - 1) * PAGE_SIZE,
          skip: pageInState * PAGE_SIZE, // should skip one page
          creator: [address],
          sortBy: ItemSortBy.RECENTLY_REVIEWED,
          category: NFTCategory.WEARABLE,
          isWearableHead: false,
          isWearableAccessory: false,
          isOnSale: true,
          wearableCategory: undefined,
          emoteCategory: undefined,
          isWearableSmart: undefined,
          search: undefined,
          rarities: undefined,
          contractAddresses: undefined,
          wearableGenders: undefined,
          emotePlayMode: undefined,
          minPrice: undefined,
          maxPrice: undefined,
          network: undefined,
          emoteHasGeometry: undefined,
          emoteHasSound: undefined,
          emoteOutcomeType: undefined
        }
      }
      it('should fetch assets with the correct skip size', () => {
        return expectSaga(routingSaga)
          .provide([
            [call(getNewBrowseOptions, browseOptions), browseOptions],
            [select(getPage), pageInState],
            [getContext('history'), { location: { pathname: '/market' } }]
          ])
          .put(fetchItemsRequest(filters))
          .dispatch(fetchAssetsFromRouteAction(browseOptions))
          .run({ silenceTimeout: true })
      })
    })
    describe('and there is no page in previous state', () => {
      describe('and the page asked is greater than the first one', () => {
        const page = 3
        const address = '0x...'
        const browseOptions: BrowseOptions = {
          address,
          vendor: VendorName.DECENTRALAND,
          section: Section.WEARABLES,
          page,
          onlyOnSale: true,
          assetType: AssetType.ITEM
        } as BrowseOptions
        const filters: ItemBrowseOptions = {
          view: browseOptions.view,
          page: browseOptions.page,
          filters: {
            first: page * PAGE_SIZE,
            skip: 0,
            creator: [address],
            sortBy: ItemSortBy.RECENTLY_REVIEWED,
            category: NFTCategory.WEARABLE,
            isWearableHead: false,
            isWearableAccessory: false,
            isOnSale: true,
            wearableCategory: undefined,
            emoteCategory: undefined,
            isWearableSmart: undefined,
            search: undefined,
            rarities: undefined,
            contractAddresses: undefined,
            wearableGenders: undefined,
            emotePlayMode: undefined,
            minPrice: undefined,
            maxPrice: undefined,
            network: undefined,
            emoteHasGeometry: undefined,
            emoteHasSound: undefined,
            emoteOutcomeType: undefined
          }
        }
        it('should fetch assets with the correct skip size', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, browseOptions), browseOptions],
              [select(getPage), undefined],
              [getContext('history'), { location: { pathname: '/market' } }]
            ])
            .put(fetchItemsRequest(filters))
            .dispatch(fetchAssetsFromRouteAction(browseOptions))
            .run({ silenceTimeout: true })
        })
      })
    })
  })
})

describe('when handling the browse action', () => {
  let browseOptions: BrowseOptions
  let newBrowseOptions: BrowseOptions
  let expectedBrowseOptions: BrowseOptions
  let pathname: string

  beforeEach(() => {
    pathname = 'aPathName'
    browseOptions = {
      onlyOnSale: undefined,
      sortBy: undefined,
      page: 1,
      onlyOnRent: undefined,
      isMap: undefined,
      isFullscreen: undefined,
      viewAsGuest: undefined,
      assetType: AssetType.NFT,
      section: Section.LAND,
      view: undefined,
      vendor: VendorName.DECENTRALAND,
      status: AssetStatusFilter.ON_SALE
    }
    newBrowseOptions = {}
  })

  describe('and the onlyOnRent filter is to be set', () => {
    beforeEach(() => {
      newBrowseOptions.onlyOnRent = true
    })

    describe('and the browse action has a new non rental sort to be set', () => {
      beforeEach(() => {
        newBrowseOptions.sortBy = undefined
      })

      describe('and no previous sort is set', () => {
        beforeEach(() => {
          browseOptions.sortBy = undefined
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions,
            sortBy: undefined
          }
        })

        it('should fetch the assets and put the new url using with the sortBy option as undefined', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), undefined],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })

      describe('and a previous sort is set', () => {
        beforeEach(() => {
          browseOptions.sortBy = SortBy.NEWEST
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions,
            sortBy: undefined
          }
        })

        it('should fetch the assets and put the new url using with the sortBy option as undefined', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), undefined],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })
    })

    describe('and the browse action has a new rental sort', () => {
      beforeEach(() => {
        newBrowseOptions.sortBy = SortBy.RENTAL_LISTING_DATE
        expectedBrowseOptions = {
          ...browseOptions,
          ...newBrowseOptions
        }
      })

      it('should fetch the assets and put the new url using with the sortBy option as the new rental sort', () => {
        return expectSaga(routingSaga)
          .provide([
            [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
            [getContext('history'), { location: { pathname }, push: pushMock }],

            [select(getMainTag), undefined],
            [select(getEventData), {}],
            [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
          ])
          .dispatch(browse(newBrowseOptions))
          .run({ silenceTimeout: true })
          .then(() => {
            expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
          })
      })
    })

    describe('and the browse action has a previous non rental sort', () => {
      beforeEach(() => {
        browseOptions.sortBy = SortBy.RECENTLY_SOLD
        expectedBrowseOptions = {
          ...browseOptions,
          ...newBrowseOptions,
          sortBy: undefined
        }
      })

      it('should fetch the assets and put the new url using with the sortBy option as undefined', () => {
        return expectSaga(routingSaga)
          .provide([
            [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
            [getContext('history'), { location: { pathname }, push: pushMock }],

            [select(getMainTag), undefined],
            [select(getEventData), {}],
            [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
          ])
          .dispatch(browse(newBrowseOptions))
          .run({ silenceTimeout: true })
          .then(() => {
            expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
          })
      })
    })
  })

  describe('and the onlyOnRent filter is already set', () => {
    beforeEach(() => {
      browseOptions.onlyOnRent = true
    })

    describe('and the browse action has a new non rental sort to be set', () => {
      beforeEach(() => {
        newBrowseOptions.sortBy = SortBy.CHEAPEST
      })

      describe('and no previous sort is set', () => {
        beforeEach(() => {
          browseOptions.sortBy = undefined
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions,
            sortBy: undefined
          }
        })

        it('should fetch the assets and put the new url using with the sortBy option as undefined', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), undefined],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })

      describe('and a previous sort is set', () => {
        beforeEach(() => {
          browseOptions.sortBy = SortBy.NEWEST
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions,
            sortBy: undefined
          }
        })

        it('should fetch the assets and put the new url using with the sortBy option as undefined', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), undefined],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })
    })

    describe('and the browse action does not have a new sort to be set', () => {
      beforeEach(() => {
        newBrowseOptions.sortBy = undefined
      })

      describe('and the previous sort is not set', () => {
        beforeEach(() => {
          browseOptions.sortBy = undefined
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions,
            sortBy: undefined
          }
        })

        it('should fetch the assets and put the new url using with the sortBy option as undefined', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), undefined],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })

      describe('and the previous sort is set to a non rental sort', () => {
        beforeEach(() => {
          browseOptions.sortBy = SortBy.CHEAPEST
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions
          }
        })

        it('should fetch the assets and put the new url using with the sortBy option as the previous one', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), undefined],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })

      describe('and the previous sort is set to a rental sort', () => {
        beforeEach(() => {
          browseOptions.sortBy = SortBy.RENTAL_LISTING_DATE
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions
          }
        })

        it('should fetch the assets and put the new url using with the sortBy option as the previous one', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), undefined],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })
    })

    describe('and the browse action has a new rental sort to be set', () => {
      beforeEach(() => {
        newBrowseOptions.sortBy = SortBy.RENTAL_LISTING_DATE
        expectedBrowseOptions = {
          ...browseOptions,
          ...newBrowseOptions
        }
      })

      it('should fetch the assets and put the new url using with the sortBy option as the new rental sort', () => {
        return expectSaga(routingSaga)
          .provide([
            [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
            [getContext('history'), { location: { pathname }, push: pushMock }],

            [select(getMainTag), undefined],
            [select(getEventData), {}],
            [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
          ])
          .dispatch(browse(newBrowseOptions))
          .run({ silenceTimeout: true })
          .then(() => {
            expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
          })
      })
    })
  })

  describe('and the onlyOnSell filter is to be set', () => {
    beforeEach(() => {
      newBrowseOptions.onlyOnSale = true
    })

    describe('and the browse action has a new non sell sort to be set', () => {
      beforeEach(() => {
        newBrowseOptions.sortBy = undefined
      })

      describe('and no previous sort is set', () => {
        beforeEach(() => {
          browseOptions.sortBy = undefined
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions,
            sortBy: undefined
          }
        })

        it('should fetch the assets and put the new url using with the sortBy option as undefined', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), undefined],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })

      describe('and a previous sort is set', () => {
        beforeEach(() => {
          browseOptions.sortBy = SortBy.NEWEST
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions,
            sortBy: undefined
          }
        })

        it('should fetch the assets and put the new url using with the sortBy option as undefined', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), undefined],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })
    })

    describe('and the browse action has a new sell sort', () => {
      beforeEach(() => {
        newBrowseOptions.sortBy = SortBy.RECENTLY_SOLD
        expectedBrowseOptions = {
          ...browseOptions,
          ...newBrowseOptions
        }
      })

      it('should fetch the assets and put the new url using with the sortBy option as the new sell sort', () => {
        return expectSaga(routingSaga)
          .provide([
            [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
            [getContext('history'), { location: { pathname }, push: pushMock }],

            [select(getMainTag), undefined],
            [select(getEventData), {}],
            [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
          ])
          .dispatch(browse(newBrowseOptions))
          .run({ silenceTimeout: true })
          .then(() => {
            expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
          })
      })
    })

    describe('and the browse action has a previous non sell sort', () => {
      beforeEach(() => {
        browseOptions.sortBy = SortBy.RENTAL_LISTING_DATE
        expectedBrowseOptions = {
          ...browseOptions,
          ...newBrowseOptions,
          sortBy: undefined
        }
      })

      it('should fetch the assets and put the new url using with the sortBy option as undefined', () => {
        return expectSaga(routingSaga)
          .provide([
            [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
            [getContext('history'), { location: { pathname }, push: pushMock }],

            [select(getMainTag), undefined],
            [select(getEventData), {}],
            [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
          ])
          .dispatch(browse(newBrowseOptions))
          .run({ silenceTimeout: true })
          .then(() => {
            expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
          })
      })
    })
  })

  describe('and the onlyOnSell filter is set', () => {
    beforeEach(() => {
      browseOptions.onlyOnSale = true
    })

    describe('and the browse action has a new non sell sort to be set', () => {
      beforeEach(() => {
        newBrowseOptions.sortBy = SortBy.MAX_RENTAL_PRICE
      })

      describe('and no previous sort is set', () => {
        beforeEach(() => {
          browseOptions.sortBy = undefined
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions,
            sortBy: undefined
          }
        })

        it('should fetch the assets and put the new url using with the sortBy option as undefined', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), undefined],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })

      describe('and a previous sort is set', () => {
        beforeEach(() => {
          browseOptions.sortBy = SortBy.NEWEST
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions,
            sortBy: undefined
          }
        })

        it('should fetch the assets and put the new url using with the sortBy option as undefined', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), undefined],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })
    })

    describe('and the browse action does not have a new sort to be set', () => {
      beforeEach(() => {
        newBrowseOptions.sortBy = undefined
      })

      describe('and the previous sort is not set', () => {
        beforeEach(() => {
          browseOptions.sortBy = undefined
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions,
            sortBy: undefined
          }
        })

        it('should fetch the assets and put the new url using with the sortBy option as undefined', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), undefined],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })

      describe('and the previous sort is set to a non rental sort', () => {
        beforeEach(() => {
          browseOptions.sortBy = SortBy.CHEAPEST
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions
          }
        })

        it('should fetch the assets and put the new url using with the sortBy option as the previous one', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), undefined],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })

      describe('and the previous sort is set to a rental sort', () => {
        beforeEach(() => {
          browseOptions.sortBy = SortBy.RENTAL_LISTING_DATE
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions
          }
        })

        it('should fetch the assets and put the new url using with the sortBy option as the previous one', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), undefined],
              [select(getEventData), {}],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })
    })

    describe('and the browse action has a new sell sort to be set', () => {
      beforeEach(() => {
        newBrowseOptions.sortBy = SortBy.CHEAPEST
        expectedBrowseOptions = {
          ...browseOptions,
          ...newBrowseOptions
        }
      })

      it('should fetch the assets and put the new url using with the sortBy option as the new sell sort', () => {
        return expectSaga(routingSaga)
          .provide([
            [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
            [getContext('history'), { location: { pathname }, push: pushMock }],

            [select(getMainTag), undefined],
            [select(getEventData), {}],
            [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
          ])
          .dispatch(browse(newBrowseOptions))
          .run({ silenceTimeout: true })
          .then(() => {
            expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
          })
      })
    })
  })

  describe("and it's navigating to an event route", () => {
    let contracts: string[]
    let eventContracts: Record<string, string[]>
    let campaignTag: string | undefined
    beforeEach(() => {
      pathname = '/campaign'
      contracts = ['0x1', '0x2']
      campaignTag = 'aCampaignTag'
    })

    describe('and the campaign tag is set', () => {
      beforeEach(() => {
        campaignTag = 'aCampaignTag'
      })

      describe('and there are no contracts for the campaign tag', () => {
        beforeEach(() => {
          contracts = []
          newBrowseOptions = {
            ...newBrowseOptions,
            contracts: []
          }
          eventContracts = { [campaignTag ?? '']: contracts }
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions,
            contracts: [ethers.constants.AddressZero]
          }
        })

        it('should fetch the assets with the zero address as the contract and put the new url without the contracts param', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), campaignTag],
              [select(getEventData), eventContracts],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })

      describe('and there are contracts for the campaign tag', () => {
        beforeEach(() => {
          contracts = ['0x1', '0x2']
          eventContracts = { [campaignTag ?? '']: contracts }
          newBrowseOptions = {
            ...newBrowseOptions,
            contracts: []
          }
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions,
            contracts
          }
        })

        it('should fetch the assets with the contracts param and put the new url without the contracts param', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), campaignTag],
              [select(getEventData), eventContracts],
              [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
            ])
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
            })
        })
      })
    })

    describe('and the running theme ships its own event', () => {
      let event: ThemeEvent
      let eventItems: string[]

      beforeEach(() => {
        event = campaignThemeEvent('holidays') as ThemeEvent
        eventItems = [...event.items, '0x331d9824e1fca875aba4ae0fd65ae41e1ad2ab2a-0']
        eventContracts = { [campaignTag ?? '']: contracts }
        newBrowseOptions = {
          ...newBrowseOptions,
          contracts: []
        }
        expectedBrowseOptions = {
          ...browseOptions,
          ...newBrowseOptions
        }
      })

      it("should fetch the event's items, tagged collections included, leaving the CMS campaign's tag and items aside", () => {
        return expectSaga(routingSaga)
          .provide([
            [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
            [getContext('history'), { location: { pathname }, push: pushMock }],
            [select(getMainTag), campaignTag],
            [select(getEventData), eventContracts],
            [select(getCampaignThemeEvent), event],
            [select(getThemeEventItems), eventItems],
            [call(fetchAssetsFromRoute, { ...expectedBrowseOptions, ids: eventItems, contracts: undefined }), Promise.resolve()]
          ])
          .call(fetchAssetsFromRoute, { ...expectedBrowseOptions, ids: eventItems, contracts: undefined })
          .dispatch(browse(newBrowseOptions))
          .run({ silenceTimeout: true })
      })

      describe('and the URL still carries a collection from an older link', () => {
        beforeEach(() => {
          newBrowseOptions = {
            ...newBrowseOptions,
            contracts: ['0xabc0000000000000000000000000000000000001']
          }
          expectedBrowseOptions = {
            ...browseOptions,
            ...newBrowseOptions
          }
        })

        it('should still fetch the whole event rather than that one collection', () => {
          return expectSaga(routingSaga)
            .provide([
              [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
              [getContext('history'), { location: { pathname }, push: pushMock }],
              [select(getMainTag), campaignTag],
              [select(getEventData), eventContracts],
              [select(getCampaignThemeEvent), event],
              [select(getThemeEventItems), eventItems],
              [call(fetchAssetsFromRoute, { ...expectedBrowseOptions, ids: eventItems, contracts: undefined }), Promise.resolve()]
            ])
            .call(fetchAssetsFromRoute, { ...expectedBrowseOptions, ids: eventItems, contracts: undefined })
            .dispatch(browse(newBrowseOptions))
            .run({ silenceTimeout: true })
        })
      })
    })

    describe('and the campaign tag is not set', () => {
      beforeEach(() => {
        campaignTag = undefined
        contracts = []
        newBrowseOptions = {
          ...newBrowseOptions,
          contracts
        }
        eventContracts = {}
        expectedBrowseOptions = {
          ...browseOptions,
          ...newBrowseOptions,
          contracts: [ethers.constants.AddressZero]
        }
      })

      it('should fetch the assets with the zero address as the contract and put the new url without the contracts param', () => {
        return expectSaga(routingSaga)
          .provide([
            [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
            [getContext('history'), { location: { pathname }, push: pushMock }],
            [select(getMainTag), undefined],
            [select(getEventData), eventContracts],
            [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
          ])
          .dispatch(browse(newBrowseOptions))
          .run({ silenceTimeout: true })
          .then(() => {
            expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
          })
      })
    })
  })

  describe('and its not navigating to an event route', () => {
    let contracts: string[]
    let eventContracts: Record<string, string[]>
    beforeEach(() => {
      pathname = '/notAnEventName'
      contracts = ['0x1', '0x2']
      eventContracts = { anEventName: contracts }
    })

    it('should fetch the assets without the contracts param and put the new url should not have the contracts param', () => {
      return expectSaga(routingSaga)
        .provide([
          [call(getNewBrowseOptions, newBrowseOptions), newBrowseOptions],
          [getContext('history'), { location: { pathname }, push: pushMock }],
          [select(getView), View.MARKET],
          [select(getCurrentLocationAddress, pathname), '0x...'],
          [select(getMainTag), undefined],
          [select(getEventData), eventContracts],
          [call(fetchAssetsFromRoute, newBrowseOptions), Promise.resolve()]
        ])
        .dispatch(browse(newBrowseOptions))
        .run({ silenceTimeout: true })
        .then(() => {
          expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, newBrowseOptions))
        })
    })
  })

  describe('and the section is lists', () => {
    beforeEach(() => {
      newBrowseOptions = {
        assetType: AssetType.ITEM,
        section: Section.LISTS,
        view: View.LISTS,
        vendor: VendorName.DECENTRALAND
      }
      expectedBrowseOptions = {
        ...newBrowseOptions,
        page: 1,
        onlyOnSale: undefined,
        onlyOnRent: undefined,
        sortBy: undefined,
        isMap: undefined,
        isFullscreen: undefined,
        viewAsGuest: undefined
      }
    })

    it('should fetch the assets and put the new url using only page, section, vendor, view, and asset type', () => {
      return expectSaga(routingSaga)
        .provide([
          [call(getNewBrowseOptions, newBrowseOptions), expectedBrowseOptions],
          [getContext('history'), { location: { pathname }, push: pushMock }],
          [select(getView), View.LISTS],
          [select(getCurrentLocationAddress, pathname), '0x...'],
          [select(getMainTag), undefined],
          [select(getEventData), {}],
          [call(fetchAssetsFromRoute, expectedBrowseOptions), Promise.resolve()]
        ])
        .dispatch(browse(newBrowseOptions))
        .run({ silenceTimeout: true })
        .then(() => {
          expect(pushMock).toHaveBeenCalledWith(buildBrowseURL(pathname, expectedBrowseOptions))
        })
    })
  })
})

describe('handleRedirectToSuccessPage saga', () => {
  let searchParams: {
    txHash: string
    tokenId: string
    assetType: AssetType
    contractAddress: string
    isCrossChain?: string
  }

  describe('when handling the execute order success action', () => {
    beforeEach(() => {
      searchParams = {
        txHash: 'txHash',
        tokenId: 'tokenId',
        assetType: AssetType.NFT,
        contractAddress: 'contractAddress'
      }
    })

    it('should redirect to success page with the correct query params', () => {
      return expectSaga(routingSaga)
        .provide([[getContext('history'), { push: pushMock }]])
        .dispatch(
          executeOrderSuccess(searchParams.txHash, {
            tokenId: searchParams.tokenId,
            contractAddress: searchParams.contractAddress
          } as NFT)
        )
        .run({ silenceTimeout: true })
        .then(() => {
          expect(pushMock).toHaveBeenCalledWith(locations.success(searchParams))
        })
    })
  })

  describe('when handling the buy item success action', () => {
    beforeEach(() => {
      searchParams = {
        txHash: 'txHash',
        tokenId: 'tokenId',
        assetType: AssetType.ITEM,
        contractAddress: 'contractAddress'
      }
    })

    it('should redirect to success page with the correct query params', () => {
      return expectSaga(routingSaga)
        .provide([[getContext('history'), { push: pushMock }]])
        .dispatch(
          buyItemSuccess(ChainId.ETHEREUM_GOERLI, searchParams.txHash, {
            itemId: searchParams.tokenId,
            contractAddress: searchParams.contractAddress,
            price: '10'
          } as Item)
        )
        .run({ silenceTimeout: true })
        .then(() => {
          expect(pushMock).toHaveBeenCalledWith(locations.success(searchParams))
        })
    })
  })

  describe('when handling the claim name success action', () => {
    let ens: ENS
    beforeEach(() => {
      ens = {
        subdomain: 'aSubdomain',
        tokenId: 'aTokenId',
        contractAddress: 'aContractAddress'
      } as ENS
      searchParams = {
        txHash: 'txHash',
        tokenId: ens.tokenId,
        assetType: AssetType.NFT,
        contractAddress: ens.contractAddress
      }
    })

    it('should redirect to success page with the correct query params', () => {
      return expectSaga(routingSaga)
        .provide([[getContext('history'), { push: pushMock }]])
        .dispatch(claimNameSuccess(ens, 'aName', searchParams.txHash))
        .run({ silenceTimeout: true })
        .then(() => {
          expect(pushMock).toHaveBeenCalledWith(locations.success(searchParams))
        })
    })
  })

  describe('when handling the buy item cross chain success action', () => {
    let route: Route
    let order: Order
    let item: Item
    beforeEach(() => {
      route = {
        route: {
          params: {
            fromChain: '1',
            toChain: '137'
          }
        }
      } as Route
      item = {
        id: 'anItemId',
        contractAddress: 'aContractAddress',
        itemId: 'aTokenId',
        price: '100000000'
      } as unknown as Item
    })

    describe('and its buying an existing NFT', () => {
      beforeEach(() => {
        order = {
          id: 'anOrderId',
          status: ListingStatus.OPEN,
          price: '10',
          tokenId: 'aTokenId',
          contractAddress: 'aContractAddress'
        } as Order
        searchParams = {
          txHash: 'txHash',
          tokenId: order.tokenId,
          assetType: AssetType.NFT,
          contractAddress: item.contractAddress
        }
      })

      it('should redirect to success page with the correct query params', () => {
        return expectSaga(routingSaga)
          .provide([[getContext('history'), { push: pushMock }]])
          .dispatch(buyItemCrossChainSuccess(route, ChainId.ETHEREUM_MAINNET, searchParams.txHash, item, order))
          .run({ silenceTimeout: true })
          .then(() => {
            expect(pushMock).toHaveBeenCalledWith(locations.success(searchParams))
          })
      })
    })

    describe('and its minting an NFT', () => {
      beforeEach(() => {
        searchParams = {
          txHash: 'txHash',
          tokenId: item.itemId,
          assetType: AssetType.ITEM,
          contractAddress: item.contractAddress
        }
      })

      it('should redirect to success page with the correct query params', () => {
        return expectSaga(routingSaga)
          .provide([[getContext('history'), { push: pushMock }]])
          .dispatch(buyItemCrossChainSuccess(route, ChainId.ETHEREUM_MAINNET, searchParams.txHash, item))
          .run({ silenceTimeout: true })
          .then(() => {
            expect(pushMock).toHaveBeenCalledWith(locations.success(searchParams))
          })
      })
    })
  })
})

describe.each([
  ['CREATE_ORDER_SUCCESS', createOrderSuccess, {} as NFT, 123, 123, ''],
  ['CANCEL_ORDER_SUCCESS', cancelOrderSuccess, { price: '1000000000000' } as Order, {} as NFT, '']
])('%s action', (name, action, ...args) => {
  describe('when bids offchain is enabled', () => {
    it('should redirect not redirect to activity page', () => {
      const location = { search: '' }
      const pushMock = jest.fn()
      return (
        expectSaga(routingSaga)
          .provide([
            [getContext('history'), { location, push: pushMock }],
            [select(getIsBidsOffChainEnabled), false],
            [select(getIsOffchainPublicNFTOrdersEnabled), true]
          ])
          //@ts-ignore
          .dispatch(action(...args))
          .run()
          .then(() => {
            if (name === 'CANCEL_ORDER_SUCCESS') {
              expect(pushMock).toHaveBeenCalledWith(locations.activity())
            } else {
              expect(pushMock).not.toHaveBeenCalled()
            }
          })
      )
    })
  })
  describe('when bids offchain is disabled', () => {
    it('should redirect to the location when redirectTo is present', () => {
      const redirectTo = '/account?section=on_sale'
      const location = { search: `?redirectTo=${encodeURIComponent(redirectTo)}` }
      const pushMock = jest.fn()

      return (
        expectSaga(routingSaga)
          .provide([
            [getContext('history'), { location, push: pushMock }],
            [select(getIsBidsOffChainEnabled), false],
            [select(getIsOffchainPublicNFTOrdersEnabled), false]
          ])
          //@ts-ignore
          .dispatch(action(...args))
          .run()
          .then(() => {
            expect(pushMock).toHaveBeenCalledWith(redirectTo)
          })
      )
    })

    it('should redirect to the default activity location when redirectTo is not present', () => {
      const location = { search: '' }
      const pushMock = jest.fn()
      return (
        expectSaga(routingSaga)
          .provide([
            [getContext('history'), { location, push: pushMock }],
            [select(getIsBidsOffChainEnabled), false],
            [select(getIsOffchainPublicNFTOrdersEnabled), false]
          ])
          //@ts-ignore
          .dispatch(action(...args))
          .run()
          .then(() => {
            expect(pushMock).toHaveBeenCalledWith(locations.activity())
          })
      )
    })
  })
})

describe('when handling the claim name transaction submitted action', () => {
  let subdomain: string, txHash: string, address: string
  let chainId: ChainId
  let signer: ethers.Signer
  let searchParams: {
    txHash: string
    tokenId: string
    assetType: AssetType
    contractAddress: string
    subdomain: string
  }
  let dclRegistrarContract: { address: string }
  let mockTokenId: BigNumber

  beforeEach(() => {
    subdomain = 'aSubdomain'
    txHash = 'txHash'
    address = 'address'
    dclRegistrarContract = { address: '0xAnAddress' }
    searchParams = {
      txHash,
      assetType: AssetType.NFT,
      tokenId: '',
      contractAddress: dclRegistrarContract.address,
      subdomain
    }
    signer = {} as ethers.Signer
    mockTokenId = BigNumber.from(1)
    chainId = ChainId.ETHEREUM_MAINNET
  })

  it('should redirect to success page with the correct query params', () => {
    const pushMock = jest.fn()
    return expectSaga(routingSaga)
      .provide([
        [getContext('history'), { push: pushMock }],
        [call(getSigner), {}],
        [
          call([DCLRegistrar__factory, 'connect'], REGISTRAR_ADDRESS, signer),
          {
            ...dclRegistrarContract,
            getTokenId: () => mockTokenId
          }
        ]
      ])
      .dispatch(claimNameTransactionSubmitted(subdomain, address, chainId, txHash))
      .run({ silenceTimeout: true })
      .then(() => {
        expect(pushMock).toHaveBeenCalledWith(locations.success(searchParams))
      })
  })
})

import { render, screen } from '@testing-library/react'
import { BigNumber, ethers } from 'ethers'
import { CatalogSortBy, ChainId, Item, Network } from '@dcl/schemas'
import { getChainIdByNetwork } from 'decentraland-dapps/dist/lib/eth'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import mintingIcon from '../../images/minting.png'
import { BrowseOptions, SortBy } from '../../modules/routing/types'
import { PriceDenomination, fetchTradePricing } from '../../modules/trade/denomination'
import { fetchManaUsdRate } from '../../modules/trade/manaRate'
import { getAlsoAvailableForMintingText, getAssetListingsRangeInfoText, getCatalogCardInformation, getListingsRangePrice } from './utils'

jest.mock('decentraland-dapps/dist/lib/eth', () => ({
  ...jest.requireActual<typeof import('decentraland-dapps/dist/lib/eth')>('decentraland-dapps/dist/lib/eth'),
  getChainIdByNetwork: jest.fn()
}))
jest.mock('../../modules/trade/denomination', () => ({
  ...jest.requireActual<typeof import('../../modules/trade/denomination')>('../../modules/trade/denomination'),
  fetchTradePricing: jest.fn()
}))
jest.mock('../../modules/trade/manaRate', () => ({
  ...jest.requireActual<typeof import('../../modules/trade/manaRate')>('../../modules/trade/manaRate'),
  fetchManaUsdRate: jest.fn()
}))

const mockedGetChainIdByNetwork = getChainIdByNetwork as jest.MockedFunction<typeof getChainIdByNetwork>
const mockedFetchTradePricing = fetchTradePricing as jest.MockedFunction<typeof fetchTradePricing>
const mockedFetchManaUsdRate = fetchManaUsdRate as jest.MockedFunction<typeof fetchManaUsdRate>

const applyRange = (appliedFilters: Pick<BrowseOptions, 'minPrice' | 'maxPrice' | 'sortBy'>) => {
  return (appliedFilters = {
    ...appliedFilters,
    minPrice: '100',
    maxPrice: '1000'
  })
}

describe('AssetCard utils', () => {
  describe('when rendering the mint price next to a cheaper listing', () => {
    let asset: Item

    beforeEach(() => {
      asset = { price: '2000000000000000000', network: Network.MATIC } as Item
    })

    afterEach(() => {
      mockedGetChainIdByNetwork.mockReset()
      mockedFetchTradePricing.mockReset()
      mockedFetchManaUsdRate.mockReset()
    })

    describe('and the mint is priced in USD', () => {
      beforeEach(async () => {
        asset = { ...asset, tradeId: 'a-usd-pegged-trade' }
        mockedGetChainIdByNetwork.mockReturnValue(ChainId.MATIC_MAINNET)
        mockedFetchTradePricing.mockResolvedValueOnce({
          denomination: PriceDenomination.USD_PEGGED,
          marketplaceAddress: '0xmarketplace'
        })
        // $0.05 per MANA, so $2 costs 40 MANA.
        mockedFetchManaUsdRate.mockResolvedValueOnce({ answer: 5000000n, decimals: 8 })
        render(getAlsoAvailableForMintingText(asset))
        await screen.findByTestId('pegged-mana-price')
      })

      it('should show the MANA the mint costs', () => {
        expect(screen.getByTestId('pegged-mana-price')).toHaveTextContent('~40')
      })
    })

    describe('and the mint has no trade behind it', () => {
      beforeEach(() => {
        render(getAlsoAvailableForMintingText(asset))
      })

      it('should show the listed price as MANA', () => {
        expect(screen.getByText('2')).toBeInTheDocument()
      })
    })
  })

  describe('getCatalogCardInformation', () => {
    let asset: Item
    let price: string
    let maxListingPrice: string
    let minListingPrice: string
    let appliedFilters: Pick<BrowseOptions, 'minPrice' | 'maxPrice' | 'sortBy'>

    describe('when the asset is not for sale', () => {
      beforeEach(() => {
        appliedFilters = {}
        asset = {
          isOnSale: false,
          available: 0,
          listings: 0
        } as Item
      })
      it('should show "Not for sale" title, no icon, no extra information and no price', () => {
        const result = getCatalogCardInformation(asset, appliedFilters)
        expect(result).toEqual({
          action: t('asset_card.not_for_sale'),
          actionIcon: null,
          extraInformation: null,
          price: null
        })
      })
    })

    describe('when sorting by CHEAPEST', () => {
      beforeEach(() => {
        appliedFilters = {
          sortBy: SortBy.CHEAPEST
        }
      })
      describe('when the asset has only mint', () => {
        beforeEach(() => {
          price = ethers.utils.parseUnits('100').toString()
          asset = {
            isOnSale: true,
            available: 1,
            listings: 0,
            price,
            minPrice: price
          } as Item
        })
        it('should show "Chepeast Option" title, no icon, no extra information and the price', () => {
          const result = getCatalogCardInformation(asset, appliedFilters)
          expect(result).toEqual({
            action: t('asset_card.cheapest_option'),
            actionIcon: null,
            extraInformation: null,
            price
          })
        })
      })

      describe('when the asset has only listings', () => {
        beforeEach(() => {
          price = ethers.utils.parseUnits('100').toString()
          asset = {
            isOnSale: true,
            available: 0,
            listings: 1,
            price,
            minPrice: price
          } as Item
        })
        describe('when the asset has only one listing', () => {
          it('should show "Chepeast Option" title, no icon, the price and no extra section', () => {
            const result = getCatalogCardInformation(asset, appliedFilters)
            expect(result).toEqual({
              action: t('asset_card.cheapest_option'),
              actionIcon: null,
              extraInformation: null,
              price
            })
          })
        })
        describe('when the asset has more than one listing', () => {
          beforeEach(() => {
            minListingPrice = ethers.utils.parseUnits('100').toString()
            maxListingPrice = ethers.utils.parseUnits('1000').toString()
            asset = {
              ...asset,
              listings: 2,
              minListingPrice,
              maxListingPrice
            }
          })
          it('should show "Chepeast Option" title, no icon, the price and the listings range in the extra section', () => {
            const result = getCatalogCardInformation(asset, appliedFilters)
            expect(result).toEqual({
              action: t('asset_card.cheapest_option'),
              actionIcon: null,
              extraInformation: getAssetListingsRangeInfoText(asset),
              price
            })
          })
        })
      })

      describe('when the asset has both mint and listings', () => {
        beforeEach(() => {
          price = ethers.utils.parseUnits('100').toString()
          minListingPrice = ethers.utils.parseUnits('100').toString()
          maxListingPrice = ethers.utils.parseUnits('1000').toString()
          asset = {
            isOnSale: true,
            available: 1,
            listings: 1,
            price,
            minPrice: minListingPrice,
            minListingPrice,
            maxListingPrice
          } as Item
        })
        describe('and there is a range of prices applied', () => {
          beforeEach(() => {
            appliedFilters = applyRange(appliedFilters)
          })

          describe('and the minting price is less than the range min', () => {
            beforeEach(() => {
              asset = {
                ...asset,
                price: BigNumber.from(ethers.utils.parseUnits(appliedFilters.minPrice as string))
                  .sub(BigNumber.from(1))
                  .toString()
              }
            })
            it('should show "Chepeast Option" title, no icon, the min price and the mint option in the extra section', () => {
              const result = getCatalogCardInformation(asset, appliedFilters)
              expect(result).toEqual({
                action: t('asset_card.cheapest_option_range'),
                actionIcon: null,
                extraInformation: getAlsoAvailableForMintingText(asset),
                price: asset.minPrice
              })
            })
          })
          describe('and the minting price is greater than the range max', () => {
            beforeEach(() => {
              asset = {
                ...asset,
                price: BigNumber.from(ethers.utils.parseUnits(appliedFilters.maxPrice as string))
                  .add(BigNumber.from(1))
                  .toString()
              }
            })
            it('should show "Chepeast Option" title, no icon, the min price and no extra section', () => {
              const result = getCatalogCardInformation(asset, appliedFilters)
              expect(result).toEqual({
                action: t('asset_card.cheapest_option_range'),
                actionIcon: null,
                extraInformation: null,
                price: asset.minPrice
              })
            })
          })
        })

        describe('and there is no range of prices applied', () => {
          describe('and the mint price is the cheapest option', () => {
            beforeEach(() => {
              asset = {
                ...asset,
                price: asset.minPrice as string
              }
            })
            it('should show "Chepeast Option" title, no icon, the min price and no extra section', () => {
              const result = getCatalogCardInformation(asset, appliedFilters)
              expect(result).toEqual({
                action: t('asset_card.cheapest_option'),
                actionIcon: null,
                extraInformation: null,
                price: asset.minPrice
              })
            })
          })
          describe('and the mint price is not the cheapest option', () => {
            beforeEach(() => {
              asset = {
                ...asset,
                price: BigNumber.from(asset.minPrice as string)
                  .add(1)
                  .toString()
              }
            })
            it('should show "Chepeast Option" title, no icon, the min price and the mint option in the extra section', () => {
              const result = getCatalogCardInformation(asset, appliedFilters)
              expect(result).toEqual({
                action: t('asset_card.cheapest_option'),
                actionIcon: null,
                extraInformation: getAlsoAvailableForMintingText(asset),
                price: asset.minPrice
              })
            })
          })
        })
      })
    })

    describe('when sorting by MOST_EXPENSIVE', () => {
      beforeEach(() => {
        price = ethers.utils.parseUnits('5').toString()
        minListingPrice = ethers.utils.parseUnits('100').toString()
        maxListingPrice = ethers.utils.parseUnits('999').toString()
        asset = {
          isOnSale: true,
          available: 1,
          listings: 2,
          price,
          minPrice: price,
          minListingPrice,
          maxListingPrice
        } as Item
        appliedFilters = {
          sortBy: SortBy.MOST_EXPENSIVE
        }
      })
      describe('and there is a range applied', () => {
        beforeEach(() => {
          appliedFilters = applyRange(appliedFilters)
        })
        describe('and the minting is in range', () => {
          beforeEach(() => {
            asset = {
              ...asset,
              price: ethers.utils
                .parseUnits(appliedFilters.maxPrice as string)
                .sub(1)
                .toString()
            }
          })
          describe('and minting is more expensive than the max listing', () => {
            beforeEach(() => {
              asset = {
                ...asset,
                maxListingPrice: BigNumber.from(asset.price).sub(1).toString()
              }
            })
            it('should show most expensive in range title, no icon, the minting price and the listings range in the extra section', () => {
              const result = getCatalogCardInformation(asset, appliedFilters)
              expect(result).toEqual({
                action: t('asset_card.most_expensive_range'),
                actionIcon: null,
                extraInformation: getAssetListingsRangeInfoText(asset),
                price: asset.price
              })
            })
          })
          describe('and minting is less expensive than the max listing', () => {
            beforeEach(() => {
              asset = {
                ...asset,
                maxListingPrice: BigNumber.from(asset.price).add(1).toString()
              }
            })
            it('should show "Most Expensive" title, no icon, the max listing price and the listings range in the extra section', () => {
              const result = getCatalogCardInformation(asset, appliedFilters)
              expect(result).toEqual({
                action: t('asset_card.most_expensive_range'),
                actionIcon: null,
                extraInformation: getAssetListingsRangeInfoText(asset),
                price: asset.maxListingPrice
              })
            })
          })
        })
        describe('and the minting is out of range', () => {
          beforeEach(() => {
            asset = {
              ...asset,
              price: BigNumber.from(ethers.utils.parseUnits(appliedFilters.maxPrice as string))
                .add(1)
                .toString()
            }
          })
          it('should show "Most Expensive" title, no icon, the max listing price and the listings range in the extra section', () => {
            const result = getCatalogCardInformation(asset, appliedFilters)
            expect(result).toEqual({
              action: t('asset_card.most_expensive_range'),
              actionIcon: null,
              extraInformation: getAssetListingsRangeInfoText(asset),
              price: asset.maxListingPrice
            })
          })
        })
      })
      describe('and there is no range applied', () => {
        it('should show most expensive title, no icon, the listing max price and the listings range in the extra section', () => {
          const result = getCatalogCardInformation(asset, appliedFilters)
          expect(result).toEqual({
            action: t('asset_card.most_expensive'),
            actionIcon: null,
            extraInformation: getAssetListingsRangeInfoText(asset),
            price: asset.maxListingPrice
          })
        })
      })
    })

    describe.each(
      Object.values(CatalogSortBy).filter(sortBy => sortBy !== CatalogSortBy.CHEAPEST && sortBy !== CatalogSortBy.MOST_EXPENSIVE)
    )('when sorting by %s', sort => {
      beforeEach(() => {
        asset = {
          isOnSale: true,
          available: 1,
          listings: 2,
          price: '100',
          minPrice: '100',
          minListingPrice: '100',
          maxListingPrice: '100'
        } as Item
        appliedFilters = {
          sortBy: sort as unknown as SortBy
        }
      })
      describe('and there is only mint available', () => {
        beforeEach(() => {
          asset = {
            ...asset,
            listings: 0
          }
        })
        it('should show the mint title, mint icon, the mint price and no extra section', () => {
          const result = getCatalogCardInformation(asset, appliedFilters)
          expect(result).toEqual({
            action: t('asset_card.available_for_mint'),
            actionIcon: mintingIcon,
            extraInformation: null,
            price: asset.price
          })
        })
      })
      describe('and there is only listings available', () => {
        beforeEach(() => {
          asset = {
            ...asset,
            available: 0,
            isOnSale: false,
            minPrice: '10',
            minListingPrice: '10',
            maxListingPrice: '100'
          }
        })
        describe('and has just 1 listing', () => {
          beforeEach(() => {
            asset = {
              ...asset,
              listings: 1
            }
          })
          it('should show cheapest listing label, no icon, the min price and no extra section', () => {
            const result = getCatalogCardInformation(asset, appliedFilters)
            expect(result).toEqual({
              action: t('asset_card.cheapest_listing'),
              actionIcon: null,
              extraInformation: null,
              price: asset.minListingPrice
            })
          })
        })
        describe('and has more than 1 listing', () => {
          beforeEach(() => {
            asset = {
              ...asset,
              listings: 2
            }
          })
          describe('and has a range applied', () => {
            beforeEach(() => {
              appliedFilters = applyRange(appliedFilters)
            })
            it('should show the listings in range label, no icon, the range price and no extra section', () => {
              const result = getCatalogCardInformation(asset, appliedFilters)
              expect(result).toEqual({
                action: t('asset_card.available_listings_in_range'),
                actionIcon: null,
                extraInformation: null,
                price: getListingsRangePrice(asset)
              })
            })
          })
        })
      })
      describe('and there is mint and listings available', () => {
        beforeEach(() => {
          asset = {
            ...asset,
            available: 10,
            listings: 999,
            isOnSale: true,
            minPrice: '10',
            minListingPrice: '10',
            maxListingPrice: '100'
          }
        })
        describe('and has a range applied', () => {
          beforeEach(() => {
            appliedFilters = applyRange(appliedFilters)
          })
          describe('and minting is in range', () => {
            beforeEach(() => {
              asset = {
                ...asset,
                price: BigNumber.from(ethers.utils.parseUnits(appliedFilters.maxPrice as string))
                  .sub(1)
                  .toString()
              }
            })
            it('should show the available for mint label, mint icon and the listings range in the extra information', () => {
              const result = getCatalogCardInformation(asset, appliedFilters)
              expect(result).toEqual({
                action: t('asset_card.available_for_mint'),
                actionIcon: mintingIcon,
                extraInformation: getAssetListingsRangeInfoText(asset),
                price: asset.price
              })
            })
          })
          describe('and minting is less than the min range price', () => {
            beforeEach(() => {
              asset = {
                ...asset,
                price: BigNumber.from(ethers.utils.parseUnits(appliedFilters.minPrice as string))
                  .sub(1)
                  .toString()
              }
            })
            it('should show the available listings in range label, no icon and the minting price in the extra information', () => {
              const result = getCatalogCardInformation(asset, appliedFilters)
              expect(result).toEqual({
                action: t('asset_card.available_listings_in_range'),
                actionIcon: null,
                extraInformation: getAlsoAvailableForMintingText(asset),
                price: asset.minListingPrice
              })
            })
          })
          describe('and minting is higher than the max range price', () => {
            beforeEach(() => {
              asset = {
                ...asset,
                price: BigNumber.from(ethers.utils.parseUnits(appliedFilters.maxPrice as string))
                  .add(1)
                  .toString()
              }
            })
            it('should show the available listings in range label, no icon and the no the extra information', () => {
              const result = getCatalogCardInformation(asset, appliedFilters)
              expect(result).toEqual({
                action: t('asset_card.available_listings_in_range'),
                actionIcon: null,
                extraInformation: null,
                price: asset.minListingPrice
              })
            })
          })
        })
        describe('and has no range applied', () => {
          it('should show the available for mint label, mint icon and the listings range in the extra information', () => {
            const result = getCatalogCardInformation(asset, appliedFilters)
            expect(result).toEqual({
              action: t('asset_card.available_for_mint'),
              actionIcon: mintingIcon,
              extraInformation: getAssetListingsRangeInfoText(asset),
              price: asset.price
            })
          })
        })
      })
    })

    describe.each([SortBy.CHEAPEST, SortBy.MOST_EXPENSIVE, SortBy.NEWEST])(
      'when sorting by %s and the price filters are not valid amounts',
      sortBy => {
        beforeEach(() => {
          asset = {
            isOnSale: true,
            available: 1,
            listings: 2,
            price: ethers.utils.parseUnits('100').toString(),
            minPrice: ethers.utils.parseUnits('10').toString(),
            minListingPrice: ethers.utils.parseUnits('10').toString(),
            maxListingPrice: ethers.utils.parseUnits('1000').toString()
          } as Item
        })

        describe.each(['test', '1,5', '1e3', '0.0000000000000000001'])('and both filters are %s', invalidPrice => {
          beforeEach(() => {
            appliedFilters = { sortBy, minPrice: invalidPrice, maxPrice: invalidPrice }
          })

          it('should not throw and show the same information as without a range applied', () => {
            expect(getCatalogCardInformation(asset, appliedFilters)).toEqual(getCatalogCardInformation(asset, { sortBy }))
          })
        })

        describe('and only the max price filter is not a valid amount', () => {
          beforeEach(() => {
            appliedFilters = { sortBy, minPrice: '200', maxPrice: 'test' }
          })

          it('should ignore the invalid max price and apply the min price', () => {
            expect(getCatalogCardInformation(asset, appliedFilters)).toEqual(getCatalogCardInformation(asset, { sortBy, minPrice: '200' }))
          })
        })

        describe('and only the min price filter is not a valid amount', () => {
          beforeEach(() => {
            appliedFilters = { sortBy, minPrice: 'test', maxPrice: '50' }
          })

          it('should ignore the invalid min price and apply the max price', () => {
            expect(getCatalogCardInformation(asset, appliedFilters)).toEqual(getCatalogCardInformation(asset, { sortBy, maxPrice: '50' }))
          })
        })
      }
    )

    describe('when the asset has mint and listings and both price filters are not valid amounts', () => {
      beforeEach(() => {
        asset = {
          isOnSale: true,
          available: 1,
          listings: 2,
          price: ethers.utils.parseUnits('100').toString(),
          minPrice: ethers.utils.parseUnits('10').toString(),
          minListingPrice: ethers.utils.parseUnits('10').toString(),
          maxListingPrice: ethers.utils.parseUnits('1000').toString()
        } as Item
        appliedFilters = { sortBy: SortBy.NEWEST, minPrice: 'test', maxPrice: 'test' }
      })

      it('should show the available for mint label, mint icon, the mint price and the listings range', () => {
        expect(getCatalogCardInformation(asset, appliedFilters)).toEqual({
          action: t('asset_card.available_for_mint'),
          actionIcon: mintingIcon,
          extraInformation: getAssetListingsRangeInfoText(asset),
          price: asset.price
        })
      })
    })
  })
})

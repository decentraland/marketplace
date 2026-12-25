import React from 'react'
import { BigNumber, ethers } from 'ethers'
import { Item } from '@dcl/schemas'
import { MAXIMUM_FRACTION_DIGITS } from 'decentraland-dapps/dist/lib/mana'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import mintingIcon from '../../images/minting.png'
import { getMinimumValueForFractionDigits } from '../../lib/mana'
import { BrowseOptions, SortBy } from '../../modules/routing/types'
import { PriceDenomination } from '../../modules/trade/denomination'
import { useTradePricing } from '../../modules/trade/hooks'
import { Mana } from '../Mana'
import { PeggedManaPrice } from '../PeggedManaPrice'

const formatter = Intl.NumberFormat('en', {
  notation: 'compact',
  maximumFractionDigits: 2
})

export function formatWeiToAssetCard(wei: string): string {
  const maximumFractionDigits = MAXIMUM_FRACTION_DIGITS
  const value = Number(ethers.utils.formatEther(wei))

  if (value === 0) {
    return '0'
  }

  const fixedValue = value.toLocaleString(undefined, {
    maximumFractionDigits
  })

  if (fixedValue === '0') {
    return getMinimumValueForFractionDigits(maximumFractionDigits).toString()
  }

  return formatter.format(value)
}

type CatalogCardInformation = {
  action: string
  actionIcon: string | null
  price: string | null
  extraInformation: React.ReactElement | null
}

/** The mint price of a catalog row, converted to MANA first when the trade behind it is USD-pegged. */
const MintPrice = ({ asset }: { asset: Item }) => {
  const { denomination, marketplaceAddress } = useTradePricing(asset.tradeId)

  return denomination === PriceDenomination.USD_PEGGED ? (
    <PeggedManaPrice
      usdWei={asset.price}
      network={asset.network}
      marketplaceAddress={marketplaceAddress}
      size="small"
      manaClassName="tiniMana"
    />
  ) : (
    <Mana size="small" network={asset.network} className="tiniMana">
      {formatWeiToAssetCard(asset.price)}
    </Mana>
  )
}

export function getAlsoAvailableForMintingText(asset: Item) {
  return (
    <span>
      {t('asset_card.also_minting')}:&nbsp;
      <MintPrice asset={asset} />
    </span>
  )
}

export function getListingsRangePrice(asset: Item) {
  return `${asset.minListingPrice} - ${asset.maxListingPrice}`
}

export function getAssetListingsRangeInfoText(asset: Item) {
  return asset.minListingPrice && asset.maxListingPrice ? (
    <span className={'wrapBigText'}>
      {t('asset_card.listings', { count: asset.listings })}
      :&nbsp;
      <span>
        <Mana size="small" network={asset.network} className="tiniMana">
          {formatWeiToAssetCard(asset.minListingPrice)}
        </Mana>
        &nbsp;
        {!!asset.listings &&
          asset.listings > 1 &&
          asset.minListingPrice !== asset.maxListingPrice &&
          `- ${formatWeiToAssetCard(asset.maxListingPrice)}`}
      </span>
    </span>
  ) : null
}

/**
 * Parses a browse price filter (whole MANA, as it comes from the URL) into wei.
 * The filters are read straight from the query string, so they can hold anything ("test", "1,5",
 * "1e3", more than 18 decimals). A value that can't be parsed is treated as no filter instead of
 * throwing while the card renders.
 */
function parsePriceFilter(value: string | undefined): BigNumber | undefined {
  if (!value) {
    return undefined
  }

  try {
    return ethers.utils.parseUnits(value)
  } catch {
    return undefined
  }
}

function getIsMintPriceInRange(asset: Item, minPrice: BigNumber | undefined, maxPrice: BigNumber | undefined) {
  return (!minPrice || BigNumber.from(asset.price).gte(minPrice)) && (!maxPrice || BigNumber.from(asset.price).lte(maxPrice))
}

/**
 * NOTE — only the mint price of a catalog row says which unit it is in.
 *
 * `asset.price` comes with the `tradeId` of the mint, so it can be resolved like any other listing.
 * `asset.minPrice`, `asset.minListingPrice` and `asset.maxListingPrice` cannot: they are cross-listing
 * aggregates with no trade behind them, so a mixed set of MANA and USD-pegged listings cannot be expressed
 * as one price in one unit at all, and the comparisons below are between raw amounts. The API has to
 * denominate these fields before the card can compare them honestly.
 */
export function getCatalogCardInformation(
  asset: Item,
  appliedFilters: Pick<BrowseOptions, 'minPrice' | 'maxPrice' | 'sortBy'>
): CatalogCardInformation {
  const { sortBy } = appliedFilters

  const isAvailableForMint = asset.isOnSale && asset.available > 0
  const hasListings = asset.listings && asset.listings > 0
  const hasOnlyListings = hasListings && !isAvailableForMint
  const hasOnlyMint = isAvailableForMint && !hasListings
  const notForSale = !isAvailableForMint && !hasListings
  const minPrice = parsePriceFilter(appliedFilters.minPrice)
  const maxPrice = parsePriceFilter(appliedFilters.maxPrice)
  const hasRangeApplied = !!minPrice || !!maxPrice

  if (notForSale) {
    return {
      action: t('asset_card.not_for_sale'),
      actionIcon: null,
      price: null,
      extraInformation: null
    }
  }

  if (sortBy === SortBy.CHEAPEST) {
    const info: CatalogCardInformation = {
      action: hasRangeApplied ? t('asset_card.cheapest_option_range') : t('asset_card.cheapest_option'),
      actionIcon: null,
      price: asset.minPrice ?? null,
      extraInformation: null
    }

    if (hasOnlyMint) {
      info.extraInformation = null
    } else if (hasOnlyListings && asset.listings && asset.listings > 1) {
      info.extraInformation = getAssetListingsRangeInfoText(asset)
    } else {
      // has both minting and listings
      if (hasRangeApplied) {
        info.price = asset.minPrice ?? asset.price // TODO check if this is necessary
        if (minPrice) {
          const isMintingLessThanMinPriceFilter = BigNumber.from(asset.price).lt(minPrice)
          info.extraInformation = isMintingLessThanMinPriceFilter ? getAlsoAvailableForMintingText(asset) : null
        }
      } else {
        const mintIsNotCheapestOption = BigNumber.from(asset.price).gt(BigNumber.from(asset.minPrice))
        if (mintIsNotCheapestOption) {
          info.extraInformation = getAlsoAvailableForMintingText(asset)
        }
      }
    }
    return info
  } else if (sortBy === SortBy.MOST_EXPENSIVE) {
    const info: CatalogCardInformation = {
      action: hasRangeApplied ? t('asset_card.most_expensive_range') : t('asset_card.most_expensive'),
      actionIcon: null,
      price: asset.price,
      extraInformation: getAssetListingsRangeInfoText(asset)
    }

    const isMintingGreaterThanMaxListingPrice =
      !!asset.maxListingPrice && BigNumber.from(asset.price).gt(BigNumber.from(asset.maxListingPrice))

    info.price =
      getIsMintPriceInRange(asset, minPrice, maxPrice) && isMintingGreaterThanMaxListingPrice
        ? asset.price
        : asset.maxListingPrice ?? asset.price

    return info
  }

  // rest of filter without label logic
  const info: CatalogCardInformation = {
    action: '',
    actionIcon: null,
    price: asset.price,
    extraInformation: null
  }

  if (hasOnlyMint) {
    info.action = t('asset_card.available_for_mint')
    info.actionIcon = mintingIcon
  } else if (hasOnlyListings) {
    info.action = hasRangeApplied ? t('asset_card.available_listings_in_range') : t('asset_card.cheapest_listing')
    info.price =
      asset.listings && asset.listings > 1 && asset.minListingPrice !== asset.maxListingPrice
        ? hasRangeApplied
          ? getListingsRangePrice(asset)
          : asset.minListingPrice ?? ''
        : asset.minPrice ?? ''
  } else {
    // both mint and listings available

    if (hasRangeApplied) {
      const isMintInRange = getIsMintPriceInRange(asset, minPrice, maxPrice)
      info.action = isMintInRange ? t('asset_card.available_for_mint') : t('asset_card.available_listings_in_range')
      info.price = isMintInRange ? asset.price : asset.minListingPrice ?? ''
      info.actionIcon = isMintInRange ? mintingIcon : null
      info.extraInformation = isMintInRange ? getAssetListingsRangeInfoText(asset) : null

      if (minPrice) {
        const isMintingLessThanMinPriceFilter = BigNumber.from(asset.price).lt(minPrice)
        info.extraInformation =
          !isMintInRange && isMintingLessThanMinPriceFilter ? getAlsoAvailableForMintingText(asset) : info.extraInformation
      }
    } else {
      // mint is the cheapest, show "available for mint" and the listings range
      info.action = t('asset_card.available_for_mint')
      info.actionIcon = mintingIcon
      info.extraInformation = getAssetListingsRangeInfoText(asset)
    }
  }
  return info
}

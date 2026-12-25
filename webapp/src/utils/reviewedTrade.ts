import { Bid, ChainId, Item, Order, Trade, TradeAsset, TradeAssetType } from '@dcl/schemas'
import { ContractName, getContract } from 'decentraland-transactions'
import { getDeployedOffChainMarketplaceContracts } from './trades'

export const LISTING_CHANGED_ERROR = 'The listing changed since it was reviewed'
export const ITEM_CHANGED_ERROR = 'The item changed since it was reviewed'
export const BID_CHANGED_ERROR = 'The bid changed since it was reviewed'

/**
 * A trade is read by id right before it is accepted, a moment after the buyer or seller reviewed an order,
 * an item or a bid. These checks make sure the trade that was read is the one behind what was reviewed: the
 * same asset, for the same amount, in the same token and unit, on the same chain, settled by an off-chain
 * marketplace of that chain.
 *
 * Every expectation mirrors the shape the trade is created with (`createPublicNFTOrderTrade`,
 * `createBidTrade`, and the item listings the Builder creates): one asset on each side. Expiration and the
 * signature are left to the contract, which verifies both at settlement.
 */

type PricedAsset = Extract<TradeAsset, { amount: string }>

/**
 * Whether the price that was reviewed was shown as USD-pegged (`true`) or as MANA (`false`). A listing's
 * `price` carries no unit, so the same figure means two different amounts. `undefined` is for a caller that
 * does not know which one was shown, and it accepts either.
 */
export type ReviewedPriceUnit = boolean | undefined

function isSameAddress(a: string | undefined | null, b: string | undefined | null): boolean {
  return typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase()
}

/** Compares two unsigned integers written as decimal strings, such as a token id or an amount in wei. */
function isSameInteger(a: string | undefined | null, b: string | undefined | null): boolean {
  const isInteger = (value: unknown): value is string => typeof value === 'string' && /^\d+$/.test(value)
  return isInteger(a) && isInteger(b) && BigInt(a) === BigInt(b)
}

function getOnlyAsset<T>(assets: T[] | undefined): T | undefined {
  return Array.isArray(assets) && assets.length === 1 ? assets[0] : undefined
}

function isManaContract(address: string, chainId: ChainId): boolean {
  try {
    return isSameAddress(address, getContract(ContractName.MANAToken, chainId).address)
  } catch (_error) {
    // There is no MANA on this chain, so nothing can be priced in it.
    return false
  }
}

/**
 * Whether the trade settles on an off-chain marketplace deployed on its chain. `trade.contract` is where the
 * trade is accepted and where the payment is approved, so it has to be one of the marketplaces the registry
 * lists for that chain. A trade without a `contract` has nowhere to settle and does not pass.
 */
function isOffChainMarketplace(address: string | undefined | null, chainId: ChainId): boolean {
  return getDeployedOffChainMarketplaceContracts(chainId).some(({ contract }) => isSameAddress(contract.address, address))
}

/**
 * Whether an asset is a payment of `price` in MANA. `price` is in the unit the listing was read with: MANA
 * wei for a MANA listing and USD wei for a USD-pegged one, and in both the asset's amount is that figure.
 * The asset's type has to be the one of the unit that was reviewed.
 */
function isPayment(asset: TradeAsset | undefined, price: string, chainId: ChainId, isUSDPegged: ReviewedPriceUnit): asset is PricedAsset {
  if (!asset) {
    return false
  }
  const isPricedInMana = isUSDPegged !== true && asset.assetType === TradeAssetType.ERC20
  const isPricedInUSD = isUSDPegged !== false && asset.assetType === TradeAssetType.USD_PEGGED_MANA
  if (!isPricedInMana && !isPricedInUSD) {
    return false
  }
  return isManaContract(asset.contractAddress, chainId) && isSameInteger((asset as PricedAsset).amount, price)
}

function isToken(asset: TradeAsset | undefined, contractAddress: string, tokenId: string): boolean {
  return (
    !!asset &&
    asset.assetType === TradeAssetType.ERC721 &&
    isSameAddress(asset.contractAddress, contractAddress) &&
    isSameInteger(asset.tokenId, tokenId)
  )
}

function isCollectionItem(asset: TradeAsset | undefined, contractAddress: string, itemId: string): boolean {
  return (
    !!asset &&
    asset.assetType === TradeAssetType.COLLECTION_ITEM &&
    isSameAddress(asset.contractAddress, contractAddress) &&
    isSameInteger(asset.itemId, itemId)
  )
}

/**
 * The trade behind a listing gives the order's token, and nothing else, for the order's price in the unit
 * it was reviewed in.
 */
export function isTradeOfOrder(
  trade: Trade,
  order: Pick<Order, 'chainId' | 'owner' | 'contractAddress' | 'tokenId' | 'price'>,
  isUSDPegged: ReviewedPriceUnit
): boolean {
  return (
    !!trade &&
    trade.chainId === order.chainId &&
    isOffChainMarketplace(trade.contract, order.chainId) &&
    isSameAddress(trade.signer, order.owner) &&
    isToken(getOnlyAsset(trade.sent), order.contractAddress, order.tokenId) &&
    isPayment(getOnlyAsset(trade.received), order.price, order.chainId, isUSDPegged)
  )
}

/**
 * The trade behind an item on sale mints that item, and nothing else, for the item's price in the unit it
 * was reviewed in.
 *
 * The signer is not compared: some item listings are signed by an address other than the `creator` the item
 * carries, so `Item` does not say who signs.
 */
export function isTradeOfItem(
  trade: Trade,
  item: Pick<Item, 'chainId' | 'contractAddress' | 'itemId' | 'price'>,
  isUSDPegged: ReviewedPriceUnit
): boolean {
  return (
    !!trade &&
    trade.chainId === item.chainId &&
    isOffChainMarketplace(trade.contract, item.chainId) &&
    isCollectionItem(getOnlyAsset(trade.sent), item.contractAddress, item.itemId) &&
    isPayment(getOnlyAsset(trade.received), item.price, item.chainId, isUSDPegged)
  )
}

/**
 * The trade behind a bid pays the bid's price in MANA for the token or the item the bid is for, and nothing
 * else. A bid's price is always shown in MANA, so a bid that pays a USD-pegged amount does not pass.
 */
export function isTradeOfBid(trade: Trade, bid: Bid): boolean {
  if (
    !trade ||
    trade.chainId !== bid.chainId ||
    !isOffChainMarketplace(trade.contract, bid.chainId) ||
    !isSameAddress(trade.signer, bid.bidder)
  ) {
    return false
  }
  const requested = getOnlyAsset(trade.received)
  const isRequestedAsset =
    'tokenId' in bid
      ? isToken(requested, bid.contractAddress, bid.tokenId)
      : 'itemId' in bid
        ? isCollectionItem(requested, bid.contractAddress, bid.itemId)
        : false
  return isRequestedAsset && isPayment(getOnlyAsset(trade.sent), bid.price, bid.chainId, false)
}

export function assertTradeOfOrder(trade: Trade, order: Parameters<typeof isTradeOfOrder>[1], isUSDPegged: ReviewedPriceUnit): void {
  if (!isTradeOfOrder(trade, order, isUSDPegged)) {
    throw new Error(LISTING_CHANGED_ERROR)
  }
}

export function assertTradeOfItem(trade: Trade, item: Parameters<typeof isTradeOfItem>[1], isUSDPegged: ReviewedPriceUnit): void {
  if (!isTradeOfItem(trade, item, isUSDPegged)) {
    throw new Error(ITEM_CHANGED_ERROR)
  }
}

export function assertTradeOfBid(trade: Trade, bid: Bid): void {
  if (!isTradeOfBid(trade, bid)) {
    throw new Error(BID_CHANGED_ERROR)
  }
}

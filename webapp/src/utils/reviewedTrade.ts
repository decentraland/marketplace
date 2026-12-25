import { Bid, ChainId, Item, Order, Trade, TradeAsset, TradeAssetType } from '@dcl/schemas'
import { ContractName, getContract } from 'decentraland-transactions'

export const LISTING_CHANGED_ERROR = 'The listing changed since it was reviewed'
export const ITEM_CHANGED_ERROR = 'The item changed since it was reviewed'
export const BID_CHANGED_ERROR = 'The bid changed since it was reviewed'

/**
 * A trade is read by id right before it is accepted, a moment after the buyer or seller reviewed an order,
 * an item or a bid. These checks make sure the trade that was read is the one behind what was reviewed: the
 * same asset, for the same amount, in the same token, on the same chain.
 *
 * Every expectation mirrors the shape the trade is created with (`createPublicNFTOrderTrade`,
 * `createBidTrade`, and the item listings the Builder creates): one asset on each side. Expiration and the
 * signature are left to the contract, which verifies both at settlement.
 */

type PricedAsset = Extract<TradeAsset, { amount: string }>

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
 * Whether an asset is a payment of `price` in MANA. `price` is in the unit the listing was read with: MANA
 * wei for a MANA listing and USD wei for a USD-pegged one, and in both the asset's amount is that figure.
 */
function isPayment(asset: TradeAsset | undefined, price: string, chainId: ChainId, allowUSDPegged: boolean): asset is PricedAsset {
  if (!asset) {
    return false
  }
  const isPricedInMana = asset.assetType === TradeAssetType.ERC20
  const isPricedInUSD = allowUSDPegged && asset.assetType === TradeAssetType.USD_PEGGED_MANA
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
 * The trade behind a listing gives the order's token, and nothing else, for the order's price.
 */
export function isTradeOfOrder(trade: Trade, order: Pick<Order, 'chainId' | 'owner' | 'contractAddress' | 'tokenId' | 'price'>): boolean {
  return (
    !!trade &&
    trade.chainId === order.chainId &&
    isSameAddress(trade.signer, order.owner) &&
    isToken(getOnlyAsset(trade.sent), order.contractAddress, order.tokenId) &&
    isPayment(getOnlyAsset(trade.received), order.price, order.chainId, true)
  )
}

/**
 * The trade behind an item on sale mints that item, and nothing else, for the item's price.
 *
 * The signer is not compared: some item listings are signed by an address other than the `creator` the item
 * carries, so `Item` does not say who signs.
 */
export function isTradeOfItem(trade: Trade, item: Pick<Item, 'chainId' | 'contractAddress' | 'itemId' | 'price'>): boolean {
  return (
    !!trade &&
    trade.chainId === item.chainId &&
    isCollectionItem(getOnlyAsset(trade.sent), item.contractAddress, item.itemId) &&
    isPayment(getOnlyAsset(trade.received), item.price, item.chainId, true)
  )
}

/**
 * The trade behind a bid pays the bid's price in MANA for the token or the item the bid is for, and nothing
 * else.
 */
export function isTradeOfBid(trade: Trade, bid: Bid): boolean {
  if (!trade || trade.chainId !== bid.chainId || !isSameAddress(trade.signer, bid.bidder)) {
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

export function assertTradeOfOrder(trade: Trade, order: Parameters<typeof isTradeOfOrder>[1]): void {
  if (!isTradeOfOrder(trade, order)) {
    throw new Error(LISTING_CHANGED_ERROR)
  }
}

export function assertTradeOfItem(trade: Trade, item: Parameters<typeof isTradeOfItem>[1]): void {
  if (!isTradeOfItem(trade, item)) {
    throw new Error(ITEM_CHANGED_ERROR)
  }
}

export function assertTradeOfBid(trade: Trade, bid: Bid): void {
  if (!isTradeOfBid(trade, bid)) {
    throw new Error(BID_CHANGED_ERROR)
  }
}

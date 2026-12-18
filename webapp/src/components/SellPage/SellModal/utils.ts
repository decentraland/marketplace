import { ChainId, Order } from '@dcl/schemas'
import { ContractName, getContract } from 'decentraland-transactions'
import { NFT } from '../../../modules/nft/types'
import { isLand } from '../../../modules/nft/utils'

const LAND_PRICE_WARNING_THRESHOLD = 100 // if the listing price of a land is below this number we show a warning

export function showPriceBelowMarketValueWarning(nft: NFT, price: number) {
  return isLand(nft) && price <= LAND_PRICE_WARNING_THRESHOLD
}

// Only an on-chain update on the same marketplace replaces the previous listing.
export function mustCancelBeforeListing(
  order: Pick<Order, 'tradeId' | 'chainId' | 'marketplaceAddress'> | null | undefined,
  offchainEnabled: boolean
) {
  if (!order) return false
  if (order.tradeId || offchainEnabled) return true
  return (
    order.chainId === ChainId.MATIC_MAINNET &&
    order.marketplaceAddress.toLowerCase() !== getContract(ContractName.MarketplaceV2, order.chainId).address.toLowerCase()
  )
}

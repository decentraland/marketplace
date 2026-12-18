import { BigNumber, ethers } from 'ethers'
import { ChainId, Network, Order } from '@dcl/schemas'
import { getChainConfiguration } from 'decentraland-dapps/dist/lib/chainConfiguration'
import { getNetworkProvider } from 'decentraland-dapps/dist/lib/eth'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { sendTransaction } from 'decentraland-dapps/dist/modules/wallet/utils'
import { ContractName, getContract } from 'decentraland-transactions'
import { NFT } from '../nft/types'

export type ListedNFT = Pick<NFT, 'chainId' | 'network' | 'contractAddress' | 'tokenId'>
export type ListingMarket = 'Ethereum' | 'Polygon V1' | 'Polygon V2'
export type OnChainListing = { id: string; price: string; market: ListingMarket }

export function listingMarkets(nft: ListedNFT): ListingMarket[] {
  if (nft.network === Network.ETHEREUM) return ['Ethereum']
  return nft.chainId === ChainId.MATIC_MAINNET ? ['Polygon V2', 'Polygon V1'] : ['Polygon V2']
}

function marketplace(nft: ListedNFT, market: ListingMarket) {
  if (getChainConfiguration(nft.chainId).network !== nft.network || !listingMarkets(nft).includes(market))
    throw new Error('Unexpected listing network')
  return getContract(market === 'Polygon V2' ? ContractName.MarketplaceV2 : ContractName.Marketplace, nft.chainId)
}

// When the index points at an on-chain order, its own row already manages that contract.
export function otherListingMarkets(nft: ListedNFT, current?: Pick<Order, 'tradeId' | 'marketplaceAddress'> | null) {
  const markets = listingMarkets(nft)
  if (!current || current.tradeId) return markets
  if (!current.marketplaceAddress || markets.length === 1) return []
  return markets.filter(market => marketplace(nft, market).address.toLowerCase() !== current.marketplaceAddress.toLowerCase())
}

// Coalesce simultaneous provider requests on a page. Never cache orders or reuse a settled read.
const pendingProviders = new Map<ChainId, Promise<ethers.providers.Web3Provider>>()
function listingProvider(chainId: ChainId) {
  const pending = pendingProviders.get(chainId)
  if (pending) return pending
  const provider = getNetworkProvider(chainId)
    .then(connection => new ethers.providers.Web3Provider(connection))
    .finally(() => pendingProviders.delete(chainId))
  pendingProviders.set(chainId, provider)
  return provider
}

// The index exposes a single activeOrderId, even when a signed trade and an on-chain order coexist.
export async function readOnChainListing(nft: ListedNFT, owner: string, version: ListingMarket): Promise<OnChainListing | null> {
  const market = marketplace(nft, version)
  const provider = await listingProvider(nft.chainId)
  const contract = new ethers.Contract(market.address, market.abi, provider)
  const order = (await contract.orderByAssetId(nft.contractAddress, nft.tokenId)) as {
    id: string
    seller: string
    nftAddress: string
    price: BigNumber
    expiresAt: BigNumber
  }
  if (
    order.id === ethers.constants.HashZero ||
    order.seller.toLowerCase() !== owner.toLowerCase() ||
    order.nftAddress.toLowerCase() !== nft.contractAddress.toLowerCase() ||
    order.expiresAt.lte((await provider.getBlock('latest')).timestamp)
  ) {
    return null
  }
  return { id: order.id, price: order.price.toString(), market: version }
}

export async function assertNoOnChainListing(nft: ListedNFT, owner: string, markets = listingMarkets(nft)) {
  let listings: (OnChainListing | null)[]
  try {
    listings = await Promise.all(markets.map(market => readOnChainListing(nft, owner, market)))
  } catch {
    throw new Error(t('previous_listing.check_failed'))
  }
  if (listings.some(Boolean)) throw new Error(t('previous_listing.active'))
}

// cancelOrder takes only the NFT, so check the reviewed order again before asking the wallet to sign.
export async function cancelOnChainListing(nft: ListedNFT, owner: string, reviewed: OnChainListing) {
  const current = await readOnChainListing(nft, owner, reviewed.market)
  if (!current || current.id !== reviewed.id || current.price !== reviewed.price) {
    return false
  }
  const provider = await listingProvider(nft.chainId)
  const hash = await sendTransaction(marketplace(nft, reviewed.market), 'cancelOrder', nft.contractAddress, nft.tokenId)
  const receipt = await provider.waitForTransaction(hash, 1, 120000)
  if (receipt.status !== 1) {
    throw new Error('Listing cancellation failed')
  }
  return true
}

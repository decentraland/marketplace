import { ChainId } from '@dcl/schemas'
import { Asset } from '../modules/asset/types'
import { isNFT } from '../modules/asset/utils'
import { decodeLandTokenId } from '../modules/nft/estate/utils'
import stolenNftsByContract from './stolenNfts.json'

// NFTs reported as stolen in the Payment Processor V2 exploit (Sept 2026), grouped by chainId:contract in the JSON.
export const STOLEN_NFT_KEYS: readonly string[] = Object.entries(stolenNftsByContract).flatMap(([contractKey, tokenIds]) =>
  tokenIds.map(tokenId => `${contractKey}:${tokenId}`)
)

const STOLEN_NFTS = new Set<string>(STOLEN_NFT_KEYS)

// The LAND contract whose stolen tokens can end up inside an Estate, as chainId:contract.
const LAND_CONTRACT_KEY = `${ChainId.ETHEREUM_MAINNET}:0xf87e31492faf9a91b02ee0deaad50d51d56d5d4d`

// Stolen LANDs as chainId:x,y, so an Estate that wraps one of them is flagged too: the LAND token then
// belongs to the Estate contract and the Estate token id is not in the list.
const STOLEN_PARCELS = new Set<string>(
  ((stolenNftsByContract as Record<string, string[]>)[LAND_CONTRACT_KEY] ?? []).map(landId => {
    const { x, y } = decodeLandTokenId(landId)
    return `${ChainId.ETHEREUM_MAINNET}:${x},${y}`
  })
)

export const STOLEN_NFT_BUY_ERROR = 'This item was reported as stolen and cannot be bought'
export const STOLEN_NFT_BID_ERROR = 'This item was reported as stolen and cannot receive bids'
export const STOLEN_NFT_SELL_ERROR = 'This item was reported as stolen and cannot be sold'
export const STOLEN_NFT_RENT_ERROR = 'This item was reported as stolen and cannot be rented'

export function isStolenToken(chainId: number | string, contractAddress: string, tokenId: string): boolean {
  return STOLEN_NFTS.has(`${chainId}:${contractAddress.toLowerCase()}:${tokenId}`)
}

export function hasStolenParcel(chainId: number | string, parcels: { x: number | string; y: number | string }[]): boolean {
  return parcels.some(({ x, y }) => STOLEN_PARCELS.has(`${chainId}:${Number(x)},${Number(y)}`))
}

export function isStolenNFT(asset: Asset | null | undefined): boolean {
  if (!asset || !isNFT(asset) || !asset.contractAddress || !asset.tokenId) return false
  if (isStolenToken(asset.chainId, asset.contractAddress, asset.tokenId)) return true
  const parcels = asset.data?.estate?.parcels
  return !!parcels && hasStolenParcel(asset.chainId, parcels)
}

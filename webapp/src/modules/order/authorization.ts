import { ethers } from 'ethers'
import { Order } from '@dcl/schemas'
import { getNetworkProvider } from 'decentraland-dapps/dist/lib/eth'
import ERC721ABI from '../../contracts/ERC721.json'

export enum ListingAuthorizationStatus {
  CHECKING = 'checking',
  AUTHORIZED = 'authorized',
  REVOKED = 'revoked',
  UNKNOWN = 'unknown'
}

const AUTHORIZED_TTL_MS = 60_000
// Short, so a seller who restores the permission stops seeing the listing blocked almost at once.
const REVOKED_TTL_MS = 10_000
const READ_TIMEOUT_MS = 5_000

const cache = new Map<string, { expiresAt: number; status: Promise<ListingAuthorizationStatus>; resolved?: ListingAuthorizationStatus }>()

const listeners = new Map<string, Set<(status: ListingAuthorizationStatus) => void>>()

/** Calls `listener` with every answer a read of this listing settles, whoever started the read. */
export function subscribeToListingAuthorization(order: Order, listener: (status: ListingAuthorizationStatus) => void): () => void {
  const key = getListingAuthorizationKey(order)
  const forKey = listeners.get(key) ?? new Set()
  forKey.add(listener)
  listeners.set(key, forKey)
  return () => {
    forKey.delete(listener)
    if (forKey.size === 0) {
      listeners.delete(key)
    }
  }
}

export const getListingAuthorizationKey = (order: Order): string =>
  [order.chainId, order.marketplaceAddress, order.owner, order.contractAddress, order.tokenId].join(':').toLowerCase()

async function readListingAuthorization(order: Order): Promise<ListingAuthorizationStatus> {
  const provider = await getNetworkProvider(order.chainId)
  const contract = new ethers.Contract(order.contractAddress, ERC721ABI, new ethers.providers.Web3Provider(provider))
  if ((await contract.isApprovedForAll(order.owner, order.marketplaceAddress)) as boolean) {
    return ListingAuthorizationStatus.AUTHORIZED
  }
  const approved = (await contract.getApproved(order.tokenId)) as string
  return approved.toLowerCase() === order.marketplaceAddress.toLowerCase()
    ? ListingAuthorizationStatus.AUTHORIZED
    : ListingAuthorizationStatus.REVOKED
}

export const canCheckListingAuthorization = (order: Order): boolean =>
  !!order.marketplaceAddress && !!order.owner && !!order.contractAddress && !!order.tokenId

/** The answer a previous read already settled, if it is still fresh, so a caller can render it without waiting. */
export function peekListingAuthorization(order: Order): ListingAuthorizationStatus | undefined {
  const cached = cache.get(getListingAuthorizationKey(order))
  return cached && cached.expiresAt > Date.now() ? cached.resolved : undefined
}

/**
 * Whether the marketplace the order was signed against can still transfer the asset. A seller can revoke that
 * permission after listing, which nothing off-chain tracks, so the listing keeps looking buyable while every
 * purchase reverts. Any read that fails or times out is UNKNOWN, and callers let the purchase through.
 * `force` reads the chain again even when a settled answer is still cached.
 */
export function fetchListingAuthorization(order: Order, options: { force?: boolean } = {}): Promise<ListingAuthorizationStatus> {
  if (!canCheckListingAuthorization(order)) {
    return Promise.resolve(ListingAuthorizationStatus.UNKNOWN)
  }

  const key = getListingAuthorizationKey(order)
  const cached = cache.get(key)
  // `force` skips a settled answer but still joins a read that is already in flight.
  if (cached && cached.expiresAt > Date.now() && (!options.force || cached.resolved === undefined)) {
    return cached.status
  }

  let timeout: ReturnType<typeof setTimeout> | undefined
  const status = Promise.race([
    readListingAuthorization(order),
    new Promise<ListingAuthorizationStatus>(resolve => {
      timeout = setTimeout(() => resolve(ListingAuthorizationStatus.UNKNOWN), READ_TIMEOUT_MS)
    })
  ])
    .catch(() => ListingAuthorizationStatus.UNKNOWN)
    .then(result => {
      clearTimeout(timeout)
      const entry = cache.get(key)
      if (entry?.status !== status) {
        return result
      }
      // An unreadable answer is not remembered, so the next look at the listing asks again.
      if (result === ListingAuthorizationStatus.UNKNOWN) {
        cache.delete(key)
      } else {
        entry.resolved = result
        entry.expiresAt = Date.now() + (result === ListingAuthorizationStatus.REVOKED ? REVOKED_TTL_MS : AUTHORIZED_TTL_MS)
        listeners.get(key)?.forEach(listener => listener(result))
      }
      return result
    })

  // While the read is in flight the entry only dedupes concurrent callers; it gets its real lifetime on settling.
  cache.set(key, { expiresAt: Date.now() + READ_TIMEOUT_MS + 1_000, status })
  return status
}

export function clearListingAuthorizationCache() {
  cache.clear()
  listeners.clear()
}

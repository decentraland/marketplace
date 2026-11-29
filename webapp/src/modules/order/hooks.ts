import { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import { Order } from '@dcl/schemas'
import { useGetCurrentNFT } from '../nft/hooks'
import {
  ListingAuthorizationStatus,
  canCheckListingAuthorization,
  fetchListingAuthorization,
  getListingAuthorizationKey,
  peekListingAuthorization,
  subscribeToListingAuthorization
} from './authorization'
import { getData } from './selectors'
import { getActiveOrder } from './utils'

export const useGetCurrentOrder = () => {
  const nft = useGetCurrentNFT()
  const orders = useSelector(getData)
  return getActiveOrder(nft, orders)
}

const getInitialListingAuthorization = (order: Order | null | undefined): ListingAuthorizationStatus => {
  if (!order || !canCheckListingAuthorization(order)) {
    return ListingAuthorizationStatus.UNKNOWN
  }
  return peekListingAuthorization(order) ?? ListingAuthorizationStatus.CHECKING
}

/**
 * Whether the seller still lets the order's marketplace transfer the asset; see `fetchListingAuthorization`.
 * It reads again when the window regains focus, so a seller who restores the permission in their wallet sees
 * the listing come back without reloading.
 */
export const useListingAuthorization = (order: Order | null | undefined): ListingAuthorizationStatus => {
  const key = order && canCheckListingAuthorization(order) ? getListingAuthorizationKey(order) : null
  const [state, setState] = useState(() => ({ key, status: getInitialListingAuthorization(order) }))
  // Focus re-reads belong to the listing they were requested for, so moving to another one starts clean.
  const [focusRefresh, setFocusRefresh] = useState<{ key: string | null; count: number }>({ key: null, count: 0 })

  useEffect(() => {
    if (!key) {
      return
    }
    const onFocus = () => setFocusRefresh(previous => ({ key, count: previous.key === key ? previous.count + 1 : 1 }))
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [key])

  // A read started elsewhere, such as the card click, updates every view of the same listing.
  useEffect(() => {
    if (!order || !key) {
      return
    }
    return subscribeToListingAuthorization(order, status => setState({ key, status }))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  useEffect(() => {
    if (!order || !key) {
      setState({ key, status: ListingAuthorizationStatus.UNKNOWN })
      return
    }
    const isRefresh = focusRefresh.key === key && focusRefresh.count > 0
    const cached = isRefresh ? undefined : peekListingAuthorization(order)
    if (cached) {
      setState({ key, status: cached })
      return
    }
    // A re-read of the same listing keeps showing the last answer, UNKNOWN included, instead of going back to
    // CHECKING: the checkout holds a loader on CHECKING, and a focus event fires every time a wallet popup closes.
    setState(previous =>
      previous.key === key && previous.status !== ListingAuthorizationStatus.CHECKING
        ? previous
        : { key, status: ListingAuthorizationStatus.CHECKING }
    )
    let isCancelled = false
    void fetchListingAuthorization(order, { force: isRefresh }).then(status => {
      if (isCancelled) {
        return
      }
      // A re-read that fails says nothing new, so it does not override an answer the listing already had.
      setState(previous =>
        isRefresh &&
        status === ListingAuthorizationStatus.UNKNOWN &&
        previous.key === key &&
        previous.status !== ListingAuthorizationStatus.CHECKING
          ? previous
          : { key, status }
      )
    })
    return () => {
      isCancelled = true
    }
    // `key` already captures every field of the order the read depends on; the object itself is rebuilt on each fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, focusRefresh])

  // Until the effect catches up with a different order, answer for that order rather than the previous one.
  return state.key === key ? state.status : getInitialListingAuthorization(order)
}

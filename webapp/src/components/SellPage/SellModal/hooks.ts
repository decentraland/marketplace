import { useState } from 'react'
import { ethers } from 'ethers'
import { Network, Order } from '@dcl/schemas'
import { useCheckoutPriceInMana } from '../../../modules/trade/hooks'

/**
 * The price field of the sell forms, which starts with the price of the listing being replaced.
 *
 * The price of a listing with a trade can be in USD, and only the trade says so, so it is suggested only once it is
 * known to be in MANA. The listing is the one the form opened with, as it is gone once it is cancelled.
 */
export function useSellPrice(order: Order | null, network: Network) {
  const [listing] = useState(order)
  const [typedPrice, setTypedPrice] = useState<string>()
  const { manaWei, isUSDPegged } = useCheckoutPriceInMana(listing?.price ?? '0', network, listing?.tradeId)
  const suggestedPrice = listing && manaWei && !isUSDPegged ? ethers.utils.formatEther(manaWei) : ''

  return [typedPrice ?? suggestedPrice, setTypedPrice] as const
}

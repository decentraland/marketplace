import React from 'react'
import { Dispatch } from 'redux'
import { Avatar, Item, Order, Rarity, Network } from '@dcl/schemas'
import { Wallet } from 'decentraland-dapps/dist/modules/wallet/types'
import { Asset } from '../../modules/asset/types'
import { FetchItemRequestAction, fetchItemRequest } from '../../modules/item/actions'

export type Props = {
  asset: Asset
  order?: Order
  className?: string
  isDraggable?: boolean
  withNavigation?: boolean
  showUpdatedDateWarning?: boolean
  // Draw an Estate strictly from its selection (the registry composition), not expanded from a stale
  // tile layer. Set by the review flows so the map matches the composition the action binds to.
  strictEstateSelection?: boolean
  hasPopup?: boolean
  zoom?: number
  isSmall?: boolean
  avatar?: Avatar
  showOrderListedTag?: boolean
  onFetchItem: typeof fetchItemRequest
  children?: React.ReactNode
  hasBadges?: boolean
  item: Item | null
  wallet: Wallet | null
}

export type OwnProps = Pick<Props, 'showOrderListedTag' | 'asset'>

export type MapStateProps = Pick<Props, 'order' | 'avatar' | 'item' | 'wallet'>
export type MapDispatchProps = Pick<Props, 'onFetchItem'>
export type MapDispatch = Dispatch<FetchItemRequestAction>

export type AvailableForMintPopupType = {
  /** MANA wei, or USD wei when the trade behind the mint is USD-pegged. */
  price: string
  /** The trade behind the mint, or undefined when there is none. It says which unit `price` is in, so it has to be passed. */
  tradeId: string | undefined
  stock: number
  rarity: Rarity
  contractAddress: string
  itemId: string
  network: Network
}

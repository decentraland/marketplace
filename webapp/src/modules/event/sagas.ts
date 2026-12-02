import { call, takeEvery, put } from '@redux-saga/core/effects'
import { Item, ItemSortBy } from '@dcl/schemas'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { isErrorWithMessage } from '../../lib/error'
import { MARKETPLACE_SERVER_URL } from '../vendor/decentraland'
import { builderAPI } from '../vendor/decentraland/builder/api'
import { ItemAPI } from '../vendor/decentraland/item/api'
import { ItemResponse } from '../vendor/decentraland/item/types'
import { retryParams } from '../vendor/decentraland/utils'
import {
  fetchEventFailure,
  FetchEventRequestAction,
  fetchEventSuccess,
  FETCH_EVENT_REQUEST,
  fetchTaggedItemsFailure,
  FetchTaggedItemsRequestAction,
  fetchTaggedItemsSuccess,
  FETCH_TAGGED_ITEMS_REQUEST
} from './actions'

// Each item becomes an `id=` param of the catalogue GET, which answers 414 past ~16 KB (~320 ids). Anyone can tag a
// collection, so the tagged share is capped, newest first, leaving room for the event's own items and filters.
export const MAX_TAGGED_ITEMS = 200

export const itemAPI = new ItemAPI(MARKETPLACE_SERVER_URL, { retries: retryParams.attempts, retryDelay: retryParams.delay })

export function* eventSaga() {
  yield takeEvery(FETCH_EVENT_REQUEST, handleFetchEventRequest)
  yield takeEvery(FETCH_TAGGED_ITEMS_REQUEST, handleFetchTaggedItemsRequest)
}

export function* handleFetchEventRequest(action: FetchEventRequestAction) {
  const { eventTag, additionalSearchTags } = action.payload

  try {
    const addresses = (yield call([builderAPI, builderAPI.fetchAddressesByTag], [eventTag, ...additionalSearchTags])) as Awaited<
      ReturnType<typeof builderAPI.fetchAddressesByTag>
    >

    yield put(fetchEventSuccess(eventTag, addresses))
  } catch (error) {
    yield put(fetchEventFailure(isErrorWithMessage(error) ? error.message : t('global.unknown_error')))
  }
}

// The catalogue intersects `id` with `contractAddress`, so an event that names single items can only take in a
// tagged collection item by item.
export function* handleFetchTaggedItemsRequest(action: FetchTaggedItemsRequestAction) {
  const { tags } = action.payload

  try {
    const addresses = (yield call([builderAPI, builderAPI.fetchAddressesByTag], tags)) as Awaited<
      ReturnType<typeof builderAPI.fetchAddressesByTag>
    >
    let itemIds: string[] = []
    if (addresses.length > 0) {
      const contractAddresses = addresses.map(address => address.toLowerCase())
      const page = (yield call([itemAPI, 'get'], { contractAddresses, first: MAX_TAGGED_ITEMS, sortBy: ItemSortBy.NEWEST })) as ItemResponse
      itemIds = page.data.map((item: Item) => item.id)
      if (page.total > itemIds.length) {
        console.warn(`Tags ${tags.join(',')} hold ${page.total} items; the event takes the newest ${itemIds.length}`)
      }
    }

    yield put(fetchTaggedItemsSuccess(tags, itemIds))
  } catch (error) {
    yield put(fetchTaggedItemsFailure(tags, isErrorWithMessage(error) ? error.message : t('global.unknown_error')))
  }
}

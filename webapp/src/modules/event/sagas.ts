import { call, takeEvery, put } from '@redux-saga/core/effects'
import { Item } from '@dcl/schemas'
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

const TAGGED_ITEMS_PAGE_SIZE = 1000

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
    const itemIds: string[] = []
    if (addresses.length > 0) {
      const contractAddresses = addresses.map(address => address.toLowerCase())
      let skip = 0
      let total = 0
      do {
        const page = (yield call([itemAPI, 'get'], { contractAddresses, first: TAGGED_ITEMS_PAGE_SIZE, skip })) as ItemResponse
        itemIds.push(...page.data.map((item: Item) => item.id))
        total = page.total
        skip += TAGGED_ITEMS_PAGE_SIZE
        if (page.data.length === 0) break
      } while (skip < total)
    }

    yield put(fetchTaggedItemsSuccess(tags, itemIds))
  } catch (error) {
    yield put(fetchTaggedItemsFailure(tags, isErrorWithMessage(error) ? error.message : t('global.unknown_error')))
  }
}

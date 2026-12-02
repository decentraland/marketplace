import { call } from 'redux-saga/effects'
import { expectSaga } from 'redux-saga-test-plan'
import { builderAPI } from '../vendor/decentraland/builder/api'
import {
  fetchEventFailure,
  fetchEventRequest,
  fetchEventSuccess,
  fetchTaggedItemsFailure,
  fetchTaggedItemsRequest,
  fetchTaggedItemsSuccess
} from './actions'
import { eventSaga, itemAPI } from './sagas'

const anError = new Error('An error occured')

const eventTag = 'MVMF22'
const eventContracts = ['0x1', '0x2']

describe('when handling the fetch events request action', () => {
  describe('and the api call fails', () => {
    it('should dispatch an action signaling the failure of the action handling', () => {
      return expectSaga(eventSaga)
        .provide([[call([builderAPI, 'fetchAddressesByTag'], [eventTag]), Promise.reject(anError)]])
        .put(fetchEventFailure(anError.message))
        .dispatch(fetchEventRequest(eventTag))
        .run({ silenceTimeout: true })
    })
  })

  describe('and the api call fails', () => {
    it('should dispatch an action signaling the success of the action handling', () => {
      return expectSaga(eventSaga)
        .provide([[call([builderAPI, 'fetchAddressesByTag'], [eventTag]), eventContracts]])
        .put(fetchEventSuccess(eventTag, eventContracts))
        .dispatch(fetchEventRequest(eventTag))
        .run({ silenceTimeout: true })
    })
  })
})

describe('when handling the request for the items of tagged collections', () => {
  const tags = ['jollydays']
  const page = (ids: string[], total: number) => ({ data: ids.map(id => ({ id })), total })

  describe('and the builder lists collections under the tags', () => {
    it('should fetch every item of those collections, page by page', () => {
      const contractAddresses = ['0xabc', '0xdef']
      return expectSaga(eventSaga)
        .provide([
          [call([builderAPI, 'fetchAddressesByTag'], tags), ['0xABC', '0xdef']],
          [call([itemAPI, 'get'], { contractAddresses, first: 1000, skip: 0 }), page(['0xabc-0', '0xabc-1'], 1001)],
          [call([itemAPI, 'get'], { contractAddresses, first: 1000, skip: 1000 }), page(['0xdef-0'], 1001)]
        ])
        .put(fetchTaggedItemsSuccess(tags, ['0xabc-0', '0xabc-1', '0xdef-0']))
        .dispatch(fetchTaggedItemsRequest(tags))
        .run({ silenceTimeout: true })
    })
  })

  describe('and no collection carries the tags', () => {
    it('should settle with no items without asking for any', () => {
      return expectSaga(eventSaga)
        .provide([[call([builderAPI, 'fetchAddressesByTag'], tags), []]])
        .not.call.fn(itemAPI.get)
        .put(fetchTaggedItemsSuccess(tags, []))
        .dispatch(fetchTaggedItemsRequest(tags))
        .run({ silenceTimeout: true })
    })
  })

  describe('and the builder cannot be reached', () => {
    it('should dispatch the failure for those tags', () => {
      return expectSaga(eventSaga)
        .provide([[call([builderAPI, 'fetchAddressesByTag'], tags), Promise.reject(anError)]])
        .put(fetchTaggedItemsFailure(tags, anError.message))
        .dispatch(fetchTaggedItemsRequest(tags))
        .run({ silenceTimeout: true })
    })
  })
})

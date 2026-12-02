import { loadingReducer } from 'decentraland-dapps/dist/modules/loading/reducer'
import {
  fetchEventFailure,
  fetchEventRequest,
  fetchEventSuccess,
  fetchTaggedItemsFailure,
  fetchTaggedItemsRequest,
  fetchTaggedItemsSuccess
} from './actions'
import { eventReducer, INITIAL_STATE } from './reducer'

const anErrorMessage = 'An error'

const eventTag = 'MVMF22'
const eventAddresses = ['0x1', '0x2']

const requestActions = [fetchEventRequest(eventTag)]

requestActions.forEach(action => {
  describe(`when reducing the "${action.type}" action`, () => {
    it('should return a state with the loading set', () => {
      const initialState = {
        ...INITIAL_STATE,
        loading: []
      }

      expect(eventReducer(initialState, action)).toEqual({
        ...INITIAL_STATE,
        loading: loadingReducer(initialState.loading, action)
      })
    })
  })
})

const failureActions = [
  {
    request: fetchEventRequest(eventTag),
    failure: fetchEventFailure(anErrorMessage)
  }
]

failureActions.forEach(action => {
  describe(`when reducing the "${action.failure.type}" action`, () => {
    it('should return a state with the error set and the loading state cleared', () => {
      const initialState = {
        ...INITIAL_STATE,
        error: null,
        loading: loadingReducer([], action.request)
      }

      expect(eventReducer(initialState, action.failure)).toEqual({
        ...INITIAL_STATE,
        error: anErrorMessage,
        loading: []
      })
    })
  })
})

describe('when reducing the successful action of fetching an event addresses by tag', () => {
  const requestAction = fetchEventRequest(eventTag)
  const successAction = fetchEventSuccess(eventTag, eventAddresses)

  const initialState = {
    ...INITIAL_STATE,
    data: { event1: ['0x1', '0x2'] },
    loading: loadingReducer([], requestAction)
  }

  it('should return a state with the loaded events and the loading state cleared', () => {
    expect(eventReducer(initialState, successAction)).toEqual({
      ...INITIAL_STATE,
      loading: [],
      data: { ...initialState.data, [eventTag]: eventAddresses }
    })
  })
})

describe('when reducing the successful action of fetching the items of tagged collections', () => {
  const requestAction = fetchTaggedItemsRequest(['JollyDays'])
  const successAction = fetchTaggedItemsSuccess(['JollyDays'], ['0x1-0', '0x1-1'])

  it('should keep the item ids under the lowercased tags and clear the loading state', () => {
    expect(eventReducer({ ...INITIAL_STATE, loading: loadingReducer([], requestAction) }, successAction)).toEqual({
      ...INITIAL_STATE,
      loading: [],
      taggedItems: { jollydays: ['0x1-0', '0x1-1'] }
    })
  })
})

describe('when reducing the failure action of fetching the items of tagged collections', () => {
  const requestAction = fetchTaggedItemsRequest(['jollydays'])
  const failureAction = fetchTaggedItemsFailure(['jollydays'], anErrorMessage)

  it('should settle the tags with no items, so the event still opens with the ones it names', () => {
    expect(eventReducer({ ...INITIAL_STATE, loading: loadingReducer([], requestAction) }, failureAction)).toEqual({
      ...INITIAL_STATE,
      loading: [],
      error: anErrorMessage,
      taggedItems: { jollydays: [] }
    })
  })
})

import { loadingReducer, LoadingState } from 'decentraland-dapps/dist/modules/loading/reducer'
import {
  FetchEventFailureAction,
  FetchEventRequestAction,
  FetchEventSuccessAction,
  FetchTaggedItemsFailureAction,
  FetchTaggedItemsRequestAction,
  FetchTaggedItemsSuccessAction,
  FETCH_EVENT_FAILURE,
  FETCH_EVENT_REQUEST,
  FETCH_EVENT_SUCCESS,
  FETCH_TAGGED_ITEMS_FAILURE,
  FETCH_TAGGED_ITEMS_REQUEST,
  FETCH_TAGGED_ITEMS_SUCCESS
} from './actions'
import { taggedItemsKey } from './utils'

export type EventState = {
  data: Record<string, string[]>
  /** Item ids of the collections carrying a set of tags, keyed by `taggedItemsKey`. */
  taggedItems: Record<string, string[]>
  loading: LoadingState
  error: string | null
}

export const INITIAL_STATE: EventState = {
  data: {},
  taggedItems: {},
  loading: [],
  error: null
}

type EventReducerAction =
  | FetchEventRequestAction
  | FetchEventSuccessAction
  | FetchEventFailureAction
  | FetchTaggedItemsRequestAction
  | FetchTaggedItemsSuccessAction
  | FetchTaggedItemsFailureAction

export function eventReducer(state = INITIAL_STATE, action: EventReducerAction): EventState {
  switch (action.type) {
    case FETCH_TAGGED_ITEMS_REQUEST:
    case FETCH_EVENT_REQUEST: {
      return {
        ...state,
        loading: loadingReducer(state.loading, action)
      }
    }
    case FETCH_EVENT_SUCCESS: {
      const { eventTag, contracts } = action.payload
      return {
        ...state,
        loading: loadingReducer(state.loading, action),
        error: null,
        data: {
          ...state.data,
          [eventTag]: contracts
        }
      }
    }
    case FETCH_EVENT_FAILURE: {
      const { error } = action.payload
      return {
        ...state,
        loading: loadingReducer(state.loading, action),
        error
      }
    }
    case FETCH_TAGGED_ITEMS_SUCCESS: {
      const { tags, itemIds } = action.payload
      return {
        ...state,
        loading: loadingReducer(state.loading, action),
        taggedItems: { ...state.taggedItems, [taggedItemsKey(tags)]: itemIds }
      }
    }
    case FETCH_TAGGED_ITEMS_FAILURE: {
      const { tags } = action.payload
      // Settled as empty so the event still opens with the items it names itself rather than waiting forever.
      // The shared `error` belongs to the CMS campaign lookup, which nothing here would clear again.
      return {
        ...state,
        loading: loadingReducer(state.loading, action),
        taggedItems: { ...state.taggedItems, [taggedItemsKey(tags)]: [] }
      }
    }
    default:
      return state
  }
}

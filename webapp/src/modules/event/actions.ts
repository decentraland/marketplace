import { action } from 'typesafe-actions'

export const FETCH_EVENT_REQUEST = '[Request] Fetch event'
export const FETCH_EVENT_SUCCESS = '[Success] Fetch event'
export const FETCH_EVENT_FAILURE = '[Failure] Fetch event'

export const fetchEventRequest = (eventTag: string, additionalSearchTags: string[] = []) =>
  action(FETCH_EVENT_REQUEST, { eventTag, additionalSearchTags })
export const fetchEventSuccess = (eventTag: string, contracts: string[]) => action(FETCH_EVENT_SUCCESS, { eventTag, contracts })
export const fetchEventFailure = (error: string) => action(FETCH_EVENT_FAILURE, { error })

export type FetchEventRequestAction = ReturnType<typeof fetchEventRequest>
export type FetchEventSuccessAction = ReturnType<typeof fetchEventSuccess>
export type FetchEventFailureAction = ReturnType<typeof fetchEventFailure>

export const FETCH_TAGGED_ITEMS_REQUEST = '[Request] Fetch tagged items'
export const FETCH_TAGGED_ITEMS_SUCCESS = '[Success] Fetch tagged items'
export const FETCH_TAGGED_ITEMS_FAILURE = '[Failure] Fetch tagged items'

export const fetchTaggedItemsRequest = (tags: string[]) => action(FETCH_TAGGED_ITEMS_REQUEST, { tags })
export const fetchTaggedItemsSuccess = (tags: string[], itemIds: string[]) => action(FETCH_TAGGED_ITEMS_SUCCESS, { tags, itemIds })
export const fetchTaggedItemsFailure = (tags: string[], error: string) => action(FETCH_TAGGED_ITEMS_FAILURE, { tags, error })

export type FetchTaggedItemsRequestAction = ReturnType<typeof fetchTaggedItemsRequest>
export type FetchTaggedItemsSuccessAction = ReturnType<typeof fetchTaggedItemsSuccess>
export type FetchTaggedItemsFailureAction = ReturnType<typeof fetchTaggedItemsFailure>

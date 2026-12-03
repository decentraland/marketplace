import { createSelector } from 'reselect'
import { isLoadingType } from 'decentraland-dapps/dist/modules/loading/selectors'
import { ThemeEvent } from '../features/campaignEvent'
import { getCampaignThemeEvent } from '../features/selectors'
import { RootState } from '../reducer'
import { FETCH_EVENT_REQUEST, FETCH_TAGGED_ITEMS_REQUEST } from './actions'
import { taggedItemsKey } from './utils'

export const getState = (state: RootState) => state.event
export const getData = (state: RootState) => getState(state).data
export const getTaggedItems = (state: RootState) => getState(state).taggedItems
export const getLoading = (state: RootState) => getState(state).loading
export const getError = (state: RootState) => getState(state).error

export const isFetchingEvent = (state: RootState) => isLoadingType(getLoading(state), FETCH_EVENT_REQUEST)
export const isFetchingTaggedItems = (state: RootState) => isLoadingType(getLoading(state), FETCH_TAGGED_ITEMS_REQUEST)

/** Whether the collections a theme event takes in by tag have been looked up, or it takes none. */
export const isThemeEventSettled = (state: RootState): boolean => {
  const event = getCampaignThemeEvent(state)
  return !event || event.tags.length === 0 || taggedItemsKey(event.tags) in getTaggedItems(state)
}

/** Every item of the running theme event: the ones it names, then the ones in collections tagged into it. */
export const getThemeEventItems = createSelector<RootState, ThemeEvent | null, Record<string, string[]>, string[]>(
  getCampaignThemeEvent,
  getTaggedItems,
  (event, taggedItems) => {
    if (!event) return []
    const tagged = event.tags.length > 0 ? taggedItems[taggedItemsKey(event.tags)] ?? [] : []
    return [...new Set([...event.items, ...tagged])]
  }
)

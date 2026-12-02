import React, { useCallback } from 'react'
import { useSelector, useDispatch } from 'react-redux'
import { getAdditionalTags, getItemIds, getMainTag } from 'decentraland-dapps/dist/modules/campaign/selectors'
import { fetchEventRequest, fetchTaggedItemsRequest } from '../../../modules/event/actions'
import {
  getData as getContracts,
  getThemeEventItems,
  isFetchingEvent,
  isFetchingTaggedItems,
  isThemeEventSettled
} from '../../../modules/event/selectors'
import { getCampaignThemeEvent, getIsCampaignBrowserEnabled } from '../../../modules/features/selectors'
import { useGetBrowseOptions } from '../../../modules/routing/hooks'
import CampaignBrowserPage from './CampaignBrowserPage'

export const CampaignBrowserPageContainer: React.FC = () => {
  const dispatch = useDispatch()
  const { vendor, assetType, section, isFullscreen } = useGetBrowseOptions()
  const contracts = useSelector(getContracts)
  const campaignTag = useSelector(getMainTag)
  const campaignItemIds = useSelector(getItemIds)
  const isCampaignBrowserEnabled = useSelector(getIsCampaignBrowserEnabled)
  const additionalCampaignTags = useSelector(getAdditionalTags)
  const isFetchingEventState = useSelector(isFetchingEvent)
  const themeEvent = useSelector(getCampaignThemeEvent)
  const themeEventItems = useSelector(getThemeEventItems)
  const themeEventSettled = useSelector(isThemeEventSettled)
  const fetchingTaggedItems = useSelector(isFetchingTaggedItems)

  const handleOnFetchEventContracts: ActionFunction<typeof fetchEventRequest> = useCallback(
    (eventTag, additionalSearchTags = []) => dispatch(fetchEventRequest(eventTag, additionalSearchTags)),
    [dispatch]
  )
  const handleOnFetchTaggedItems: ActionFunction<typeof fetchTaggedItemsRequest> = useCallback(
    tags => dispatch(fetchTaggedItemsRequest(tags)),
    [dispatch]
  )

  return (
    <CampaignBrowserPage
      vendor={vendor}
      assetType={assetType}
      section={section}
      isFullscreen={isFullscreen}
      contracts={contracts}
      campaignTag={campaignTag}
      campaignItemIds={campaignItemIds}
      isCampaignBrowserEnabled={isCampaignBrowserEnabled}
      additionalCampaignTags={additionalCampaignTags}
      isFetchingEvent={isFetchingEventState}
      onFetchEventContracts={handleOnFetchEventContracts}
      themeEvent={themeEvent}
      themeEventItems={themeEventItems}
      isThemeEventSettled={themeEventSettled}
      isFetchingTaggedItems={fetchingTaggedItems}
      onFetchTaggedItems={handleOnFetchTaggedItems}
    />
  )
}

export default CampaignBrowserPageContainer

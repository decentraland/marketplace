import React, { useEffect, useMemo, useState } from 'react'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { AssetType } from '../../../modules/asset/types'
import { isInThemeEvent } from '../../../modules/features/campaignEvent'
import { locations } from '../../../modules/routing/locations'
import { SortBy } from '../../../modules/routing/types'
import { VendorName } from '../../../modules/vendor'
import * as decentraland from '../../../modules/vendor/decentraland'
import { builderAPI } from '../../../modules/vendor/decentraland/builder/api'
import IconBadge from '../../AssetPage/LinkedIconBadge'
import { Props } from './CampaignBadge.types'

const CampaignBadge = ({ contract, itemId, isCampaignBrowserEnabled, campaignTag, themeEvent }: Props) => {
  const [showBadge, setShowBadge] = useState(false)
  const [contracts, setContracts] = useState<string[]>()

  const href = useMemo(() => {
    return locations.campaign({
      section: decentraland.Section.WEARABLES,
      vendor: VendorName.DECENTRALAND,
      page: 1,
      sortBy: SortBy.RECENTLY_LISTED,
      onlyOnSale: true,
      assetType: AssetType.ITEM,
      // A bundled event selects by item, and a collection filter would narrow it to that collection alone.
      contracts: themeEvent ? undefined : contracts
    })
  }, [contracts, themeEvent])

  useEffect(() => {
    void (async () => {
      try {
        if (isCampaignBrowserEnabled && campaignTag && !themeEvent) {
          const addresses = await builderAPI.fetchAddressesByTag([campaignTag])
          setContracts(addresses)
          setShowBadge(addresses.includes(contract))
        }
      } catch (error) {
        console.error(error)
      }
    })()
  }, [contract, isCampaignBrowserEnabled, campaignTag, themeEvent])

  // Kept apart from `contracts`, which would narrow the badge's link to the tagged collections alone.
  const [themeTaggedContracts, setThemeTaggedContracts] = useState<string[]>([])
  const isNamedInThemeEvent = Boolean(themeEvent && itemId && isInThemeEvent(themeEvent, contract, itemId))

  useEffect(() => {
    setThemeTaggedContracts([])
    if (!themeEvent || !itemId || isNamedInThemeEvent || themeEvent.tags.length === 0) return
    let cancelled = false
    void (async () => {
      try {
        const addresses = await builderAPI.fetchAddressesByTag(themeEvent.tags)
        if (!cancelled) setThemeTaggedContracts(addresses)
      } catch (error) {
        console.error(error)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [themeEvent, itemId, isNamedInThemeEvent])

  if (themeEvent) {
    return itemId && isInThemeEvent(themeEvent, contract, itemId, themeTaggedContracts) ? (
      <IconBadge text={t(themeEvent.labelKey)} icon="sparkles" href={href} />
    ) : null
  }

  return showBadge && campaignTag ? <IconBadge text={campaignTag} icon="sparkles" href={href} /> : null
}

export default React.memo(CampaignBadge)

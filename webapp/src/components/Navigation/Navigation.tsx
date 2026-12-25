import React from 'react'
import { Link } from 'react-router-dom'
import classNames from 'classnames'
import { getAnalytics } from 'decentraland-dapps/dist/modules/analytics/utils'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Button, Icon, Mobile, Tabs, useMobileMediaQuery } from 'decentraland-ui'
import activityIcon from '../../images/icon-activity.svg'
import { AssetType } from '../../modules/asset/types'
import { useIsIAP } from '../../modules/iap/useIAP'
import { locations } from '../../modules/routing/locations'
import { SortBy } from '../../modules/routing/types'
import { VendorName } from '../../modules/vendor'
import { Section } from '../../modules/vendor/decentraland'
import * as decentraland from '../../modules/vendor/decentraland'
import * as events from '../../utils/events'
import { AssetStatusFilter } from '../../utils/filters'
import HolidayLights from '../HolidayLights'
import { NavigationTab, Props } from './Navigation.types'
import './Navigation.css'

const Navigation = (props: Props) => {
  const {
    activeTab,
    isFullscreen,
    campaignTab,
    campaignTheme,
    isCampaignBrowserEnabled,
    isConnected,
    onOpenBuyManaWithFiatModal,
    onClearFilters
  } = props
  const analytics = getAnalytics()
  const isMobile = useMobileMediaQuery()
  const isIAP = useIsIAP()

  const handleOpenBuyManaWithFiatModal = () => {
    analytics?.track(events.OPEN_BUY_MANA_MODAL)
    onOpenBuyManaWithFiatModal()
  }

  const browseDefaultOptions = {
    section: decentraland.Section.WEARABLES,
    vendor: VendorName.DECENTRALAND,
    page: 1,
    sortBy: SortBy.NEWEST,
    status: AssetStatusFilter.ON_SALE
  }

  return (
    <div className="Navigation">
      <Tabs isFullscreen={isFullscreen}>
        <Tabs.Left>
          {!isIAP && (
            <Link to={locations.root()}>
              <Tabs.Tab active={activeTab === NavigationTab.OVERVIEW}>{t('navigation.overview')}</Tabs.Tab>
            </Link>
          )}
          {!isIAP && isCampaignBrowserEnabled && campaignTab ? (
            <Link
              to={locations.campaign({
                section: decentraland.Section.WEARABLES,
                vendor: VendorName.DECENTRALAND,
                page: 1,
                sortBy: SortBy.RECENTLY_LISTED,
                onlyOnSale: true,
                assetType: AssetType.ITEM
              })}
            >
              <Tabs.Tab active={activeTab === NavigationTab.CAMPAIGN_BROWSER}>
                <div
                  className={classNames('campaign-tab', {
                    'campaign-tab-animation': true
                  })}
                >
                  <span>{campaignTab}</span>
                </div>
              </Tabs.Tab>
            </Link>
          ) : null}
          <Link to={locations.browse(browseDefaultOptions)} onClick={onClearFilters}>
            <Tabs.Tab active={activeTab === NavigationTab.COLLECTIBLES}>{t('navigation.collectibles')}</Tabs.Tab>
          </Link>
          {!isIAP && (
            <>
              <Link to={locations.lands({ section: Section.LAND, assetType: AssetType.NFT, isMap: false })}>
                <Tabs.Tab active={activeTab === NavigationTab.LANDS}>{t('navigation.land')}</Tabs.Tab>
              </Link>
              <Link to={locations.names({ section: Section.ENS, vendor: VendorName.DECENTRALAND, page: 1, sortBy: SortBy.NEWEST })}>
                <Tabs.Tab active={activeTab === NavigationTab.NAMES}>{t('navigation.names')}</Tabs.Tab>
              </Link>
              <Link to={locations.defaultCurrentAccount()}>
                <Tabs.Tab active={activeTab === NavigationTab.MY_STORE}>{t('navigation.my_assets')}</Tabs.Tab>
              </Link>
              <Mobile>
                <Link to={locations.activity()}>
                  <Tabs.Tab active={activeTab === NavigationTab.ACTIVITY}>{t('navigation.activity')}</Tabs.Tab>
                </Link>
              </Mobile>
            </>
          )}
        </Tabs.Left>
        {!isMobile && !isIAP ? (
          <Tabs.Right>
            {/* The shop reaches its lists through a heart rather than a labelled tab, and places it
                BEFORE the CTA so the button stays the last thing in the bar. The label stays as the
                accessible name, so the control is still announced as "My Lists" to a screen reader. */}
            <Link to={locations.lists()} className="my-lists-heart" aria-label={t('navigation.my_lists')} title={t('navigation.my_lists')}>
              <Icon name={activeTab === NavigationTab.MY_LISTS ? 'heart' : 'heart outline'} fitted />
            </Link>
            {/* Beside the heart, as in the shop. */}
            {isConnected ? (
              <Link
                to={locations.activity()}
                className="activity-link"
                aria-label={t('navigation.activity')}
                title={t('navigation.activity')}
                aria-current={activeTab === NavigationTab.ACTIVITY ? 'page' : undefined}
                data-testid="navigation-activity"
              >
                <img src={activityIcon} alt="" aria-hidden />
              </Link>
            ) : null}
            <Button inverted onClick={handleOpenBuyManaWithFiatModal} size="small">
              {t('navigation.buy_mana_with_fiat')}
            </Button>
          </Tabs.Right>
        ) : null}
      </Tabs>
      {/* Hung from the bar rather than from the page, so it always runs along the bar's bottom edge. */}
      {campaignTheme === 'holidays' ? <HolidayLights /> : null}
    </div>
  )
}

export default React.memo(Navigation)

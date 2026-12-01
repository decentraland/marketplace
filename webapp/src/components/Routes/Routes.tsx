import { useCallback, useEffect } from 'react'
import { Switch, Route, Redirect, RouteComponentProps, useLocation } from 'react-router-dom'
import { EnhancedIntercom } from 'decentraland-dapps/dist/containers/EnhancedIntercom'
import useManaFiatGatewayPurchase from 'decentraland-dapps/dist/hooks/useManaFiatGatewayPurchase'
import { usePageTracking } from 'decentraland-dapps/dist/hooks/usePageTracking'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Center, Page } from 'decentraland-ui'
import { config } from '../../config'
import { AssetType } from '../../modules/asset/types'
import { locations } from '../../modules/routing/locations'
import { AccountPage } from '../AccountPage'
import { ActivityPage } from '../ActivityPage'
import { AssetPage } from '../AssetPage'
import { BidPage } from '../BidPage'
import { BrowsePage } from '../BrowsePage'
import { StatusPage } from '../BuyPage/StatusPage'
import { CampaignBrowserPage } from '../Campaign/CampaignBrowserPage'
import { CancelSalePage } from '../CancelSalePage'
import { CollectionPage } from '../CollectionPage'
import { HomePage } from '../HomePage'
import { LandsPage } from '../LandsPage'
import { LegacyNFTPage } from '../LegacyNFTPage'
import { ListPage } from '../ListPage'
import { ListsPage } from '../ListsPage'
import { ManageAssetPage } from '../ManageAssetPage'
import { NamesPage } from '../NamesPage'
import { ClaimNamePage } from '../NamesPage/ClaimNamePage'
import { PageLayout } from '../PageLayout'
import { ProtectedRoute } from '../ProtectedRoute'
import { SellPage } from '../SellPage'
import { SettingsPage } from '../SettingsPage'
import { SignInPage } from '../SignInPage'
import Snowfall from '../Snowfall'
import { SuccessPage } from '../SuccessPage'
import { TransferPage } from '../TransferPage'
import { useCampaignThemeAttribute } from './hooks'
import { Props } from './Routes.types'

const Routes = ({ inMaintenance, campaignTheme, onLocationChanged }: Props) => {
  usePageTracking()
  useManaFiatGatewayPurchase()
  useCampaignThemeAttribute(campaignTheme)
  const location = useLocation()

  useEffect(() => {
    onLocationChanged()
  }, [location])

  const APP_ID = config.get('INTERCOM_APP_ID')
  const renderItemAssetPage = useCallback(() => <AssetPage type={AssetType.ITEM} />, [])

  const renderNFTAssetPage = useCallback(() => <AssetPage type={AssetType.NFT} />, [])

  if (inMaintenance) {
    return (
      <PageLayout hideNavigation>
        <Page>
          <Center>🚧 {t('maintainance.notice')} 🚧</Center>
        </Page>
      </PageLayout>
    )
  }

  return (
    <>
      <Switch>
        <Route exact path={locations.lands()} component={LandsPage} />
        <Route exact path={locations.claimName()} component={ClaimNamePage} />
        <Route exact path={locations.names()} component={NamesPage} />
        <Route exact path={locations.browse()} component={BrowsePage} />
        <Route path={locations.campaign()} component={CampaignBrowserPage} />
        <Route exact path={locations.currentAccount()} component={AccountPage} />
        <Route exact path={locations.account()} component={AccountPage} />
        <ProtectedRoute exact path={locations.lists()} component={ListsPage} />
        <Route exact path={locations.list()} component={ListPage} />
        <Route exact path={locations.signIn()} component={SignInPage} />
        <ProtectedRoute exact path={locations.sell()} component={SellPage} />
        <ProtectedRoute exact path={locations.bid()} render={props => <BidPage {...props} type={AssetType.NFT} />} />
        <ProtectedRoute exact path={locations.bidItem()} render={props => <BidPage {...props} type={AssetType.ITEM} />} />
        <ProtectedRoute exact path={locations.cancel()} component={CancelSalePage} />
        <ProtectedRoute exact path={locations.transfer()} component={TransferPage} />
        <Route exact path={locations.collection()} component={CollectionPage} />
        <ProtectedRoute exact path={locations.manage()} component={ManageAssetPage} />
        <Route
          exact
          path={locations.buyStatusPage(AssetType.NFT)}
          component={(props: RouteComponentProps) => <StatusPage {...props} type={AssetType.NFT} />}
        />
        <Route
          exact
          path={locations.buyStatusPage(AssetType.ITEM)}
          component={(props: RouteComponentProps) => <StatusPage {...props} type={AssetType.ITEM} />}
        />
        <Route exact path={locations.nft()} component={renderNFTAssetPage} />
        <Route exact path={locations.item()} component={renderItemAssetPage} />
        <ProtectedRoute exact path={locations.settings()} component={SettingsPage} />
        <ProtectedRoute exact path={locations.activity()} component={ActivityPage} />
        <Route exact path={locations.root()} component={HomePage} />
        <Route exact path={locations.parcel()} component={LegacyNFTPage} />
        <Route exact path={locations.estate()} component={LegacyNFTPage} />
        <Route exact path={locations.success()} component={SuccessPage} />
        <Redirect from="/browse" to={locations.browse() + window.location.search} push />
        <Redirect to={locations.root()} />
      </Switch>
      {APP_ID ? <EnhancedIntercom appId={APP_ID} settings={{ alignment: 'right' }} /> : null}
      {campaignTheme === 'holidays' ? (
        <>
          <Snowfall depth="back" />
          <Snowfall depth="front" />
        </>
      ) : null}
    </>
  )
}

export default Routes

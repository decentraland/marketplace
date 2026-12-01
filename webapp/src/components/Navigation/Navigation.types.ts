import { openBuyManaWithFiatModalRequest } from 'decentraland-dapps/dist/modules/gateway/actions'
import { CampaignTheme } from '../../modules/features/campaignTheme'
import { clearFilters } from '../../modules/routing/actions'

export enum NavigationTab {
  OVERVIEW = 'overview',
  CAMPAIGN_BROWSER = 'campaign-browser',
  LANDS = 'lands',
  NAMES = 'names',
  BROWSE = 'browse',
  COLLECTIBLES = 'collectibles',
  MY_STORE = 'my_store',
  MY_LISTS = 'my_lists',
  ACTIVITY = 'activity'
}

export type Props = {
  isCampaignBrowserEnabled: boolean
  isConnected: boolean
  activeTab?: NavigationTab
  isFullscreen?: boolean
  campaignTab?: string
  /** The seasonal skin, for the decorations the bar itself carries. */
  campaignTheme?: CampaignTheme | null
  onOpenBuyManaWithFiatModal: ActionFunction<typeof openBuyManaWithFiatModalRequest>
  onClearFilters: ActionFunction<typeof clearFilters>
}

export type ContainerProps = Pick<Props, 'activeTab'>

import { ThemeEvent } from '../../../modules/features/campaignEvent'

export type Props = {
  isCampaignBrowserEnabled: boolean
  campaignTag?: string
  /** The event the running theme ships in the bundle. While there is one, the CMS campaign is ignored. */
  themeEvent: ThemeEvent | null
  contract: string
  /** The item within the collection, which a bundled event needs because it names items one by one. */
  itemId?: string | null
}

export type MapStateProps = Pick<Props, 'isCampaignBrowserEnabled' | 'campaignTag' | 'themeEvent'>

import { ThemeEvent } from '../../../modules/features/campaignEvent'
import { CampaignTheme } from '../../../modules/features/campaignTheme'

export type Props = {
  /** The admin entry field this banner stands in for, which is also where the click is reported from. */
  slot: string
  theme: CampaignTheme
  event: ThemeEvent
}

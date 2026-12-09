import type { Network } from '@dcl/schemas'
import type { ButtonProps } from 'decentraland-ui/dist/components/Button/Button'
import { Asset } from '../../../../../modules/asset/types'

export type Props = ButtonProps & {
  asset: Asset
  isFree?: boolean
  useCredits?: boolean
  /** Network of the MANA the click spends. Defaults to Polygon, the network most buys settle on. */
  network?: Network
}

import React, { ReactNode } from 'react'
import classNames from 'classnames'
import { Order } from '@dcl/schemas'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Icon } from 'decentraland-ui'
import { ListingAuthorizationStatus } from '../../modules/order/authorization'
import { useListingAuthorization } from '../../modules/order/hooks'
// Same look as the estate upgrade warning, which this sits next to on the asset page.
import styles from '../EstateUpgradeWarning/EstateUpgradeWarning.module.css'

type Props = {
  order: Order | null | undefined
  // The lister reads "you removed" instead of "the seller removed".
  isOwnListing?: boolean
  className?: string
  // Rendered only while the listing is not known to be unbuyable, so a purchase action placed here disappears
  // once the seller's permission is confirmed gone.
  children?: ReactNode
}

const ListingAuthorizationGate = ({ order, isOwnListing = false, className, children }: Props) => {
  const status = useListingAuthorization(order)

  if (status !== ListingAuthorizationStatus.REVOKED) {
    return <>{children}</>
  }

  return (
    <div className={classNames(styles.warning, className)} role="alert" data-testid="listing-authorization-warning">
      <Icon name="exclamation triangle" className={styles.icon} />
      <span className={styles.message}>{t(isOwnListing ? 'listing_authorization.owner' : 'listing_authorization.visitor')}</span>
    </div>
  )
}

export default React.memo(ListingAuthorizationGate)

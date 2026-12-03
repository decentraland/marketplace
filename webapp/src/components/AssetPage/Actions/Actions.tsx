import { memo } from 'react'
import { Link } from 'react-router-dom'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Button } from 'decentraland-ui'
import { builderUrl } from '../../../lib/environment'
import { isStolenNFT } from '../../../lib/stolenNfts'
import { isOwnedBy } from '../../../modules/asset/utils'
import { useGetCurrentOrder } from '../../../modules/order/hooks'
import { locations } from '../../../modules/routing/locations'
import { VendorFactory } from '../../../modules/vendor'
import ListingAuthorizationGate from '../../ListingAuthorizationGate'
import { BuyWithCryptoButton } from '../SaleActionBox/BuyNFTButtons/BuyWithCryptoButton'
import { Props } from './Actions.types'
import styles from './Actions.module.css'

const Actions = (props: Props) => {
  const { wallet, nft, bids, onLeavingSite, onBuyWithCrypto } = props
  const { contractAddress, tokenId, data } = nft

  const order = useGetCurrentOrder()

  const { bidService, orderService } = VendorFactory.build(nft.vendor)
  const isBiddable = bidService !== undefined

  const isOwner = isOwnedBy(nft, wallet)
  const isENSName = !!data.ens

  const canSell = orderService.canSell()
  const isStolen = isStolenNFT(nft)
  const canBid = !isOwner && isBiddable && !isStolen && (!wallet || !bids.some(bid => bid.bidder === wallet.address))

  return (
    <div className={styles.container}>
      {order ? (
        isOwner && canSell ? (
          <>
            <ListingAuthorizationGate order={order} isOwnListing />
            <Button as={Link} to={locations.sell(contractAddress, tokenId)} primary fluid>
              {t('asset_page.actions.update')}
            </Button>
            <Button as={Link} to={locations.cancel(contractAddress, tokenId)} fluid>
              {t('asset_page.actions.cancel_sale')}
            </Button>
          </>
        ) : !isOwner ? (
          <>
            {!isStolen ? (
              <ListingAuthorizationGate order={order}>
                <BuyWithCryptoButton asset={nft} onClick={() => onBuyWithCrypto(order)} />
              </ListingAuthorizationGate>
            ) : null}
            {canBid ? (
              <Button as={Link} to={locations.bid(contractAddress, tokenId)} fluid>
                {t('asset_page.actions.bid')}
              </Button>
            ) : null}
          </>
        ) : (
          <Button onClick={() => onLeavingSite(nft)} primary fluid>
            {t('asset_page.actions.see_listing')}
          </Button>
        )
      ) : isOwner && canSell ? (
        <Button as={Link} to={locations.sell(contractAddress, tokenId)} primary fluid>
          {t('asset_page.actions.sell')}
        </Button>
      ) : isOwner && !canSell ? (
        <Button onClick={() => onLeavingSite(nft)} primary fluid>
          {t('asset_page.actions.sell')}
        </Button>
      ) : canBid ? (
        <Button as={Link} to={locations.bid(contractAddress, tokenId)} primary fluid>
          {t('asset_page.actions.bid')}
        </Button>
      ) : null}
      {isOwner && !order ? (
        <Button as={Link} to={locations.transfer(contractAddress, tokenId)} fluid>
          {t('asset_page.actions.transfer')}
        </Button>
      ) : null}
      {isOwner && isENSName && (
        <Button as="a" href={`${builderUrl}/names/${data.ens?.subdomain || ''}`} fluid>
          {t('asset_page.actions.manage')}
        </Button>
      )}
    </div>
  )
}

export default memo(Actions)

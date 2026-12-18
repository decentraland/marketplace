import React from 'react'
import { Link } from 'react-router-dom'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Badge, Button, Icon, InfoTooltip, Mobile, NotMobile, Popup, Table } from 'decentraland-ui'
import { isEstateListingAffectedByUpgrade } from '../../../lib/estateUpgrade'
import { getIsLegacyOrderExpired, isLegacyOrder } from '../../../lib/orders'
import { isNFT } from '../../../modules/asset/utils'
import { locations } from '../../../modules/routing/locations'
import { LEGACY_MARKETPLACE_MAINNET_CONTRACT, Section } from '../../../modules/vendor/decentraland'
import EstateUpgradeWarning from '../../EstateUpgradeWarning'
import { ListingPrice } from '../../ListingPrice'
import AssetCell from '../AssetCell'
import { PreviousListing } from './PreviousListing'
import { Props } from './OnSaleListElement.types'
import './OnSaleListElement.css'

const OnSaleListElement = ({ nft, item, order, isAuthorized, authorization, onRevoke, wallet, showPreviousListing }: Props) => {
  const owner = wallet?.address.toLowerCase()
  const category = item?.category || nft!.category
  const isAffectedByEstateUpgrade = !!nft && isNFT(nft) && isEstateListingAffectedByUpgrade(nft, order?.createdAt)

  const cancelOrSellOptions = {
    redirectTo: locations.currentAccount({
      section: Section.ON_SALE
    })
  }

  return (
    <>
      <Mobile>
        <div className="mobile-row">
          <AssetCell asset={item || nft!} />
          <ListingPrice
            price={item?.price || order!.price}
            network={item?.network || nft!.network}
            tradeId={item?.tradeId || order?.tradeId}
            showTooltip
            inline
          />
        </div>
        {isAffectedByEstateUpgrade ? <EstateUpgradeWarning nft={nft} isOwnListing listingCreatedAt={order?.createdAt} /> : null}
      </Mobile>
      <NotMobile>
        <Table.Row>
          <Table.Cell>
            <div className="nameCell">
              <AssetCell asset={item || nft!} />
              {order && isLegacyOrder(order) ? (
                <Popup
                  content={
                    getIsLegacyOrderExpired(order.expiresAt)
                      ? t('asset_page.actions.legacy_order_expired_warning')
                      : t('asset_page.actions.legacy_order_not_expired_warning')
                  }
                  position="top center"
                  trigger={
                    <div className="warningExpiration">
                      <Icon name="exclamation triangle" className={'warningExpiration'} /> {t('global.action_required')}
                    </div>
                  }
                  on="hover"
                />
              ) : null}
              {isAffectedByEstateUpgrade && nft ? (
                <div className="warningExpiration">
                  <Icon name="exclamation triangle" className={'warningExpiration'} />{' '}
                  <Link to={locations.sell(nft.contractAddress, nft.tokenId, cancelOrSellOptions)}>
                    {t('estate_upgrade_warning.update_listing')}
                  </Link>
                </div>
              ) : null}
              {nft && isNFT(nft) && nft?.owner !== wallet?.address && (
                <div className="needsAttentionBadge">
                  <Badge color="red">
                    <span className="needsAttentionText">{t('on_sale_list.needs_attention')}</span>
                    <InfoTooltip content={t('on_sale_list.needs_attention_description')} />
                  </Badge>
                </div>
              )}
            </div>
          </Table.Cell>
          <Table.Cell>{t(`global.${category}`)}</Table.Cell>
          <Table.Cell>{t(`global.${item ? 'primary' : 'secondary'}`)}</Table.Cell>
          <Table.Cell>
            <ListingPrice
              price={item?.price || order!.price}
              network={item?.network || nft!.network}
              tradeId={item?.tradeId || order?.tradeId}
              showTooltip
              inline
            />
          </Table.Cell>
          <Table.Cell>
            {order?.marketplaceAddress === LEGACY_MARKETPLACE_MAINNET_CONTRACT && isAuthorized && authorization ? (
              <Button onClick={() => authorization && onRevoke?.(authorization)} primary>
                {t('account_page.revoke')}
              </Button>
            ) : order && nft && isLegacyOrder(order) ? (
              getIsLegacyOrderExpired(order.expiresAt) ? (
                <Button as={Link} to={locations.cancel(nft.contractAddress, nft.tokenId, cancelOrSellOptions)} primary>
                  {t('asset_page.actions.terminate_listing')}
                </Button>
              ) : (
                <Button as={Link} to={locations.sell(nft.contractAddress, nft.tokenId, cancelOrSellOptions)} inverted fluid>
                  {t('asset_page.actions.update_sale')}
                </Button>
              )
            ) : nft && isNFT(nft) && nft?.owner !== wallet?.address ? (
              <Button as={Link} to={locations.cancel(nft.contractAddress, nft.tokenId, cancelOrSellOptions)} inverted fluid>
                {t('asset_page.actions.cancel_sale')}
              </Button>
            ) : null}
          </Table.Cell>
        </Table.Row>
      </NotMobile>
      {showPreviousListing &&
        owner &&
        nft &&
        order &&
        nft.owner.toLowerCase() === owner &&
        order.owner.toLowerCase() === owner &&
        nft.chainId === order.chainId &&
        nft.contractAddress.toLowerCase() === order.contractAddress.toLowerCase() &&
        nft.tokenId === order.tokenId && (
          <PreviousListing
            key={`${nft.chainId}:${nft.contractAddress}:${nft.tokenId}:${owner}:${order.id}`}
            nft={nft}
            owner={owner}
            current={order}
          />
        )}
    </>
  )
}

export default React.memo(OnSaleListElement)

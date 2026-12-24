import React from 'react'
import { Link } from 'react-router-dom'
import { Network, Rarity } from '@dcl/schemas'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Button, Icon, Popup } from 'decentraland-ui'
import infoIcon from '../../images/infoIcon.png'
import mintingIcon from '../../images/minting.png'
import { locations } from '../../modules/routing/locations'
import { PriceDenomination } from '../../modules/trade/denomination'
import { useTradePricing } from '../../modules/trade/hooks'
import { formatWeiToAssetCard } from '../AssetCard/utils'
import Mana from '../Mana/Mana'
import { ManaToFiat } from '../ManaToFiat'
import { PeggedManaPrice } from '../PeggedManaPrice'
import { AvailableForMintPopupType } from './AssetImage.types'
import './AssetImage.css'

const AvailableForMintPopup = ({ price, tradeId, stock, rarity, contractAddress, itemId, network }: AvailableForMintPopupType) => {
  const { denomination, marketplaceAddress } = useTradePricing(tradeId)
  const isUSDPegged = denomination === PriceDenomination.USD_PEGGED

  return (
    <div className="AvailableForMintPopup">
      <div className="popupPreview">
        <img src={mintingIcon} alt="mint" className="mintIcon" />
        <span className="previewText">
          <span className="title">{t('asset_page.available_for_mint_popup.available_for_mint')}</span>
          <br />
          {t('asset_page.available_for_mint_popup.buy_directly')}
        </span>
        <Button inverted as={Link} to={locations.item(contractAddress, itemId)} className="goToItemButton">
          <Icon name="chevron right" className="goToItem" />
        </Button>
      </div>
      <div className="popupExtraInformation">
        <div className="extraInfoContainer">
          <span className="informationTitle">
            {t('best_buying_option.minting.price').toUpperCase()}&nbsp;
            <Popup
              content={
                network === Network.MATIC ? t('best_buying_option.minting.polygon_mana') : t('best_buying_option.minting.ethereum_mana')
              }
              position="top center"
              trigger={<img src={infoIcon} alt="info" className="informationTooltip" />}
              on="hover"
            />
          </span>
          <div className="containerRow">
            <div className="informationBold">
              {isUSDPegged ? (
                <PeggedManaPrice
                  usdWei={price}
                  network={network}
                  marketplaceAddress={marketplaceAddress}
                  size="large"
                  manaClassName="informationBold"
                />
              ) : (
                <Mana withTooltip size="large" network={network} className="informationBold">
                  {formatWeiToAssetCard(price)}
                </Mana>
              )}
            </div>
            {!isUSDPegged && +price > 0 && (
              <div className="informationText">
                {'('}
                <ManaToFiat mana={price} />
                {')'}
              </div>
            )}
          </div>
        </div>
        <div className="extraInfoContainer">
          <span className="informationTitle">{t('best_buying_option.minting.stock').toUpperCase()}</span>
          <span className="stockText">
            {stock.toLocaleString()}/ {Rarity.getMaxSupply(rarity).toLocaleString()}
          </span>
        </div>
      </div>
    </div>
  )
}

export default React.memo(AvailableForMintPopup)

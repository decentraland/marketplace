import { memo, useCallback, useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { useHistory, useLocation } from 'react-router-dom'
import { Network, Order } from '@dcl/schemas'
import { getAnalytics } from 'decentraland-dapps/dist/modules/analytics/utils'
import { CreditsResponse } from 'decentraland-dapps/dist/modules/credits/types'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Button, Loader } from 'decentraland-ui'
import { config } from '../../../../config'
import { Asset } from '../../../../modules/asset/types'
import { isNFT } from '../../../../modules/asset/utils'
import { useIsIAP } from '../../../../modules/iap/useIAP'
import { ListingAuthorizationStatus, fetchListingAuthorization } from '../../../../modules/order/authorization'
import { useListingAuthorization } from '../../../../modules/order/hooks'
import { getBasename } from '../../../../modules/routing/basename'
import { locations } from '../../../../modules/routing/locations'
import { useCheckoutPriceInMana } from '../../../../modules/trade/hooks'
import { getTransakPurchase, isTransakSupported } from '../../../../modules/transak/utils'
import * as events from '../../../../utils/events'
import { AssetProvider } from '../../../AssetProvider'
import ListingAuthorizationGate from '../../../ListingAuthorizationGate'
import { BuyWithCardButton } from './BuyWithCardButton'
import { BuyWithCryptoButton } from './BuyWithCryptoButton'
import { Props } from './BuyNFTButtons.types'
import styles from './BuyNFTButtons.module.css'

// A `buyWithCrypto=true` deep link opens the checkout on arrival. It runs from an effect
// rather than during render, and exactly once per mount: the previous call sat in the render
// body, so it re-dispatched on every render, and it called the dispatch prop directly, which
// dropped the credits selection that `handleBuyWithCrypto` carries.
const AutoOpenCheckout = ({
  asset,
  order,
  onOpen
}: {
  asset: Asset
  order: Order | null
  onOpen: (asset: Asset, order: Order | null) => void
}) => {
  const hasDecided = useRef(false)
  // Decides once, on the first settled answer about the seller's permission: a listing that turns out unbuyable
  // never opens the checkout, and a later re-read cannot open it without a click.
  const listingAuthorization = useListingAuthorization(order)

  useEffect(() => {
    if (hasDecided.current || listingAuthorization === ListingAuthorizationStatus.CHECKING) {
      return
    }
    hasDecided.current = true
    if (listingAuthorization !== ListingAuthorizationStatus.REVOKED) {
      onOpen(asset, order)
    }
  }, [asset, order, onOpen, listingAuthorization])

  return null
}

// The credits balance is in MANA wei while `price` is USD wei on a USD-pegged listing, so they are only
// compared once the trade has said the price is in MANA. Until then, or when it cannot be read, there is no
// amount the balance is known to cover and the checkout stays closed.
//
// It also stays closed on a USD-pegged listing, whatever the balance: `CreditsService` only takes the price of
// a trade from its ERC20 asset, so it caps the credits of a pegged one at 0 and the purchase always reverts.
const CreditsCheckoutButton = ({
  price,
  network,
  tradeId,
  credits,
  onClick
}: {
  price: string
  network: Network
  tradeId?: string
  credits: CreditsResponse | null
  onClick: () => void
}) => {
  const { manaWei, isUSDPegged } = useCheckoutPriceInMana(price, network, tradeId)
  const canPayWithCredits = !!credits && !isUSDPegged && manaWei !== null && BigInt(credits.totalCredits) >= BigInt(manaWei)

  return (
    <Button primary fluid className={styles.buyWithCryptoButton} disabled={!canPayWithCredits} onClick={onClick}>
      <span>{t('asset_page.actions.checkout')}</span>
    </Button>
  )
}

const BuyNFTButtons = ({
  credits,
  wallet,
  isConnecting,
  asset,
  assetType,
  tokenId,
  buyWithCardClassName,
  isBuyingWithCryptoModalOpen,
  onBuyWithCrypto,
  onExecuteOrderWithCard,
  onBuyItemWithCard,
  onUseCredits
}: Props) => {
  // Credits are only spent from the mobile in-app view, which always pays with them.
  const isIAP = useIsIAP()
  const analytics = getAnalytics()
  const location = useLocation()

  useEffect(() => {
    if (isIAP) {
      onUseCredits(true)
    }
  }, [isIAP, onUseCredits])
  const shouldOpenBuyWithCryptoModal = useMemo(() => {
    const search = new URLSearchParams(location.search)
    const shouldOpenModal = search.get('buyWithCrypto')
    return shouldOpenModal
  }, [location.search])
  const history = useHistory()
  const isCardCheckPending = useRef(false)

  const handleBuyWithCard = useCallback(
    (asset: Asset, order?: Order) => {
      analytics?.track(events.CLICK_GO_TO_BUY_NFT_WITH_CARD)
      if (!isNFT(asset)) {
        onBuyItemWithCard(asset)
        return
      }
      if (!order) {
        onExecuteOrderWithCard(asset, order)
        return
      }
      // The card goes straight to the provider without passing through the checkout modal and its guard, so a
      // click made before the seller's permission was read waits for it here. The read is usually a cache hit,
      // clicks made while it runs are dropped, and a REVOKED answer reaches the gate, which shows the warning.
      if (isCardCheckPending.current) {
        return
      }
      isCardCheckPending.current = true
      void fetchListingAuthorization(order).then(status => {
        isCardCheckPending.current = false
        if (status !== ListingAuthorizationStatus.REVOKED) {
          onExecuteOrderWithCard(asset, order)
        }
      })
    },
    [analytics, onBuyItemWithCard, onExecuteOrderWithCard]
  )

  const handleBuyWithCrypto = useCallback(
    (asset: Asset, order: Order | null) => {
      if (!isConnecting && !wallet && !isBuyingWithCryptoModalOpen) {
        history.replace(locations.signIn(`${location.pathname}?buyWithCrypto=true`))
      } else {
        analytics?.track(events.CLICK_BUY_NFT_WITH_CRYPTO)
        onBuyWithCrypto(asset, order, isIAP)
      }
    },
    [isConnecting, wallet, isBuyingWithCryptoModalOpen, location.pathname, analytics, history, onBuyWithCrypto, isIAP]
  )

  return (
    <>
      <AssetProvider type={assetType} contractAddress={asset.contractAddress} tokenId={tokenId}>
        {(asset, order) => {
          if (!asset) return <Loader active size="medium" className={styles.loading_asset} />
          // Every branch below carries the same auto-open, so a deep link behaves the same
          // whichever call to action the asset resolves to. A listing the seller can no longer
          // honour replaces the call to action with the reason it cannot be bought. The auto-open
          // sits outside the gate so it stays mounted, and with it the record that it already decided.
          const withAutoOpen = (children: ReactNode) => (
            <>
              {shouldOpenBuyWithCryptoModal ? <AutoOpenCheckout asset={asset} order={order} onOpen={handleBuyWithCrypto} /> : null}
              <ListingAuthorizationGate order={order}>{children}</ListingAuthorizationGate>
            </>
          )
          if (isIAP) {
            if (!wallet) {
              const basename = getBasename()
              const redirectTo = `${basename}${location.pathname}${location.search}`
              return withAutoOpen(
                <Button
                  primary
                  fluid
                  className={styles.buyWithCryptoButton}
                  onClick={() => window.location.replace(`${config.get('AUTH_URL')}/login?redirectTo=${encodeURIComponent(redirectTo)}`)}
                >
                  <span>{t('wallet.sign_in')}</span>
                </Button>
              )
            }

            // NFT without an active order cannot be purchased
            if (isNFT(asset) && !order) {
              return withAutoOpen(
                <Button primary fluid className={styles.buyWithCryptoButton} disabled>
                  <span>{t('asset_page.actions.checkout')}</span>
                </Button>
              )
            }

            const { price, tradeId } = isNFT(asset) ? order! : asset

            return withAutoOpen(
              <CreditsCheckoutButton
                price={price}
                network={asset.network}
                tradeId={tradeId}
                credits={credits}
                onClick={() => handleBuyWithCrypto(asset, order)}
              />
            )
          }

          return withAutoOpen(
            <>
              <BuyWithCryptoButton
                className={styles.buyWithCryptoButton}
                asset={asset}
                onClick={() => handleBuyWithCrypto(asset, order)}
                isFree={!isNFT(asset) && asset.price === '0'}
              />
              {/* Only when Transak can actually execute what this click would send. The widget needs a
                  registration for the contract the purchase runs through, and it has none for a marketplace
                  version it was never told about — offering the rail then takes the buyer through checkout
                  to a failure the click could have avoided. */}
              {isTransakSupported(getTransakPurchase(asset, order)) ? (
                <BuyWithCardButton className={buyWithCardClassName} onClick={() => handleBuyWithCard(asset, order || undefined)} />
              ) : null}
            </>
          )
        }}
      </AssetProvider>
    </>
  )
}

export default memo(BuyNFTButtons)

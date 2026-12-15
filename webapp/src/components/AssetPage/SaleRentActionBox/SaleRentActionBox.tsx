import React, { memo, useCallback, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import classNames from 'classnames'
import intlFormat from 'date-fns/intlFormat'
import { ethers } from 'ethers'
import { NFTCategory } from '@dcl/schemas'
import { isMobile } from 'decentraland-dapps/dist/lib/utils'
import { T, t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Button, Popup } from 'decentraland-ui'
import { builderUrl } from '../../../lib/environment'
import { isEstateListingAffectedByUpgrade } from '../../../lib/estateUpgrade'
import { formatWeiMANA } from '../../../lib/mana'
import { isStolenNFT } from '../../../lib/stolenNfts'
import { isOwnedBy } from '../../../modules/asset/utils'
import { EstateSnapshotStatus } from '../../../modules/nft/hooks'
import { isPartOfEstate } from '../../../modules/nft/utils'
import {
  canBeClaimed,
  getMaxPriceOfPeriods,
  getRentalEndDate,
  hasRentalEnded,
  isRentalListingExecuted,
  isRentalListingOpen
} from '../../../modules/rental/utils'
import { locations } from '../../../modules/routing/locations'
import { useCheckoutPriceInMana } from '../../../modules/trade/hooks'
import { VendorFactory } from '../../../modules/vendor'
import { addressEquals, formatBalance } from '../../../modules/wallet/utils'
import BidButton from '../../BidButton'
import { EstateCompositionWarning } from '../../EstateCompositionWarning'
import EstateUpgradeWarning from '../../EstateUpgradeWarning'
import { LinkedProfile } from '../../LinkedProfile'
import ListingAuthorizationGate from '../../ListingAuthorizationGate'
import { ListingPrice } from '../../ListingPrice'
import { Mana } from '../../Mana'
import { ManaToFiat } from '../../ManaToFiat'
import StolenNFTWarning from '../../StolenNFTWarning'
import { BuyWithCryptoButton } from '../SaleActionBox/BuyNFTButtons/BuyWithCryptoButton'
import { PeriodsDropdown } from './PeriodsDropdown'
import { Props } from './SaleRentActionBox.types'
import styles from './SaleRentActionBox.module.css'

enum View {
  SALE,
  RENT
}

const SaleRentActionBox = ({
  nft,
  estateSnapshot,
  wallet,
  order: currentOrder,
  rental,
  userHasAlreadyBidsOnNft,
  currentMana,
  isCrossChainLandEnabled,
  onRent,
  onBuyWithCrypto
}: Props) => {
  const isMobileView = isMobile()
  const isRentalOpen = isRentalListingOpen(rental)
  const isOwner = isOwnedBy(nft, wallet, rental ? rental : undefined)
  const isTenant = rental && wallet && addressEquals(rental.tenant ?? undefined, wallet.address)
  const isStolen = isStolenNFT(nft)
  // A stolen NFT must never show its listing: no price and no purchase UI.
  const order = isStolen ? null : currentOrder
  const isEstateListingBroken = isEstateListingAffectedByUpgrade(nft, order?.createdAt)

  const [selectedRentalPeriodIndex, setSelectedRentalPeriodIndex] = useState<number | undefined>(undefined)
  // A stolen NFT must never start on the rent view: the thief must not monetize it through rentals.
  const [view, setView] = useState(!!order || !isRentalOpen || isStolen ? View.SALE : View.RENT)
  const maxPriceOfPeriods: string | null = useMemo(() => (rental ? getMaxPriceOfPeriods(rental) : null), [rental])
  const toggleView = useCallback(() => (view === View.RENT ? setView(View.SALE) : setView(View.RENT)), [view])
  const isNFTPartOfAState = useMemo(() => isPartOfEstate(nft), [nft])

  // Validations for the sale screen
  const { bidService } = useMemo(() => VendorFactory.build(nft.vendor), [nft])
  const isBiddable = bidService !== undefined
  const canBid = !isOwner && isBiddable && !isStolen
  const isCurrentlyRented = isRentalListingExecuted(rental)

  const isEstateRentBlocked =
    nft.category === NFTCategory.ESTATE && (estateSnapshot?.status !== EstateSnapshotStatus.READY || !estateSnapshot.fingerprint)

  const handleOnRent = useCallback(() => {
    if (isEstateRentBlocked || selectedRentalPeriodIndex === undefined) return
    onRent(selectedRentalPeriodIndex, estateSnapshot?.fingerprint)
  }, [isEstateRentBlocked, selectedRentalPeriodIndex, estateSnapshot, onRent])

  const rentalEndDate: Date | null = isCurrentlyRented ? getRentalEndDate(rental!) : null
  const rentalEndTime = isCurrentlyRented ? getRentalEndDate(rental!)!.getTime() : 0
  const rentalHasEnded = isCurrentlyRented && hasRentalEnded(rental!)
  const isPeriodSelected = selectedRentalPeriodIndex !== undefined

  const hasEnoughManaToRent = useMemo(
    () =>
      !!rental &&
      !!currentMana &&
      isPeriodSelected &&
      ethers.utils
        .parseEther(formatBalance(currentMana))
        .gte(
          ethers.BigNumber.from(rental.periods[selectedRentalPeriodIndex].pricePerDay).mul(
            rental.periods[selectedRentalPeriodIndex].maxDays
          )
        ),
    [rental, currentMana, selectedRentalPeriodIndex, isPeriodSelected]
  )
  // `order.price` is MANA wei on most listings and USD wei on a USD-pegged one, so the balance is compared
  // against the MANA figure instead. Unlike the checkout, this one stays optimistic while the trade is being
  // read: it only picks which call to action to show, and holding it back would flash "get MANA" on every
  // ordinary listing for as long as the read takes.
  const checkoutPrice = useCheckoutPriceInMana(order?.price ?? '0', nft.network, order?.tradeId)
  // The fallback is for the transient state only. Once the amount is known to be unresolvable there is
  // nothing honest to compare against, and no figure means the call to action offers to get MANA instead.
  const priceToCompare = checkoutPrice.manaWei ?? (checkoutPrice.status === 'resolving' ? order?.price : undefined)

  const hasEnoughManaToBuy = useMemo(
    () => !!order && !!currentMana && !!priceToCompare && ethers.utils.parseEther(formatBalance(currentMana)).gte(priceToCompare),
    [order, currentMana, priceToCompare]
  )

  return (
    <div className={styles.main}>
      <EstateUpgradeWarning nft={nft} isOwnListing={isOwner} listingCreatedAt={order?.createdAt} />
      {/* A visitor gets the same warning from the buy button, which it replaces. */}
      {isOwner ? <ListingAuthorizationGate order={order} isOwnListing /> : null}
      <StolenNFTWarning asset={nft} />
      {isRentalOpen && maxPriceOfPeriods && !isStolen ? (
        <div className={styles.viewSelector}>
          <button
            onClick={toggleView}
            disabled={view === View.SALE}
            className={classNames(styles.viewOption, {
              [styles.selectedViewOption]: view === View.SALE
            })}
          >
            {t('global.sale')}
          </button>
          <button
            onClick={toggleView}
            disabled={view === View.RENT}
            className={classNames(styles.viewOption, {
              [styles.selectedViewOption]: view === View.RENT
            })}
          >
            {t('global.rent')}
          </button>
        </div>
      ) : null}
      <div className={styles.actions}>
        {view === View.RENT && isRentalOpen && maxPriceOfPeriods && !isStolen ? (
          <>
            <div className={styles.price}>
              <div className={styles.title}>{t('global.price')}</div>
              <div className={styles.priceValue}>
                <Mana className={styles.priceInMana} withTooltip size="medium" network={rental!.network}>
                  {formatWeiMANA(maxPriceOfPeriods)}
                </Mana>
                <span className={styles.perDay}>/{t('global.day')}</span>
                <span className={styles.priceInFiat}>
                  (<ManaToFiat mana={maxPriceOfPeriods} />/{t('global.day')})
                </span>
              </div>
            </div>
            <div className={styles.periodTitle}>{t('global.period')}</div>
            <PeriodsDropdown
              onChange={setSelectedRentalPeriodIndex}
              value={selectedRentalPeriodIndex}
              periods={rental!.periods}
              className={styles.periodsDropdown}
            />
            {!isOwner ? (
              <>
                {estateSnapshot && <EstateCompositionWarning state={estateSnapshot} />}
                <Popup
                  content={t('asset_page.sales_rent_action_box.parcel_belongs_to_estate_rent')}
                  position="top center"
                  on={isMobileView ? 'click' : 'hover'}
                  disabled={!isNFTPartOfAState}
                  trigger={
                    <div className={styles.fullWidth}>
                      <Button
                        primary
                        disabled={isEstateRentBlocked || isNFTPartOfAState || !hasEnoughManaToRent || !isPeriodSelected}
                        onClick={handleOnRent}
                        className={styles.rent}
                      >
                        {t('global.rent')}
                      </Button>
                    </div>
                  }
                />
                {rental && wallet && isPeriodSelected && !hasEnoughManaToRent ? (
                  <div className={styles.notEnoughMana}>{t('asset_page.sales_rent_action_box.not_enough_mana')}</div>
                ) : null}
              </>
            ) : null}
          </>
        ) : (
          <>
            {order ? (
              <div className={styles.price}>
                <div className={styles.title}>{t('global.price')}</div>
                <div className={styles.content}>
                  <ListingPrice
                    price={order.price}
                    network={order.network}
                    tradeId={order.tradeId}
                    showFiat
                    size="medium"
                    manaClassName={styles.priceInMana}
                    showTooltip
                  />
                </div>
              </div>
            ) : isOwner && rental?.tenant && !rentalHasEnded ? (
              <div className={styles.upperMessage}>
                {t('asset_page.sales_rent_action_box.in_rent_owner', {
                  tenant: <LinkedProfile address={rental.tenant} inline />,
                  asset_type: nft.category,
                  rental_end_date: rentalEndDate,
                  strong: (children: React.ReactElement) => <strong>{children}</strong>
                })}
              </div>
            ) : isTenant && !rentalHasEnded ? (
              <div className={styles.upperMessage}>
                {t('asset_page.sales_rent_action_box.in_rent_tenant', {
                  asset_type: nft.category,
                  rental_end_date: rentalEndDate,
                  strong: (children: React.ReactElement) => <strong>{children}</strong>
                })}
              </div>
            ) : (isTenant || isOwner) && rentalHasEnded ? (
              <div className={styles.upperMessage}>
                {t('asset_page.sales_rent_action_box.rent_ended', {
                  asset_type: nft.category,
                  rental_end_date: rentalEndDate,
                  strong: (children: React.ReactElement) => <strong>{children}</strong>
                })}
              </div>
            ) : (
              <div className={styles.upperMessage}>{t('asset_page.sales_rent_action_box.not_for_sale')}</div>
            )}
            {isOwner && rental && wallet && canBeClaimed(wallet?.address, rental, nft) ? (
              <div className={styles.upperMessageDescription}>
                {t('asset_page.sales_rent_action_box.claim_back_message', {
                  asset_type: nft.category
                })}
              </div>
            ) : null}
            {!isOwner ? (
              <>
                {isTenant && !rentalHasEnded ? (
                  <Button
                    as={'a'}
                    href={`${builderUrl}/land/${
                      nft.category === NFTCategory.ESTATE ? `${nft.tokenId}` : `${nft.data.parcel?.x},${nft.data.parcel?.y}`
                    }`}
                    fluid
                    primary
                    className={styles.manage_in_builder}
                  >
                    {t('asset_page.actions.manage_in_builder')}
                  </Button>
                ) : null}
                <div className={styles.saleButtons}>
                  {order && !isEstateListingBroken && !isStolen ? (
                    <ListingAuthorizationGate order={order}>
                      <BuyWithCryptoButton asset={nft} onClick={onBuyWithCrypto} />
                    </ListingAuthorizationGate>
                  ) : null}
                  {/*
                   * Making a new offer is independent of the seller's listing being
                   * broken by the EstateRegistry upgrade. A fresh bid is signed with the
                   * on-chain getFingerprintV2 value, so it is executable regardless of
                   * whether an existing pre-upgrade order/listing on the same Estate is
                   * no longer honored. Only the BUY action (which executes the seller's
                   * existing order) is gated by `isEstateListingBroken`.
                   */}
                  {canBid ? (
                    <Popup
                      content={t('asset_page.sales_rent_action_box.parcel_belongs_to_estate_bid')}
                      position="top center"
                      on="hover"
                      disabled={!isNFTPartOfAState}
                      trigger={
                        <div className={styles.fullWidth}>
                          <BidButton asset={nft} alreadyBid={userHasAlreadyBidsOnNft} disabled={isNFTPartOfAState} />
                        </div>
                      }
                    />
                  ) : null}
                </div>
                {order && wallet && !hasEnoughManaToBuy && !isCrossChainLandEnabled && !isStolen ? (
                  <div className={styles.notEnoughMana}>{t('asset_page.sales_rent_action_box.not_enough_mana')}</div>
                ) : null}
              </>
            ) : null}
          </>
        )}
        {isOwner ? (
          <Button as={Link} to={locations.manage(nft.contractAddress, nft.tokenId)} fluid className={styles.manage}>
            {t('asset_page.actions.manage')}
          </Button>
        ) : null}
      </div>
      {isCurrentlyRented && !rentalHasEnded && !isTenant && !isOwner ? (
        <div className={styles.message}>
          <T
            id={'asset_page.sales_rent_action_box.rented_until'}
            values={{
              end_date: (
                <span className={styles.rentedUntil}>
                  {intlFormat(rentalEndTime, {
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric'
                  })}
                </span>
              )
            }}
          />
        </div>
      ) : null}
    </div>
  )
}

export default memo(SaleRentActionBox)

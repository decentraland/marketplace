import React, { useEffect, useState } from 'react'
import { useSelector } from 'react-redux'
import { addDays, format as formatDate, isValid } from 'date-fns'
import { ethers } from 'ethers'
import { Contract, Network, NFTCategory } from '@dcl/schemas'
import { ChainButton, withAuthorizedAction } from 'decentraland-dapps/dist/containers'
import { AuthorizedAction } from 'decentraland-dapps/dist/containers/withAuthorizedAction/AuthorizationModal'
import { getNetworkProvider } from 'decentraland-dapps/dist/lib/eth'
import { toFixedMANAValue } from 'decentraland-dapps/dist/lib/mana'
import { AuthorizationType } from 'decentraland-dapps/dist/modules/authorization/types'
import { t, T } from 'decentraland-dapps/dist/modules/translation/utils'
import { ContractName } from 'decentraland-transactions'
import { Header, Form, Field, Button } from 'decentraland-ui'
import ERC721ABI from '../../../contracts/ERC721.json'
import { parseMANANumber } from '../../../lib/mana'
import { getAssetName, isOwnedBy } from '../../../modules/asset/utils'
import { isStubMaticCollectionContract } from '../../../modules/contract/utils'
import { getIsOffchainPublicNFTOrdersEnabled } from '../../../modules/features/selectors'
import { applyEstateSnapshot } from '../../../modules/nft/estate/utils'
import { isEstateSnapshotBlocking, useEstateSnapshot } from '../../../modules/nft/hooks'
import { getSellItemStatus, getError } from '../../../modules/order/selectors'
import { INPUT_FORMAT, getDefaultExpirationDate } from '../../../modules/order/utils'
import { getContractNames } from '../../../modules/vendor'
import { Contract as DCLContract } from '../../../modules/vendor/services'
import { VendorFactory } from '../../../modules/vendor/VendorFactory'
import { getLatestOffChainMarketplaceContract } from '../../../utils/trades'
import { AssetAction } from '../../AssetAction'
import { ConfirmInputValueModal } from '../../ConfirmInputValueModal'
import ErrorBanner from '../../ErrorBanner'
import { EstateCompositionWarning } from '../../EstateCompositionWarning'
import { Mana } from '../../Mana'
import { ManaField } from '../../ManaField'
import { PreviousListing } from '../../OnSaleOrRentList/OnSaleListElement/PreviousListing'
import { mustCancelBeforeListing, showPriceBelowMarketValueWarning } from './utils'
import { Props } from './SellModal.types'

const SellModal = (props: Props) => {
  const {
    nft,
    order,
    wallet,
    isLoading,
    isCreatingOrder,
    isLoadingCancelOrder,
    isLoadingAuthorization,
    authorizationError,
    getContract,
    onGoBack,
    onCancelOrder,
    onCreateOrder,
    onAuthorizedAction,
    onClearOrderErrors
  } = props

  const isUpdate = order !== null
  const orderError = useSelector(getError)
  useEffect(() => {
    onClearOrderErrors()
  }, [onClearOrderErrors, nft.chainId, nft.contractAddress, nft.tokenId])

  const offchainEnabled = useSelector(getIsOffchainPublicNFTOrdersEnabled)
  const shouldRemoveListing = mustCancelBeforeListing(order, offchainEnabled)
  const [price, setPrice] = useState<string>(isUpdate ? ethers.utils.formatEther(order.price) : '')
  // The listing records which LANDs the Estate contains, so it is created against
  // the composition read when this page opened — the one shown alongside it — and
  // not against whatever the registry holds by the time the listing is signed.
  const estateComposition = useEstateSnapshot(nft)
  // Draw the Estate from the registry rather than from the indexed copy, so what is on screen is the
  // composition the signature will be bound to even while the indexer is behind.
  const displayedAsset = estateComposition.snapshot ? applyEstateSnapshot(nft, estateComposition.snapshot) : nft
  const [estateCompositionError, setEstateCompositionError] = useState<string>()

  const [expiresAt, setExpiresAt] = useState(() => {
    let exp = order?.expiresAt

    if (isUpdate && exp) {
      // If the order's expiration is in seconds, convert it to milliseconds
      if (exp.toString().length === 10) {
        exp = exp * 1000
      }

      if (isValid(exp)) {
        return formatDate(addDays(exp, 1), INPUT_FORMAT)
      }
    }

    return getDefaultExpirationDate()
  })

  const [showConfirm, setShowConfirm] = useState(false)
  const [targetContractLabel, setTargetContractLabel] = useState<string>()

  const nftContract = getContract({
    address: nft?.contractAddress,
    network: nft.network
  }) as DCLContract

  useEffect(() => {
    if (nftContract.address && isStubMaticCollectionContract(nftContract)) {
      const fetchContractName = async () => {
        try {
          const provider = await getNetworkProvider(nftContract.chainId)

          const erc721 = new ethers.Contract(nftContract.address, ERC721ABI, new ethers.providers.Web3Provider(provider))

          const name = (await erc721.name()) as string
          setTargetContractLabel(name)
        } catch (e) {
          console.warn('Could not fetch contract name')
        }
      }

      void fetchContractName()
    }
  }, [nftContract])

  if (!wallet) {
    return null
  }

  const contractNames = getContractNames()

  const marketplace = getContract({
    name: contractNames.MARKETPLACE,
    network: nft.network
  })

  if (!marketplace) {
    return null
  }

  const offchainOrdersContract = getLatestOffChainMarketplaceContract(nft.chainId)

  const handleCreateOrder = () => {
    void (async () => {
      if (!(await estateComposition.confirm())) {
        setEstateCompositionError(t('estate_composition.changed'))
        return
      }
      onCreateOrder(nft, parseMANANumber(price), new Date(`${expiresAt} 00:00:00`).getTime(), estateComposition.fingerprint)
    })()
  }

  const handleCancelTrade = () => order && onCancelOrder(order, nft)

  const handleSubmit = () => {
    onClearOrderErrors()
    setEstateCompositionError(undefined)
    onAuthorizedAction({
      authorizationType: AuthorizationType.APPROVAL,
      authorizedAddress: offchainOrdersContract?.address ?? marketplace.address,
      authorizedContractLabel: offchainOrdersContract?.name ?? marketplace?.label ?? marketplace.name,
      targetContract: nftContract as Contract,
      targetContractName:
        (nft.category === NFTCategory.WEARABLE || nft.category === NFTCategory.EMOTE) && nft.network === Network.MATIC
          ? ContractName.ERC721CollectionV2
          : ContractName.ERC721,
      targetContractLabel: targetContractLabel || nftContract.label || nftContract.name,
      onAuthorized: handleCreateOrder,
      tokenId: nft.tokenId
    })
  }

  const { orderService } = VendorFactory.build(nft.vendor)

  const isInvalidDate = new Date(`${expiresAt} 00:00:00`).getTime() < Date.now()
  const isInvalidPrice = parseMANANumber(price) <= 0 || parseFloat(price) !== parseMANANumber(price)
  const isDisabled =
    !orderService.canSell() || !isOwnedBy(nft, wallet) || isInvalidPrice || isInvalidDate || isEstateSnapshotBlocking(estateComposition)

  return (
    <AssetAction asset={displayedAsset} strictEstateSelection={!!estateComposition.snapshot}>
      <Header size="large">{t(isUpdate ? 'sell_page.update_title' : 'sell_page.title')}</Header>

      {shouldRemoveListing ? (
        <div className="cancel-order">
          <ErrorBanner info={t('sell_page.cancel_order_warning')} />
          {orderError && !isLoadingCancelOrder && <ErrorBanner info={orderError} />}
          <ChainButton
            chainId={nft.chainId}
            primary
            onClick={handleCancelTrade}
            disabled={isLoadingCancelOrder}
            loading={isLoadingCancelOrder}
          >
            {t('sell_page.cancel_order')}
          </ChainButton>
        </div>
      ) : (
        <>
          <p className="subtitle">
            <T
              id={isUpdate ? 'sell_page.update_subtitle' : 'sell_page.subtitle'}
              values={{
                name: <b className="primary-text">{getAssetName(nft)}</b>
              }}
            />
          </p>
          <Form onSubmit={() => setShowConfirm(true)}>
            <div className="form-fields">
              <ManaField
                label={t('sell_page.price')}
                type="text"
                placeholder={1000}
                network={nft.network}
                value={price}
                focus={true}
                error={price !== '' && isInvalidPrice}
                onChange={(_event, props) => {
                  setPrice(toFixedMANAValue(props.value))
                }}
              />
              <Field
                label={t('sell_page.expiration_date')}
                type="date"
                value={expiresAt}
                onChange={(_event, props) => setExpiresAt(props.value || getDefaultExpirationDate())}
                error={isInvalidDate}
                message={isInvalidDate ? t('sell_page.invalid_date') : undefined}
              />
              <EstateCompositionWarning state={estateComposition} />
            </div>
            <div className="buttons">
              <Button as="div" disabled={isLoading} onClick={onGoBack}>
                {t('global.cancel')}
              </Button>
              <ChainButton type="submit" primary disabled={isDisabled || isLoading} loading={isLoading} chainId={nft.chainId}>
                {t(isUpdate ? 'sell_page.update_submit' : 'sell_page.submit')}
              </ChainButton>
            </div>
          </Form>
        </>
      )}

      <ConfirmInputValueModal
        open={showConfirm}
        headerTitle={t('sell_page.confirm.title')}
        content={
          <>
            <T
              id="sell_page.confirm.line_one"
              values={{
                name: <b>{getAssetName(nft)}</b>,
                amount: (
                  <Mana network={nft.network} inline>
                    {parseMANANumber(price).toLocaleString()}
                  </Mana>
                )
              }}
            />
            {showPriceBelowMarketValueWarning(nft, parseMANANumber(price)) && (
              <>
                <br />
                <p className="danger-text">
                  <T id="sell_page.confirm.warning" />
                </p>
              </>
            )}
            <br />
            <T id="sell_page.confirm.line_two" />
            {orderError === t('previous_listing.active') && isOwnedBy(nft, wallet) && (
              <PreviousListing inline nft={nft} owner={wallet.address} current={order} />
            )}
          </>
        }
        onConfirm={handleSubmit}
        valueToConfirm={price}
        error={estateCompositionError || orderError || authorizationError}
        network={nft.network}
        onCancel={() => setShowConfirm(false)}
        loading={isCreatingOrder || isLoadingAuthorization}
        disabled={isCreatingOrder || isLoadingAuthorization}
      />
    </AssetAction>
  )
}

export default React.memo(
  withAuthorizedAction(
    SellModal,
    AuthorizedAction.SELL,
    {
      confirm_transaction: {
        title: 'sell_page.authorization.confirm_transaction_title',
        action: 'sell_page.authorization.confirm_transaction_action'
      },
      title: 'sell_page.authorization.title'
    },
    getSellItemStatus,
    getError
  )
)

export const LegacySellModal = React.memo(
  withAuthorizedAction(
    SellModal,
    AuthorizedAction.SELL,
    {
      confirm_transaction: {
        title: 'sell_page.authorization.confirm_transaction_title_legacy'
      },
      title: 'sell_page.authorization.title'
    },
    getSellItemStatus,
    getError
  )
)

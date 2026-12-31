import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useHistory, useLocation } from 'react-router-dom'
import classNames from 'classnames'
import { ethers } from 'ethers'
import compact from 'lodash/compact'
import { Network } from '@dcl/schemas'
import { getNetwork, ChainId } from '@dcl/schemas/dist/dapps/chain-id'
import Modal from 'decentraland-dapps/dist/containers/Modal'
import { getNetworkProvider } from 'decentraland-dapps/dist/lib/eth'
import { getAnalytics } from 'decentraland-dapps/dist/modules/analytics/utils'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import type { ChainData, Token, CrossChainProvider } from 'decentraland-transactions/crossChain'
import { ContractName, getContract } from 'decentraland-transactions'
import { Button, Icon, Loader, ModalNavigation } from 'decentraland-ui'
import { config } from '../../../config'
import CreditsIcon from '../../../images/icon-credits.svg'
import { formatWeiMANA } from '../../../lib/mana'
import { isWearableOrEmote } from '../../../modules/asset/utils'
import { useIsIAP } from '../../../modules/iap/useIAP'
import * as events from '../../../utils/events'
import { AssetImage } from '../../AssetImage'
import { CardPaymentsExplanation } from '../../BuyPage/CardPaymentsExplanation'
import { isPriceTooLow } from '../../BuyPage/utils'
import { Mana } from '../../Mana'
import { ManaToFiat } from '../../ManaToFiat'
import ChainAndTokenSelector from './ChainAndTokenSelector/ChainAndTokenSelector'
import { useShouldUseCrossChainProvider, useTokenBalance } from './hooks'
import PaymentSelector from './PaymentSelector'
import PurchaseTotal from './PurchaseTotal'
import { getDefaultChains, getMANAToken, getShouldUseMetaTx, isToken } from './utils'
import { Props } from './BuyWithCryptoModal.types'
import styles from './BuyWithCryptoModal.module.css'

export const CANCEL_DATA_TEST_ID = 'confirm-buy-with-crypto-modal-cancel'
export const BUY_NOW_BUTTON_TEST_ID = 'buy-now-button'
export const SWITCH_NETWORK_BUTTON_TEST_ID = 'switch-network'
export const GET_MANA_BUTTON_TEST_ID = 'get-mana-button'
export const BUY_WITH_CARD_TEST_ID = 'buy-with-card-button'
export const PRICE_TOO_LOW_TEST_ID = 'price-too-low-label'

export type ProviderChain = ChainData
export type ProviderToken = Token

const squidURL = config.get('SQUID_API_URL')

// Keep checkout and wallet data out of the external funding links.
const manaFunding = {
  [ChainId.ETHEREUM_MAINNET]: {
    network: 'Ethereum',
    token: 'ETH',
    swap: 'https://www.bitpont.com/swap/ethereum/eth/mana/',
    bridge: 'https://www.bitpont.com/bridge/solana/usdc/ethereum/mana/',
    bnbBridge: 'https://www.bitpont.com/bridge/evm-56/usdc/ethereum/mana/'
  },
  [ChainId.MATIC_MAINNET]: {
    network: 'Polygon',
    token: 'POL',
    swap: 'https://www.bitpont.com/swap/polygon/pol/mana/',
    bridge: 'https://www.bitpont.com/bridge/solana/usdc/polygon/mana/',
    bnbBridge: 'https://www.bitpont.com/bridge/evm-56/usdc/polygon/mana/'
  }
}

export const CROSS_CHAIN_POLLING_TEST_ID = 'cross-chain-polling'
export const CORAL_SCAN_LINK_TEST_ID = 'coral-scan-link'
export const CROSS_CHAIN_FAILED_TEST_ID = 'cross-chain-failed'
export const CROSS_CHAIN_SUCCESS_TEST_ID = 'cross-chain-success'

export const BuyWithCryptoModal = (props: Props) => {
  const {
    price,
    isPriceApproximate,
    priceBeforeCredits,
    strictEstateSelection,
    wallet,
    credits,
    useCredits,
    metadata: { asset },
    isBuyingAsset,
    isLoadingAuthorization,
    isSwitchingNetwork,
    isBuyWithCardPage,
    isUsingMagic,
    creditsClaimProgress,
    onSwitchNetwork,
    onGetGasCost,
    onGetCrossChainRoute,
    onBuyNatively,
    onBuyWithCard,
    onBuyCrossChain,
    onBuyWithCredits,
    onGetMana,
    onClose,
    onGoBack,
    onClearCreditsClaimProgress
  } = props

  const isPollingCrossChain = creditsClaimProgress?.status === 'polling'
  const isCrossChainFailed = creditsClaimProgress?.status === 'failed'
  const isCrossChainSucceeded = creditsClaimProgress?.status === 'success'

  const crossChainSupportedChains = useRef<ChainId[]>([])
  const analytics = getAnalytics()
  const manaAddressOnAssetChain = getContract(ContractName.MANAToken, asset.chainId).address
  const abortControllerRef = useRef(new AbortController())

  const isIAP = useIsIAP()
  // An Estate's transfer is gated on a fingerprint the registry verifies at settlement, and the cross-chain
  // route settles through a marketplace call that carries none — so a purchase routed that way cannot
  // complete. The payment stays on the Estate's own chain, in MANA, which is the path that does.
  const isPinnedToAssetChain = !!asset.data.estate
  // IAP mode shows the full price rather than what is left after credits. It comes from the caller, which
  // resolved it in MANA: reading the asset's own `price` here rendered an unconverted figure on a USD-pegged
  // listing, and reconstructing it by adding credits back guessed at an amount the caller already knows.
  const displayPrice = useMemo(() => (isIAP ? priceBeforeCredits ?? price : price), [isIAP, priceBeforeCredits, price])
  // Whether to present this as a Credits purchase. The mobile-IAP marker alone is not enough: it rides on the
  // URL and says nothing about the payment source, so keying the branding off it let flows that settle in MANA
  // — a LAND or Estate order, an ENS resale, a checkout opened without the credits selection — render a
  // Credits-branded confirmation for a MANA debit. The icon now follows what is actually going to be spent.
  const presentsCredits = isIAP && useCredits === true

  // useStates
  const [providerChains, setProviderChains] = useState<ChainData[]>(getDefaultChains())
  const [providerTokens, setProviderTokens] = useState<Token[]>([])
  const [selectedChain, setSelectedChain] = useState(asset.chainId)
  const [selectedToken, setSelectedToken] = useState<Token>(getMANAToken(asset.chainId))
  const [canBuyAsset, setCanBuyAsset] = useState<boolean | undefined>()
  const [insufficientToken, setInsufficientToken] = useState<Token | undefined>()
  const [showChainSelector, setShowChainSelector] = useState(false)
  const [showTokenSelector, setShowTokenSelector] = useState(false)
  const [crossChainProvider, setCrossChainProvider] = useState<CrossChainProvider>()
  const manaTokenOnSelectedChain: Token | undefined = useMemo(() => {
    return providerTokens.find(t => t.symbol === 'MANA' && t.chainId === selectedChain.toString())
  }, [providerTokens, selectedChain])
  const manaTokenOnAssetChain: Token | undefined = useMemo(() => {
    return providerTokens.find(t => t.address.toLocaleLowerCase() === manaAddressOnAssetChain.toLocaleLowerCase())
  }, [providerTokens, manaAddressOnAssetChain])

  const selectedProviderChain = useMemo(() => {
    return providerChains.find(c => c.chainId.toString() === selectedChain.toString())
  }, [providerChains, selectedChain])

  const chainNativeToken = useMemo(() => {
    return providerTokens.find(
      t => t.chainId.toString() === selectedChain.toString() && t.symbol === selectedProviderChain?.nativeCurrency.symbol
    )
  }, [selectedChain, selectedProviderChain, providerTokens])

  const { gasCost, isFetchingGasCost } = onGetGasCost(selectedToken, chainNativeToken, wallet)

  const hasCredits = useMemo(() => credits && credits.totalCredits > 0, [credits])

  const isCreditsTransaction = useMemo(() => useCredits && hasCredits, [useCredits, hasCredits])

  // For credits transactions, no route is fetched (it's calculated on backend when "Buy Now" is clicked)
  const { route, fromAmount, routeFeeCost, routeTotalUSDCost, isFetchingRoute, routeFailed, isRouteExpired, refetchRoute, keepRouteFresh } =
    onGetCrossChainRoute(selectedToken, selectedChain, providerTokens, crossChainProvider, wallet, !!isCreditsTransaction)

  // Keep the quote fresh while the buyer reads it, but not once they're confirming the purchase
  useEffect(() => {
    if (route && !isBuyingAsset && !isLoadingAuthorization) {
      return keepRouteFresh()
    }
  }, [route, isBuyingAsset, isLoadingAuthorization, keepRouteFresh])

  useEffect(() => {
    const initializeCrossChainProvider = async () => {
      const { AxelarProvider, CROSS_CHAIN_SUPPORTED_CHAINS } = await import('decentraland-transactions/crossChain')
      const provider = new AxelarProvider(squidURL)
      crossChainSupportedChains.current = CROSS_CHAIN_SUPPORTED_CHAINS
      await provider.init() // init the provider on the mount
      setCrossChainProvider(provider)
    }

    void initializeCrossChainProvider()
  }, [])

  const { isFetchingBalance, tokenBalance: selectedTokenBalance } = useTokenBalance(selectedToken, selectedChain, wallet?.address)

  const funding =
    (selectedChain === ChainId.ETHEREUM_MAINNET || selectedChain === ChainId.MATIC_MAINNET) &&
    selectedChain === asset.chainId &&
    selectedToken?.address.toLowerCase() === manaAddressOnAssetChain.toLowerCase() &&
    insufficientToken === selectedToken &&
    wallet &&
    canBuyAsset === false &&
    !isFetchingBalance &&
    !isFetchingRoute &&
    !isBuyingAsset &&
    !isLoadingAuthorization &&
    !isSwitchingNetwork &&
    !isIAP &&
    !isBuyWithCardPage &&
    !useCredits
      ? manaFunding[selectedChain]
      : undefined

  // if the tx should be done through the provider
  const shouldUseCrossChainProvider = useShouldUseCrossChainProvider(selectedToken, asset.network)

  // Compute if the process should use a meta tx (connected in ETH and buying a L2 NFT)
  const useMetaTx = useMemo(() => {
    return (
      !!selectedToken &&
      !!wallet &&
      getShouldUseMetaTx(asset.chainId, selectedChain, selectedToken.address, manaAddressOnAssetChain, wallet.network)
    )
  }, [asset, manaAddressOnAssetChain, selectedChain, selectedToken, wallet])

  // Compute if the price is too low for meta tx
  const hasLowPriceForMetaTx = useMemo(
    () => {
      if (useCredits && credits) {
        return false
      }
      return (wallet?.chainId as ChainId) !== ChainId.MATIC_MAINNET && isPriceTooLow(price)
    }, // not connected to polygon AND has price < minimum for meta tx
    [price, wallet?.chainId, useCredits, credits]
  )

  // init lib if necessary and fetch chains & supported tokens
  useEffect(() => {
    void (async () => {
      try {
        if (crossChainProvider) {
          if (!crossChainProvider.isLibInitialized()) {
            await crossChainProvider.init()
          }
          const defaultChains = getDefaultChains()
          const supportedTokens = crossChainProvider.getSupportedTokens()
          const supportedChains = [
            ...defaultChains,
            ...crossChainProvider.getSupportedChains().filter(c => defaultChains.every(dc => dc.chainId !== c.chainId))
          ] // keep the defaults since we support MANA on them natively
          setProviderChains(
            supportedChains.filter(
              c => crossChainSupportedChains.current.includes(+c.chainId) && defaultChains.find(t => t.chainId === c.chainId)
            )
          )
          setProviderTokens(supportedTokens.filter(t => crossChainSupportedChains.current.includes(+t.chainId)))
        }
      } catch (error) {
        console.log('error: ', error)
      }
    })()
  }, [crossChainProvider])

  // when providerTokens are loaded and there's no selected token or the token selected if from another network
  useEffect(() => {
    if (
      crossChainProvider?.isLibInitialized() &&
      ((!selectedToken && providerTokens.length) || // only run if not selectedToken, meaning the first render
        (selectedToken && selectedChain.toString() !== selectedToken.chainId)) // or if selectedToken is not from the selectedChain
    ) {
      try {
        setSelectedToken(manaTokenOnSelectedChain || getMANAToken(selectedChain)) // if it's not in the providerTokens, create the object manually with the right conectract address
      } catch (error) {
        const selectedChainTokens = providerTokens.filter(t => t.chainId === selectedChain.toString())
        setSelectedToken(selectedChainTokens[0])
      }
    }
  }, [crossChainProvider, providerTokens.length, manaTokenOnSelectedChain, selectedChain, selectedToken])

  // computes if the user can buy the item with the selected token
  useEffect(() => {
    void (async () => {
      if (
        selectedToken &&
        ((selectedToken.symbol === 'MANA' && !!wallet) ||
          (selectedToken.symbol !== 'MANA' && // MANA balance is calculated differently
            selectedTokenBalance))
      ) {
        let canBuy
        const priceToCheck = price // Use price

        if (selectedToken.symbol === 'MANA' && wallet) {
          // wants to buy a L2 item with ETH MANA (through the provider)
          if (asset.network === Network.MATIC && getNetwork(selectedChain) === Network.ETHEREUM) {
            canBuy = wallet.networks[Network.ETHEREUM].mana >= +ethers.utils.formatEther(priceToCheck)
          } else {
            canBuy = wallet.networks[asset.network].mana >= +ethers.utils.formatEther(priceToCheck)
          }
          if (!canBuy) {
            setInsufficientToken(selectedToken)
          }
        } else if (selectedTokenBalance && routeFeeCost) {
          const balance = parseFloat(ethers.utils.formatUnits(selectedTokenBalance, selectedToken.decimals))

          if (manaTokenOnAssetChain && selectedToken && crossChainProvider && wallet) {
            // fee is paid with same token selected
            if (selectedToken.symbol === routeFeeCost.token.symbol) {
              canBuy = balance > Number(fromAmount) + Number(routeFeeCost.totalCost)
              if (!canBuy) {
                setInsufficientToken(selectedToken)
              }
            } else {
              const networkProvider = await getNetworkProvider(Number(routeFeeCost.token.chainId))
              const provider = new ethers.providers.Web3Provider(networkProvider)
              const balanceNativeTokenWei = await provider.getBalance(wallet.address)
              const canPayForGas = balanceNativeTokenWei.gte(ethers.utils.parseEther(routeFeeCost.totalCost))
              canBuy = canPayForGas && balance > Number(fromAmount)
              if (!canBuy) {
                setInsufficientToken(balance < Number(fromAmount) ? selectedToken : routeFeeCost.token)
              }
            }
          }
        }
        setCanBuyAsset(canBuy)
      }
    })()
  }, [
    asset,
    crossChainProvider,
    fromAmount,
    price,
    price,
    useCredits,
    providerTokens,
    routeFeeCost,
    selectedChain,
    selectedToken,
    selectedTokenBalance,
    wallet
  ])

  const handleCrossChainBuy = useCallback(() => {
    if (route && crossChainProvider && crossChainProvider.isLibInitialized()) {
      // Get a new quote instead of buying with an expired one, so the buyer sees the new amounts and confirms again
      if (isRouteExpired()) {
        refetchRoute()
        return
      }
      onBuyCrossChain(route)
    }
  }, [crossChainProvider, onBuyCrossChain, route, isRouteExpired, refetchRoute])

  const renderSwitchNetworkButton = useCallback(() => {
    return (
      <Button
        fluid
        inverted
        className={styles.switchNetworkButton}
        disabled={isSwitchingNetwork}
        data-testid={SWITCH_NETWORK_BUTTON_TEST_ID}
        onClick={() => onSwitchNetwork(selectedChain)}
      >
        {isSwitchingNetwork ? (
          <>
            <Loader inline active size="tiny" />
            {isUsingMagic ? t('buy_with_crypto_modal.switching_network') : t('buy_with_crypto_modal.confirm_switch_network')}
          </>
        ) : (
          t('buy_with_crypto_modal.switch_network', {
            chain: selectedProviderChain?.networkName
          })
        )}
      </Button>
    )
  }, [isSwitchingNetwork, onSwitchNetwork, selectedProviderChain, selectedChain, isUsingMagic])

  const handleBuyWithCard = useCallback(() => {
    if (onBuyWithCard) {
      onBuyWithCard()
    }
  }, [onBuyWithCard])

  const renderGetMANAButton = useCallback(() => {
    return (
      <>
        <Button
          fluid
          primary
          data-testid={GET_MANA_BUTTON_TEST_ID}
          loading={isFetchingBalance || isBuyingAsset}
          onClick={() => {
            onGetMana()
            onClose()
          }}
        >
          {t('buy_with_crypto_modal.get_mana')}
        </Button>
        {onBuyWithCard && (
          <Button
            inverted
            fluid
            data-testid={BUY_WITH_CARD_TEST_ID}
            disabled={isBuyingAsset}
            loading={isBuyingAsset}
            onClick={handleBuyWithCard}
          >
            <Icon name="credit card outline" />
            {t(`buy_with_crypto_modal.buy_with_card`)}
          </Button>
        )}
      </>
    )
  }, [isFetchingBalance, isBuyingAsset, asset.chainId, isLoadingAuthorization, onBuyWithCard, handleBuyWithCard, onGetMana, onClose])

  const onPayWithCredits = useCallback(() => {
    if (onBuyWithCredits) {
      onBuyWithCredits(BigInt(price))
    }
  }, [onBuyWithCredits, price])

  const renderBuyNowButton = useCallback(() => {
    const onClick =
      useCredits && asset.data.ens && onBuyWithCredits
        ? onPayWithCredits
        : shouldUseCrossChainProvider
          ? handleCrossChainBuy
          : onBuyNatively

    let buttonText: string | null = null
    if (isFetchingRoute) {
      buttonText = null
    } else if (isBuyingAsset) {
      buttonText = isUsingMagic ? t('buy_with_crypto_modal.buying_asset') : t('buy_with_crypto_modal.confirm_transaction')
    } else if (isLoadingAuthorization) {
      buttonText = t('buy_with_crypto_modal.authorizing_purchase')
    } else {
      buttonText = t('buy_with_crypto_modal.buy_now')
    }

    return (
      <>
        <Button
          fluid
          primary
          data-testid={BUY_NOW_BUTTON_TEST_ID}
          disabled={(selectedToken?.symbol !== 'MANA' && !route) || isFetchingRoute || isBuyingAsset || isLoadingAuthorization}
          loading={isFetchingBalance}
          onClick={onClick}
        >
          <>
            {isBuyingAsset || isLoadingAuthorization || isFetchingRoute ? <Loader inline active size="tiny" /> : null}
            {buttonText}
          </>
        </Button>
      </>
    )
  }, [
    route,
    selectedToken,
    isFetchingRoute,
    isBuyingAsset,
    isLoadingAuthorization,
    isFetchingBalance,
    isUsingMagic,
    onBuyNatively,
    handleCrossChainBuy,
    shouldUseCrossChainProvider,
    useCredits,
    asset.data.ens,
    onBuyWithCredits
  ])

  const renderMainActionButton = useCallback(() => {
    if (isIAP) {
      const isBuying = isBuyingAsset || isLoadingAuthorization
      return (
        <Button
          fluid
          primary
          disabled={!wallet || isBuying}
          loading={isBuying}
          // Follows the payment source this screen presents, not whichever callback happens to be
          // supplied: `onBuyWithCredits` exists on the ENS claim path regardless of what the buyer
          // selected, so keying off its presence alone settled through credits even when they chose
          // MANA. Where it is absent — wearables, emotes — `onBuyNatively` applies credits itself
          // from the same flag.
          onClick={useCredits && onBuyWithCredits ? onPayWithCredits : onBuyNatively}
        >
          {isBuying ? t('buy_with_crypto_modal.buying_asset') : t('buy_with_crypto_modal.buy_now')}
        </Button>
      )
    }

    const hasEnoughCredits =
      useCredits &&
      credits &&
      credits.totalCredits &&
      ethers.BigNumber.from(credits.totalCredits.toString()).gte(ethers.BigNumber.from(price))

    if (wallet && selectedToken && canBuyAsset !== undefined) {
      // if can't buy Get Mana and Buy With Card buttons
      // BUT if using credits and has enough, allow checkout
      if (!canBuyAsset && !hasEnoughCredits) {
        return renderGetMANAButton()
      }

      // for any token other than MANA, it user needs to be connected on the origin chain
      if (selectedToken.symbol !== 'MANA') {
        return selectedChain === wallet.chainId ? renderBuyNowButton() : renderSwitchNetworkButton()
      }

      // for L1 NFTs
      if (asset.network === Network.ETHEREUM && !isCreditsTransaction) {
        // if tries to buy with ETH MANA and connected to other network, should switch to ETH network to pay directly
        return selectedToken.symbol === 'MANA' &&
          (wallet.network as Network) !== Network.ETHEREUM &&
          getNetwork(selectedChain) === Network.ETHEREUM
          ? renderSwitchNetworkButton()
          : renderBuyNowButton()
      }

      // for L2 NFTs paying with MANA
      // And connected to MATIC, should render the buy now button otherwise check if a meta tx is available
      if (getNetwork(selectedChain) === Network.MATIC) {
        return (wallet.network as Network) === Network.MATIC
          ? renderBuyNowButton()
          : hasLowPriceForMetaTx
            ? renderSwitchNetworkButton() // switch to MATIC to pay for the gas
            : renderBuyNowButton()
      }

      // Paying with MANA from another chain (cross-chain MANA→MANA via the provider): the wallet
      // must be on the route's source chain before buying. The cross-chain SDK executes the
      // source swap+bridge there and queries the source token's balanceOf on that chain — if the
      // wallet is on the destination chain instead, the call hits a chain where the source MANA
      // has no code and fails with a cryptic "balanceOf returned 0x" decode error. Gate it like
      // the non-MANA branch above.
      return selectedChain === wallet.chainId ? renderBuyNowButton() : renderSwitchNetworkButton()
    } else if (!route && routeFailed) {
      // can't buy Get Mana and Buy With Card buttons
      return renderGetMANAButton()
    }
  }, [
    isIAP,
    wallet,
    selectedToken,
    canBuyAsset,
    route,
    asset,
    price,
    price,
    routeFailed,
    selectedChain,
    hasLowPriceForMetaTx,
    renderBuyNowButton,
    renderSwitchNetworkButton,
    renderGetMANAButton,
    useCredits,
    credits,
    isCreditsTransaction,
    onPayWithCredits
  ])

  const onTokenOrChainSelection = useCallback(
    (selectedOption: Token | ChainData) => {
      setShowChainSelector(false)
      setShowTokenSelector(false)

      if (isToken(selectedOption)) {
        abortControllerRef.current.abort()

        const selectedToken = providerTokens.find(
          t => t.address === selectedOption.address && t.chainId === selectedChain.toString()
        ) as Token
        // reset all fields
        setSelectedToken(selectedToken)
        setCanBuyAsset(undefined)
        abortControllerRef.current = new AbortController()
        analytics?.track(events.CROSS_CHAIN_TOKEN_SELECTION, {
          selectedToken,
          category: asset.category
        })
      } else {
        setSelectedChain(Number(selectedOption.chainId) as ChainId)
        const manaDestinyChain = providerTokens.find(t => t.symbol === 'MANA' && t.chainId === selectedOption.chainId)
        // set the selected token on the new chain selected to MANA or the first one found
        const selectedToken = providerTokens.find(t => t.chainId === selectedOption.chainId)
        const token = manaDestinyChain || selectedToken
        if (token) {
          setSelectedToken(token)
        }

        analytics?.track(events.CROSS_CHAIN_CHAIN_SELECTION, {
          selectedChain: selectedOption.chainId
        })
      }
    },
    [analytics, providerTokens, selectedChain]
  )

  const renderModalNavigation = useCallback(() => {
    if (showChainSelector || showTokenSelector) {
      return (
        <ModalNavigation
          title={t(`buy_with_crypto_modal.token_and_chain_selector.select_${showChainSelector ? 'chain' : 'token'}`)}
          onBack={() => {
            setShowChainSelector(false)
            setShowTokenSelector(false)
          }}
        />
      )
    }

    // The cross-chain credit states (polling / success / failed) render their own content
    // and actions, so suppress the default back/close navigation. Polling shows a title;
    // the terminal success/failed views let their own content carry the message.
    if (isPollingCrossChain) {
      return (
        <ModalNavigation
          title={t('buy_with_crypto_modal.cross_chain_polling.title', {
            name: asset.name,
            b: (children: React.ReactNode) => <b>{children}</b>
          })}
        />
      )
    }

    if (isCrossChainSucceeded || isCrossChainFailed) {
      return <ModalNavigation title="" />
    }

    return (
      <ModalNavigation
        title={t('buy_with_crypto_modal.title', {
          name: asset.name,
          b: (children: React.ReactNode) => <b>{children}</b>
        })}
        onBack={!isBuyingAsset ? onGoBack : undefined}
        onClose={!isBuyingAsset ? onClose : undefined}
      />
    )
  }, [
    asset.name,
    onClose,
    onGoBack,
    showChainSelector,
    showTokenSelector,
    isBuyingAsset,
    isPollingCrossChain,
    isCrossChainSucceeded,
    isCrossChainFailed
  ])

  const renderCrossChainPollingContent = useCallback(() => {
    if (!creditsClaimProgress) return null

    // Friendly, non-technical step copy. 'consuming' = origin tx mining (spending credits),
    // 'registering' = bridged and finalizing the NAME on the destination.
    const isConsuming = creditsClaimProgress.stage === 'consuming'
    const title = isConsuming
      ? t('buy_with_crypto_modal.cross_chain_polling.consuming_title', { fallback: 'Consuming your credits' })
      : t('buy_with_crypto_modal.cross_chain_polling.registering_title', { fallback: 'Registering your NAME' })
    const description = isConsuming
      ? t('buy_with_crypto_modal.cross_chain_polling.consuming_description', {
          fallback: 'Hang tight — this only takes a moment.'
        })
      : t('buy_with_crypto_modal.cross_chain_polling.registering_description', {
          fallback: 'Almost done — finishing up your purchase.'
        })

    return (
      <div className={styles.crossChainPollingContainer} data-testid={CROSS_CHAIN_POLLING_TEST_ID}>
        <div className={styles.crossChainPollingContent}>
          <Loader active size="large" inline />
          <h3 className={styles.crossChainPollingTitle}>{title}</h3>
          <p className={styles.crossChainPollingDescription}>{description}</p>
          {/* Subtle, non-technical link to view the on-chain transaction. */}
          <a
            href={creditsClaimProgress.coralScanUrl}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.coralScanLink}
            data-testid={CORAL_SCAN_LINK_TEST_ID}
          >
            <Icon name="external alternate" />
            {t('buy_with_crypto_modal.cross_chain_polling.view_transaction', { fallback: 'View transaction' })}
          </a>
          <p className={styles.crossChainPollingNote}>{t('buy_with_crypto_modal.cross_chain_polling.note')}</p>
        </div>
      </div>
    )
  }, [creditsClaimProgress])

  const translationPageDescriptorId = compact([
    'mint',
    isWearableOrEmote(asset) ? (isBuyWithCardPage ? 'with_card' : 'with_mana') : null,
    'page'
  ]).join('_')

  const location = useLocation()
  const history = useHistory()

  const handleOnClose = useCallback(() => {
    const search = new URLSearchParams(location.search)
    const hasModalQueryParam = search.get('buyWithCrypto')
    if (hasModalQueryParam) {
      search.delete('buyWithCrypto')
      history.replace({
        search: search.toString()
      })
    }
    // Clear any failed claim progress so a future open starts clean (not on the failed view).
    onClearCreditsClaimProgress?.()
    onClose()
  }, [history, location.search, onClose, onClearCreditsClaimProgress])

  // Retry a failed credits claim: clear the failed progress, then re-trigger the
  // same credits payment flow (re-fetches a fresh route + re-signs + re-submits).
  const handleTryAgainCreditsClaim = useCallback(() => {
    onClearCreditsClaimProgress?.()
    onPayWithCredits()
  }, [onClearCreditsClaimProgress, onPayWithCredits])

  const handleCloseCreditsClaimModal = useCallback(() => {
    handleOnClose()
  }, [handleOnClose])

  const renderCrossChainFailedContent = useCallback(() => {
    return (
      <div className={styles.crossChainPollingContainer} data-testid={CROSS_CHAIN_FAILED_TEST_ID}>
        <div className={styles.crossChainPollingContent}>
          <Icon name="warning circle" size="huge" color="red" />
          <h3 className={styles.crossChainPollingTitle}>
            {t('buy_with_crypto_modal.cross_chain_failed.title', { fallback: 'Something went wrong' })}
          </h3>
          <p className={styles.crossChainPollingDescription}>
            {t('buy_with_crypto_modal.cross_chain_failed.description', {
              fallback: "Your purchase didn't go through. Please try again."
            })}
          </p>
          <Button primary onClick={handleTryAgainCreditsClaim}>
            {t('buy_with_crypto_modal.cross_chain_failed.try_again', { fallback: 'Try again' })}
          </Button>
          <Button basic onClick={handleCloseCreditsClaimModal}>
            {t('buy_with_crypto_modal.cross_chain_failed.close', { fallback: 'Close' })}
          </Button>
        </div>
      </div>
    )
  }, [handleTryAgainCreditsClaim, handleCloseCreditsClaimModal])

  const renderCrossChainSuccessContent = useCallback(() => {
    if (!creditsClaimProgress) return null
    // Destination tx (where the NAME was registered) → Etherscan; origin tx → its scan URL.
    // Both links are deliberately neutral ("View transaction") — no chain/explorer jargon.
    const destinationTxUrl = creditsClaimProgress.destinationTxHash
      ? `https://etherscan.io/tx/${creditsClaimProgress.destinationTxHash}`
      : null

    return (
      <div className={styles.crossChainPollingContainer} data-testid={CROSS_CHAIN_SUCCESS_TEST_ID}>
        <div className={styles.crossChainPollingContent}>
          <Icon name="check circle" size="huge" color="green" />
          <h3 className={styles.crossChainPollingTitle}>
            {t('buy_with_crypto_modal.cross_chain_success.title', { fallback: 'Your NAME is ready!' })}
          </h3>
          <p className={styles.crossChainPollingDescription}>
            {t('buy_with_crypto_modal.cross_chain_success.description', {
              name: creditsClaimProgress.name,
              fallback: `${creditsClaimProgress.name}.dcl.eth is now yours.`
            })}
          </p>
          {destinationTxUrl ? (
            <a href={destinationTxUrl} target="_blank" rel="noopener noreferrer" className={styles.coralScanLink}>
              <Icon name="external alternate" />
              {t('buy_with_crypto_modal.cross_chain_polling.view_transaction', { fallback: 'View transaction' })}
            </a>
          ) : null}
          <Button primary onClick={handleCloseCreditsClaimModal}>
            {t('buy_with_crypto_modal.cross_chain_success.done', { fallback: 'Done' })}
          </Button>
        </div>
      </div>
    )
  }, [creditsClaimProgress, handleCloseCreditsClaimModal])

  const handleShowChainSelector = useCallback(() => {
    if (isPinnedToAssetChain) {
      return
    }
    setShowChainSelector(true)
  }, [isPinnedToAssetChain])

  const handleShowTokenSelector = useCallback(() => {
    if (isPinnedToAssetChain) {
      return
    }
    setShowTokenSelector(true)
  }, [isPinnedToAssetChain])

  const assetName = useMemo(() => {
    return asset.data.ens ? (
      <>
        <strong>{asset.name}</strong>.dcl.eth
      </>
    ) : (
      asset.name
    )
  }, [asset])

  const assetDescription = useMemo(() => {
    if (asset.data.ens) {
      return t('buy_with_crypto_modal.asset_description.ens')
    } else if (asset.data.emote) {
      return t('buy_with_crypto_modal.asset_description.emotes')
    } else if (asset.data.wearable) {
      return t('buy_with_crypto_modal.asset_description.wearables')
    } else if (asset.data.estate || asset.data.parcel) {
      return t('buy_with_crypto_modal.asset_description.land')
    } else {
      return t('buy_with_crypto_modal.asset_description.other')
    }
  }, [asset])

  return (
    <Modal size="tiny" onClose={isPollingCrossChain ? undefined : handleOnClose} className={styles.buyWithCryptoModal}>
      {renderModalNavigation()}
      <Modal.Content>
        <>
          {isPollingCrossChain ? (
            renderCrossChainPollingContent()
          ) : isCrossChainSucceeded ? (
            renderCrossChainSuccessContent()
          ) : isCrossChainFailed ? (
            renderCrossChainFailedContent()
          ) : showChainSelector || showTokenSelector ? (
            <div>
              {showChainSelector && wallet ? (
                <ChainAndTokenSelector
                  wallet={wallet}
                  currentChain={selectedChain}
                  chains={providerChains}
                  onSelect={onTokenOrChainSelection}
                />
              ) : null}
              {showTokenSelector && wallet ? (
                <ChainAndTokenSelector
                  wallet={wallet}
                  currentChain={selectedChain}
                  tokens={providerTokens}
                  onSelect={onTokenOrChainSelection}
                />
              ) : null}
            </div>
          ) : (
            <>
              <div className={styles.assetContainer}>
                <AssetImage asset={asset} isSmall strictEstateSelection={strictEstateSelection} />
                <div className={styles.assetDetails}>
                  <span className={styles.assetName}>{assetName}</span>
                  <span className={styles.assetDescription}>{assetDescription}</span>
                </div>
                <div className={styles.priceContainer}>
                  {presentsCredits ? (
                    <span className={styles.creditsPrice}>
                      <img src={CreditsIcon} alt="Credits" className={styles.creditsIcon} />
                      {formatWeiMANA(displayPrice)}
                    </span>
                  ) : (
                    <>
                      <Mana network={asset.network} inline withTooltip>
                        {isPriceApproximate ? t('pegged_mana_price.approximate', { amount: formatWeiMANA(price) }) : formatWeiMANA(price)}
                      </Mana>
                      <span className={styles.priceInUSD}>
                        <ManaToFiat mana={price} digits={4} />
                      </span>
                    </>
                  )}
                </div>
              </div>

              {!isIAP && (
                <PaymentSelector
                  price={price}
                  wallet={wallet}
                  isBuyingAsset={isBuyingAsset}
                  providerTokens={providerTokens}
                  selectedToken={selectedToken}
                  selectedChain={selectedChain}
                  shouldUseCrossChainProvider={shouldUseCrossChainProvider}
                  gasCost={gasCost}
                  isFetchingGasCost={isFetchingGasCost}
                  isFetchingBalance={isFetchingBalance}
                  selectedProviderChain={selectedProviderChain}
                  selectedTokenBalance={selectedTokenBalance}
                  onShowChainSelector={handleShowChainSelector}
                  onShowTokenSelector={handleShowTokenSelector}
                  isPinnedToAssetChain={isPinnedToAssetChain}
                  amountInSelectedToken={fromAmount}
                  route={route}
                  routeFeeCost={routeFeeCost}
                  useCredits={useCredits}
                  hasCredits={!!asset.data.ens && !!credits && credits.totalCredits > 0}
                />
              )}

              {isIAP ? (
                <>
                  <div className={styles.iapTotalContainer}>
                    <span>{t('buy_with_crypto_modal.total')}</span>
                    <span className={styles.creditsPrice}>
                      {presentsCredits ? <img src={CreditsIcon} alt="Credits" className={styles.creditsIcon} /> : null}
                      {presentsCredits ? (
                        formatWeiMANA(displayPrice)
                      ) : (
                        <Mana network={asset.network} inline withTooltip>
                          {isPriceApproximate
                            ? t('pegged_mana_price.approximate', { amount: formatWeiMANA(displayPrice) })
                            : formatWeiMANA(displayPrice)}
                        </Mana>
                      )}
                    </span>
                  </div>
                  {/* Anchor the Checkout button directly below the Total so the flow reads
                      items → total → checkout (#2306). For non-IAP the button stays pinned to
                      the modal footer via Modal.Actions below. */}
                  <div className={styles.iapCheckoutButton}>{renderMainActionButton()}</div>
                </>
              ) : (
                <PurchaseTotal
                  selectedToken={selectedToken}
                  price={price}
                  isPriceApproximate={isPriceApproximate}
                  useMetaTx={useMetaTx}
                  shouldUseCrossChainProvider={shouldUseCrossChainProvider}
                  route={route}
                  routeFeeCost={routeFeeCost}
                  fromAmount={fromAmount}
                  isLoading={isFetchingRoute || isFetchingGasCost || (shouldUseCrossChainProvider && !route)}
                  gasCost={gasCost}
                  manaTokenOnSelectedChain={manaTokenOnAssetChain}
                  routeTotalUSDCost={routeTotalUSDCost}
                />
              )}

              {selectedToken && shouldUseCrossChainProvider ? (
                <div className={styles.durationAndExchangeContainer}>
                  <div>
                    <span>
                      <Icon name="clock outline" /> {t('buy_with_crypto_modal.durations.transaction_duration')}{' '}
                    </span>
                    {route && route.route?.estimate?.estimatedRouteDuration !== undefined ? (
                      t(
                        `buy_with_crypto_modal.durations.${
                          route.route.estimate.estimatedRouteDuration === 0
                            ? 'fast'
                            : route.route.estimate.estimatedRouteDuration === 20
                              ? 'normal'
                              : 'slow'
                        }`
                      )
                    ) : (
                      <span className={classNames(styles.skeleton, styles.fromAmountUSDSkeleton)} />
                    )}
                  </div>
                  <div className={styles.exchangeContainer}>
                    <div className={styles.exchangeContainerLabel}>
                      <span className={styles.exchangeIcon} />
                      <span> {t('buy_with_crypto_modal.exchange_rate')} </span>
                    </div>
                    {route && route.route?.estimate?.exchangeRate && selectedToken ? (
                      <>
                        1 {selectedToken.symbol} = {route.route.estimate.exchangeRate.slice(0, 7)} MANA
                      </>
                    ) : (
                      <span className={classNames(styles.skeleton, styles.fromAmountUSDSkeleton)} />
                    )}
                  </div>
                </div>
              ) : null}

              {selectedToken &&
              shouldUseCrossChainProvider &&
              asset.network === Network.MATIC && // and it's buying a MATIC asset
              !isPriceTooLow(price) ? (
                <span className={styles.rememberFreeTxs}>
                  {t('buy_with_crypto_modal.remember_transaction_fee_covered', {
                    covered: <span className={styles.feeCoveredFree}>{t('buy_with_crypto_modal.covered_for_you_by_dao')}</span>
                  })}
                </span>
              ) : null}

              {hasLowPriceForMetaTx && !isBuyWithCardPage && useMetaTx ? (
                <span className={styles.warning} data-testid={PRICE_TOO_LOW_TEST_ID}>
                  {' '}
                  {t('buy_with_crypto_modal.price_too_low', {
                    learn_more: (
                      <a
                        href="https://docs.decentraland.org/blockchain-integration/transactions-in-polygon#why-do-i-have-to-cover-the-transaction-fees-for-items-that-cost-less-than-1-mana"
                        target="_blank"
                        rel="noreferrer"
                      >
                        {/* TODO: add this URL */}
                        <u> {t('buy_with_crypto_modal.learn_more')} </u>
                      </a>
                    )
                  })}
                </span>
              ) : null}
              {canBuyAsset === false && !isFetchingBalance && !isFetchingRoute ? (
                <span className={styles.warning}>
                  {t('buy_with_crypto_modal.insufficient_funds', {
                    token: insufficientToken?.symbol || 'MANA',
                    orPayWithOtherToken: (text: string) => (!onBuyWithCard ? <span>{text}</span> : undefined),
                    card: (text: string) => (onBuyWithCard ? <span>{text}</span> : undefined)
                  })}
                </span>
              ) : null}
              {funding && (
                <details className={styles.manaFunding} key={selectedChain}>
                  <summary>{t('buy_with_crypto_modal.funding.title', { network: funding.network })}</summary>
                  <p>{t('buy_with_crypto_modal.funding.notice')}</p>
                  <a href={funding.swap} target="_blank" rel="noopener noreferrer">
                    {t('buy_with_crypto_modal.funding.swap', { token: funding.token })}
                  </a>
                  <a href={funding.bridge} target="_blank" rel="noopener noreferrer">
                    {t('buy_with_crypto_modal.funding.bridge', { network: funding.network })}
                  </a>
                  <a href={funding.bnbBridge} target="_blank" rel="noopener noreferrer">
                    {t('buy_with_crypto_modal.funding.bnbBridge', { network: funding.network })}
                  </a>
                </details>
              )}
              {routeFailed && selectedToken ? (
                <span className={styles.warning}>
                  {' '}
                  {t('buy_with_crypto_modal.route_unavailable', {
                    token: selectedToken.symbol
                  })}
                </span>
              ) : null}
            </>
          )}
        </>
      </Modal.Content>
      {showChainSelector || showTokenSelector || isPollingCrossChain || isCrossChainFailed || isCrossChainSucceeded || isIAP ? null : (
        <Modal.Actions>
          <div className={classNames(styles.buttons, isWearableOrEmote(asset) && 'with-mana')}>{renderMainActionButton()}</div>
          {isWearableOrEmote(asset) && isBuyWithCardPage ? (
            <CardPaymentsExplanation translationPageDescriptorId={translationPageDescriptorId} />
          ) : null}
        </Modal.Actions>
      )}
    </Modal>
  )
}

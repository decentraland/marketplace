import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BigNumber, ethers } from 'ethers'
import { ChainId, Item, Network, Order } from '@dcl/schemas'
import { getNetwork } from '@dcl/schemas/dist/dapps/chain-id'
import { getNetworkProvider } from 'decentraland-dapps/dist/lib'
import { getAnalytics } from 'decentraland-dapps/dist/modules/analytics'
import { TradeService } from 'decentraland-dapps/dist/modules/trades/TradeService'
import { Wallet } from 'decentraland-dapps/dist/modules/wallet'
import type { CrossChainProvider, Route, RouteResponse, Token } from 'decentraland-transactions/crossChain'
import { ContractName, getContract } from 'decentraland-transactions'
import { API_SIGNER } from '../../../lib/api'
import { NFT } from '../../../modules/nft/types'
import { MARKETPLACE_SERVER_URL } from '../../../modules/vendor/decentraland'
import * as events from '../../../utils/events'
import { assertTradeOfItem, assertTradeOfOrder } from '../../../utils/reviewedTrade'
import { getOnChainTrade } from '../../../utils/trades'
import { estimateBuyNftGas, estimateMintNftGas, estimateNameMintingGas, formatPrice, getShouldUseMetaTx, getTokenBalance } from './utils'

export const NATIVE_TOKEN = '0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
// Squid asks for a new quote every 20 seconds, and sends each one with an expiry of 30.
export const ROUTE_REFRESH_INTERVAL = 20 * 1000
export const ROUTE_MAX_AGE = 30 * 1000

export const useShouldUseCrossChainProvider = (selectedToken: Token, assetNetwork: Network) => {
  return useMemo(
    () =>
      !(
        (selectedToken.symbol === 'MANA' &&
          getNetwork(parseInt(selectedToken.chainId) as ChainId) === Network.MATIC &&
          assetNetwork === Network.MATIC) || // MANA selected and it's sending the tx from MATIC
        (selectedToken.symbol === 'MANA' &&
          getNetwork(parseInt(selectedToken.chainId) as ChainId) === Network.ETHEREUM &&
          assetNetwork === Network.ETHEREUM)
      ), // MANA selected and it's connected to ETH and buying a L1 NFT
    [assetNetwork, selectedToken]
  )
}

export type TokenBalance = {
  isFetchingBalance: boolean
  tokenBalance: BigNumber | undefined
}

// Retrieves the token balance for the selected token in the selected chain for the user's address
export const useTokenBalance = (selectedToken: Token, selectedChain: ChainId, address: string | undefined | null): TokenBalance => {
  const [isFetchingBalance, setIsFetchingBalance] = useState(false)
  const [selectedTokenBalance, setSelectedTokenBalance] = useState<BigNumber>()

  // fetch selected token balance & price
  useEffect(() => {
    let cancel = false
    void (async () => {
      try {
        setIsFetchingBalance(true)
        if (
          selectedToken.symbol !== 'MANA' && // mana balance is already available in the wallet
          address
        ) {
          const balance = await getTokenBalance(selectedToken, selectedChain, address)
          if (!cancel) {
            setSelectedTokenBalance(balance)
          }
        }
      } catch (error) {
        console.error('Error getting balance: ', error)
      } finally {
        if (!cancel) {
          setIsFetchingBalance(false)
        }
      }
    })()
    return () => {
      cancel = true
    }
  }, [selectedToken, selectedChain, address])

  return { isFetchingBalance, tokenBalance: selectedTokenBalance }
}

export type GasCostValues = {
  total: string
  token: Token | undefined
  totalUSDPrice: number | undefined
}

export type GasCost = {
  gasCost: GasCostValues | undefined
  isFetchingGasCost: boolean
}

const useGasCost = (
  assetNetwork: Network,
  nativeChainToken: Token | undefined,
  selectedChain: ChainId,
  shouldUseCrossChainProvider: boolean,
  wallet: Wallet | undefined | null,
  estimateTransactionGas: () => Promise<BigNumber | undefined>
): GasCost => {
  const [gasCost, setGasCost] = useState<GasCostValues>()
  const [isFetchingGasCost, setIsFetchingGasCost] = useState(false)

  useEffect(() => {
    const calculateGas = async () => {
      try {
        setIsFetchingGasCost(true)
        const networkProvider = await getNetworkProvider(selectedChain)
        const provider = new ethers.providers.Web3Provider(networkProvider)
        const gasPrice: BigNumber = await provider.getGasPrice()
        const estimation = await estimateTransactionGas()

        if (estimation) {
          const total = estimation.mul(gasPrice)
          const totalUSDPrice = nativeChainToken?.usdPrice ? nativeChainToken.usdPrice * +ethers.utils.formatEther(total) : undefined

          setGasCost({
            token: nativeChainToken,
            total: ethers.utils.formatEther(total),
            totalUSDPrice
          })
        }
        setIsFetchingGasCost(false)
      } catch (error) {
        setIsFetchingGasCost(false)
      }
    }

    if (!shouldUseCrossChainProvider && wallet && nativeChainToken && getNetwork(wallet.chainId) === assetNetwork) {
      void calculateGas()
    } else {
      setGasCost(undefined)
    }
  }, [assetNetwork, estimateTransactionGas, nativeChainToken, selectedChain, shouldUseCrossChainProvider, wallet])

  return { gasCost, isFetchingGasCost }
}

export const useMintingNftGasCost = (
  item: Item,
  selectedToken: Token,
  chainNativeToken: Token | undefined,
  wallet: Wallet | null
): GasCost => {
  const chainId = parseInt(selectedToken.chainId) as ChainId

  const estimateGas = useCallback(
    () => (wallet ? estimateMintNftGas(chainId, wallet, item) : Promise.resolve(undefined)),
    [chainId, wallet, item]
  )
  const shouldUseCrossChainProvider = useShouldUseCrossChainProvider(selectedToken, item.network)

  return useGasCost(item.network, chainNativeToken, chainId, shouldUseCrossChainProvider, wallet, estimateGas)
}

export const useBuyNftGasCost = (
  nft: NFT,
  order: Order,
  selectedToken: Token,
  chainNativeToken: Token | undefined,
  wallet: Wallet | null,
  fingerprint?: string
): GasCost => {
  const chainId = parseInt(selectedToken.chainId) as ChainId

  const estimateGas = useCallback(
    () =>
      wallet && (!nft.data.estate || (!!nft.data.estate && !!fingerprint))
        ? estimateBuyNftGas(chainId, wallet, nft, order, fingerprint)
        : Promise.resolve(undefined),
    [chainId, wallet, order, nft, fingerprint]
  )
  const shouldUseCrossChainProvider = useShouldUseCrossChainProvider(selectedToken, order.network)

  return useGasCost(order.network, chainNativeToken, chainId, shouldUseCrossChainProvider, wallet, estimateGas)
}

export const useNameMintingGasCost = (name: string, selectedToken: Token, chainNativeToken: Token | undefined, wallet: Wallet | null) => {
  const chainId = parseInt(selectedToken.chainId) as ChainId

  const estimateGas = useCallback(
    () => (wallet?.address ? estimateNameMintingGas(name, chainId, wallet?.address) : Promise.resolve(undefined)),
    [name, chainId, wallet?.address]
  )

  const shouldUseCrossChainProvider = useShouldUseCrossChainProvider(selectedToken, Network.ETHEREUM)

  return useGasCost(Network.ETHEREUM, chainNativeToken, chainId, shouldUseCrossChainProvider, wallet, estimateGas)
}

export const useCrossChainMintNftRoute = (
  item: Item,
  /**
   * MANA wei to land on the destination chain. Separate from `item.price`, which on a USD-pegged listing is
   * USD wei and would route the wrong amount. See `useCheckoutPriceInMana`.
   */
  priceInMana: string,
  /** Whether the price was shown as USD-pegged. The trade has to be priced in the unit that was shown. */
  isUSDPegged: boolean,
  assetChainId: ChainId,
  selectedToken: Token,
  selectedChain: ChainId,
  providerTokens: Token[],
  crossChainProvider: CrossChainProvider | undefined,
  wallet: Wallet | null
) => {
  const getMintNFTRoute = useCallback(
    (fromAddress: string, fromAmount: string, fromChain: ChainId, fromToken: string, crossChainProvider: CrossChainProvider) =>
      crossChainProvider.getMintNFTRoute({
        fromAddress,
        fromAmount,
        fromToken,
        fromChain,
        toAmount: priceInMana,
        toChain: item.chainId,
        item: {
          collectionAddress: item.contractAddress,
          itemId: item.itemId,
          price: priceInMana,
          tradeId: item.tradeId
        },
        fetchTradeData: async () => {
          const trade = await new TradeService(API_SIGNER, MARKETPLACE_SERVER_URL, () => undefined).fetchTrade(item.tradeId as string)
          // The route is built around this trade and ends at its `contract`, so it has to be the one behind
          // the item being reviewed: the same item, for the same price and unit, on a marketplace of its chain.
          assertTradeOfItem(trade, item, isUSDPegged)
          return {
            marketplaceAddress: trade.contract,
            onChainTrade: getOnChainTrade(trade, fromAddress)
          }
        }
      }),
    [item, isUSDPegged]
  )

  return useCrossChainRoute(
    priceInMana,
    assetChainId,
    selectedToken,
    selectedChain,
    providerTokens,
    crossChainProvider,
    wallet,
    getMintNFTRoute
  )
}

export const useCrossChainBuyNftRoute = (
  order: Order,
  /** MANA wei to land on the destination chain — see the note on {@link useCrossChainMintNftRoute}. */
  priceInMana: string,
  /** Whether the price was shown as USD-pegged — see the note on {@link useCrossChainMintNftRoute}. */
  isUSDPegged: boolean,
  assetChainId: ChainId,
  selectedToken: Token,
  selectedChain: ChainId,
  providerTokens: Token[],
  crossChainProvider: CrossChainProvider | undefined,
  wallet: Wallet | null,
  slippage: number
): CrossChainRoute => {
  const getBuyNftRoute = useCallback(
    (fromAddress: string, fromAmount: string, fromChain: ChainId, fromToken: string, crossChainProvider: CrossChainProvider) =>
      crossChainProvider.getBuyNFTRoute({
        fromAddress,
        fromAmount,
        fromChain,
        fromToken,
        toAmount: priceInMana,
        toChain: order.chainId,
        order,
        fetchTradeData:
          order.tradeId && wallet?.address
            ? async () => {
                const trade = await new TradeService(API_SIGNER, MARKETPLACE_SERVER_URL, () => undefined).fetchTrade(
                  order.tradeId as string
                )
                // The route is built around this trade and ends at its `contract`, so it has to be the one
                // behind the order being reviewed: the same token, for the same price and unit, on a
                // marketplace of its chain.
                assertTradeOfOrder(trade, order, isUSDPegged)
                return {
                  marketplaceAddress: trade.contract,
                  onChainTrade: getOnChainTrade(trade, wallet.address)
                }
              }
            : undefined,
        slippage
      }),
    [order, isUSDPegged]
  )

  return useCrossChainRoute(
    priceInMana,
    assetChainId,
    selectedToken,
    selectedChain,
    providerTokens,
    crossChainProvider,
    wallet,
    getBuyNftRoute
  )
}

export const useCrossChainNameMintingRoute = (
  name: string,
  price: string,
  assetChainId: ChainId,
  selectedToken: Token,
  selectedChain: ChainId,
  providerTokens: Token[],
  crossChain: CrossChainProvider | undefined,
  wallet: Wallet | null,
  withCredits: boolean
) => {
  const getMintingNameRoute = useCallback(
    (fromAddress: string, fromAmount: string, fromChain: ChainId, fromToken: string, crossChainProvider: CrossChainProvider) =>
      crossChainProvider.getRegisterNameRoute({
        name,
        fromAddress,
        fromAmount,
        fromChain,
        fromToken,
        toAmount: price,
        toChain: assetChainId
      }),
    [name, assetChainId, price]
  )
  return useCrossChainRoute(
    price,
    assetChainId,
    selectedToken,
    selectedChain,
    providerTokens,
    crossChain,
    wallet,
    getMintingNameRoute,
    withCredits
  )
}

export type RouteFeeCost = {
  token: Token
  gasCostWei: BigNumber
  gasCost: string
  feeCost: string
  feeCostWei: BigNumber
  totalCost: string
}

export type CrossChainRoute = {
  route: Route | undefined
  fromAmount: string | undefined
  routeFeeCost: RouteFeeCost | undefined
  routeTotalUSDCost: number | undefined
  isFetchingRoute: boolean
  routeFailed: boolean
  /** Whether the quote is too old to be executed. */
  isRouteExpired: () => boolean
  /** Drops the current quote and gets a new one, going through the loading state. */
  refetchRoute: () => void
  /** Replaces the quote every ROUTE_REFRESH_INTERVAL, without a loading state, until the returned function is called. */
  keepRouteFresh: () => () => void
}

const useCrossChainRoute = (
  price: string,
  assetChainId: ChainId,
  selectedToken: Token,
  selectedChain: ChainId,
  providerTokens: Token[],
  crossChainProvider: CrossChainProvider | undefined,
  wallet: Wallet | null,
  getRoute: (
    fromAddress: string,
    fromAmount: string,
    fromChain: ChainId,
    fromToken: string,
    crossChainProvider: CrossChainProvider
  ) => Promise<Route>,
  withCredits = false
): CrossChainRoute => {
  const [isFetchingRoute, setIsFetchingRoute] = useState(false)
  const [routeFailed, setRouteFailed] = useState(false)
  const [fromAmount, setFromAmount] = useState<string>()
  const [route, setRoute] = useState<Route>()
  const abortControllerRef = useRef(new AbortController())
  const routeFetchedAt = useRef(0)
  const destinationChainMANAContractAddress = useMemo(() => getContract(ContractName.MANAToken, assetChainId).address, [assetChainId])

  const calculateRoute = useCallback(
    async (isBackgroundRefresh = false) => {
      // Only the latest request is allowed to change what the buyer sees
      abortControllerRef.current.abort()
      abortControllerRef.current = new AbortController()
      const signal = abortControllerRef.current.signal
      const providerMANA = providerTokens.find(
        t => t.address.toLocaleLowerCase() === destinationChainMANAContractAddress.toLocaleLowerCase()
      )
      if (!crossChainProvider || !crossChainProvider.isLibInitialized() || !wallet || !providerMANA) {
        return
      }
      try {
        if (!isBackgroundRefresh) {
          setRoute(undefined)
          setIsFetchingRoute(true)
          setRouteFailed(false)
        }
        const fromAmountParams = {
          fromToken: selectedToken,
          toAmount: ethers.utils.formatEther(price),
          toToken: providerMANA
        }
        const fromAmount = Number(await crossChainProvider.getFromAmount(fromAmountParams)).toFixed(6)
        if (signal.aborted) {
          return
        }
        // While refreshing, the amount on screen has to stay the one of the route that would be executed
        if (!isBackgroundRefresh) {
          setFromAmount(fromAmount)
        }

        const fromAmountWei = ethers.utils.parseUnits(fromAmount.toString(), selectedToken.decimals).toString()

        const route: RouteResponse | undefined = await getRoute(
          wallet.address,
          fromAmountWei,
          selectedChain,
          selectedToken.address,
          crossChainProvider
        )

        if (route && !signal.aborted) {
          routeFetchedAt.current = Date.now()
          setRoute(route)
          // decentraland-transactions may bump fromAmount internally to guarantee
          // route.estimate.toAmountMin >= destination price after cross-chain
          // swap slippage, so reflect the actual amount in the UI.
          const actualFromAmount = ethers.utils.formatUnits(route.route.params.fromAmount, selectedToken.decimals)
          setFromAmount(Number(actualFromAmount).toFixed(6))
        }
      } catch (error) {
        if (signal.aborted) {
          return
        }
        console.error('Error while getting Route: ', error)
        // A failed refresh goes unnoticed: it keeps the current route, which can't be executed once it expires
        if (!isBackgroundRefresh) {
          getAnalytics()?.track(events.ERROR_GETTING_ROUTE, {
            error,
            selectedToken,
            selectedChain
          })
          setRouteFailed(true)
        }
      } finally {
        if (!signal.aborted) {
          setIsFetchingRoute(false)
        }
      }
    },
    // Only the address of the wallet: the object is a new one each time the balances are read
    [crossChainProvider, price, providerTokens, selectedChain, selectedToken, wallet?.address]
  )

  const isRouteExpired = useCallback(() => Date.now() - routeFetchedAt.current >= ROUTE_MAX_AGE, [])

  const refetchRoute = useCallback(() => void calculateRoute(), [calculateRoute])

  const keepRouteFresh = useCallback(() => {
    let refreshAbortController: AbortController | undefined
    const refresh = () => {
      if (!document.hidden) {
        void calculateRoute(true)
        refreshAbortController = abortControllerRef.current
      }
    }
    // Makes up for the refreshes missed during a purchase that was cancelled, or while the page was hidden
    const refreshIfOverdue = () => {
      if (Date.now() - routeFetchedAt.current >= ROUTE_REFRESH_INTERVAL) {
        refresh()
      }
    }

    refreshIfOverdue()
    const interval = setInterval(refresh, ROUTE_REFRESH_INTERVAL)
    document.addEventListener('visibilitychange', refreshIfOverdue)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', refreshIfOverdue)
      // Only the refresh: by now the current request can be another one, like the one of refetchRoute
      refreshAbortController?.abort()
    }
  }, [calculateRoute])

  const useMetaTx = useMemo(() => {
    return (
      !!wallet &&
      getShouldUseMetaTx(assetChainId, selectedChain, selectedToken.address, destinationChainMANAContractAddress, wallet.network)
    )
  }, [destinationChainMANAContractAddress, selectedChain, selectedToken, wallet])

  // Refresh the route every time the selected token changes
  useEffect(() => {
    // Abort the previous request and forget its route, which is for another payment
    abortControllerRef.current.abort()
    routeFetchedAt.current = Infinity // Without a route there's nothing to refresh, even if the last one was overdue
    setRoute(undefined)
    setIsFetchingRoute(false)
    setRouteFailed(false)

    if (!useMetaTx) {
      const isBuyingL1WithOtherTokenThanEthereumMANA =
        assetChainId === ChainId.ETHEREUM_MAINNET &&
        selectedToken.chainId !== ChainId.ETHEREUM_MAINNET.toString() &&
        selectedToken.symbol !== 'MANA'

      const isPayingWithOtherTokenThanMANA = selectedToken.symbol !== 'MANA'
      const isPayingWithMANAButFromOtherChain = selectedToken.symbol === 'MANA' && selectedToken.chainId !== assetChainId.toString()

      // The only cross-chain route to use credits is for NAMEs and it's calculated server-side
      if (
        (isBuyingL1WithOtherTokenThanEthereumMANA || isPayingWithOtherTokenThanMANA || isPayingWithMANAButFromOtherChain) &&
        !withCredits
      ) {
        void calculateRoute()
      }
    }
  }, [useMetaTx, selectedToken, selectedChain, assetChainId, calculateRoute])

  const routeFeeCost = useMemo(() => {
    if (route) {
      const {
        route: {
          estimate: { gasCosts, feeCosts }
        }
      } = route
      const totalGasCost = gasCosts.map(c => BigNumber.from(c.amount)).reduce((a, b) => a.add(b), BigNumber.from(0))
      const totalFeeCost = feeCosts.map(c => BigNumber.from(c.amount)).reduce((a, b) => a.add(b), BigNumber.from(0))
      const token = gasCosts[0].token
      return {
        token,
        gasCostWei: totalGasCost,
        gasCost: formatPrice(
          ethers.utils.formatUnits(totalGasCost, route.route.estimate.gasCosts[0].token.decimals),
          route.route.estimate.gasCosts[0].token
        ).toString(),
        feeCost: formatPrice(
          ethers.utils.formatUnits(totalFeeCost, route.route.estimate.gasCosts[0].token.decimals),
          route.route.estimate.gasCosts[0].token
        ).toString(),
        feeCostWei: totalFeeCost,
        totalCost: parseFloat(ethers.utils.formatUnits(totalGasCost.add(totalFeeCost), token.decimals)).toFixed(6)
      }
    }
  }, [route])

  const routeTotalUSDCost = useMemo(() => {
    if (route && routeFeeCost && fromAmount && selectedToken?.usdPrice) {
      const { feeCost, gasCost } = routeFeeCost
      const feeTokenUSDPrice = providerTokens.find(t => t.symbol === routeFeeCost.token.symbol)?.usdPrice
      return feeTokenUSDPrice
        ? feeTokenUSDPrice * (Number(gasCost) + Number(feeCost)) + selectedToken.usdPrice * Number(fromAmount)
        : undefined
    }
  }, [fromAmount, providerTokens, route, routeFeeCost, selectedToken.usdPrice])

  return {
    route,
    fromAmount,
    routeFeeCost,
    routeTotalUSDCost,
    isFetchingRoute,
    routeFailed,
    isRouteExpired,
    refetchRoute,
    keepRouteFresh
  }
}

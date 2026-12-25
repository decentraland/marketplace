import { act, renderHook, waitFor } from '@testing-library/react'
import ethersModule, { BigNumber, ethers } from 'ethers'
import { ChainId, Network, Order, Item, Trade, TradeAssetType, TradeType } from '@dcl/schemas'
import { getAnalytics } from 'decentraland-dapps/dist/modules/analytics'
import { TradeService } from 'decentraland-dapps/dist/modules/trades/TradeService'
import { Wallet } from 'decentraland-dapps/dist/modules/wallet'
import { CrossChainProvider, NATIVE_TOKEN, Route, Token } from 'decentraland-transactions/crossChain'
import { ContractName, getContract } from 'decentraland-transactions'
import { NFT } from '../../../modules/nft/types'
import * as events from '../../../utils/events'
import { ITEM_CHANGED_ERROR, LISTING_CHANGED_ERROR } from '../../../utils/reviewedTrade'
import {
  ROUTE_REFRESH_INTERVAL,
  useShouldUseCrossChainProvider,
  useNameMintingGasCost,
  useTokenBalance,
  useBuyNftGasCost,
  useMintingNftGasCost,
  useCrossChainNameMintingRoute,
  useCrossChainBuyNftRoute,
  useCrossChainMintNftRoute
} from './hooks'
import { estimateBuyNftGas, estimateMintNftGas, estimateNameMintingGas } from './utils'

// eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-explicit-any
jest.mock('ethers', () => ({
  ...jest.requireActual('ethers'),
  ethers: {
    // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
    ...jest.requireActual<typeof ethersModule>('ethers').ethers,
    Contract: function (address: string, abi: string[], provider: unknown) {
      return {
        address,
        abi,
        provider,
        balanceOf: () => Promise.resolve(BigNumber.from(3232))
      }
    },
    providers: {
      Web3Provider: function () {
        return {
          getGasPrice: () => Promise.resolve(BigNumber.from(4)),
          send: (method: string) => (method === 'eth_getBalance' ? Promise.resolve(BigNumber.from(3231)) : Promise.resolve(undefined))
        }
      }
    }
  }
}))

jest.mock('./utils', () => {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  return {
    ...jest.requireActual('./utils'),
    estimateNameMintingGas: jest.fn(),
    estimateMintNftGas: jest.fn(),
    estimateBuyNftGas: jest.fn()
  }
})

jest.mock('decentraland-dapps/dist/modules/analytics', () => ({
  ...jest.requireActual<typeof import('decentraland-dapps/dist/modules/analytics')>('decentraland-dapps/dist/modules/analytics'),
  getAnalytics: jest.fn()
}))

jest.mock('decentraland-dapps/dist/lib', () => {
  // eslint-disable-next-line @typescript-eslint/no-unsafe-return
  return {
    ...jest.requireActual('decentraland-dapps/dist/lib'),
    getNetworkProvider: () =>
      Promise.resolve({
        name: 'aProvider'
      })
  }
})

describe('when using the should use cross chain provider hook', () => {
  let selectedToken: Token

  describe('and the selected token is not mana', () => {
    beforeEach(() => {
      selectedToken = { symbol: 'ETH', chainId: '1', address: '0x1' } as Token
    })

    it('should return true', () => {
      const { result } = renderHook(() => useShouldUseCrossChainProvider(selectedToken, Network.ETHEREUM))
      expect(result.current).toBe(true)
    })
  })

  describe('and the selected token is mana', () => {
    let assetNetwork: Network

    beforeEach(() => {
      selectedToken = { symbol: 'MANA', chainId: '1', address: '0x1' } as Token
    })

    describe('and the asset network is not ethereum and the network for the selected chain is ethereum', () => {
      beforeEach(() => {
        assetNetwork = Network.MATIC
      })

      it('should return true', () => {
        const { result } = renderHook(() => useShouldUseCrossChainProvider(selectedToken, assetNetwork))
        expect(result.current).toBe(true)
      })
    })

    describe('and the asset network is matic and the network for the selected chain is not matic', () => {
      beforeEach(() => {
        assetNetwork = Network.MATIC
      })

      it('should return true', () => {
        const { result } = renderHook(() => useShouldUseCrossChainProvider(selectedToken, assetNetwork))
        expect(result.current).toBe(true)
      })
    })

    describe('and the asset network is ethereum', () => {
      beforeEach(() => {
        assetNetwork = Network.ETHEREUM
      })

      describe('and the network for the selected chain is not ethereum', () => {
        beforeEach(() => {
          selectedToken = {
            ...selectedToken,
            chainId: ChainId.MATIC_MAINNET.toString()
          }
        })

        it('should return true', () => {
          const { result } = renderHook(() => useShouldUseCrossChainProvider(selectedToken, assetNetwork))
          expect(result.current).toBe(true)
        })
      })

      describe('and the network for the selected chain is ethereum', () => {
        beforeEach(() => {
          selectedToken = {
            ...selectedToken,
            chainId: ChainId.ETHEREUM_MAINNET.toString()
          }
        })

        it('should return false', () => {
          const { result } = renderHook(() => useShouldUseCrossChainProvider(selectedToken, assetNetwork))
          expect(result.current).toBe(false)
        })
      })
    })

    describe('and the asset network is matic', () => {
      beforeEach(() => {
        assetNetwork = Network.MATIC
      })

      describe('and the network for the selected chain is not matic', () => {
        beforeEach(() => {
          selectedToken = {
            ...selectedToken,
            chainId: ChainId.ETHEREUM_MAINNET.toString()
          }
        })

        it('should return true', () => {
          const { result } = renderHook(() => useShouldUseCrossChainProvider(selectedToken, assetNetwork))
          expect(result.current).toBe(true)
        })
      })

      describe('and the network for the selected chain is matic', () => {
        beforeEach(() => {
          selectedToken = {
            ...selectedToken,
            chainId: ChainId.MATIC_MAINNET.toString()
          }
        })

        it('should return false', () => {
          const { result } = renderHook(() => useShouldUseCrossChainProvider(selectedToken, assetNetwork))
          expect(result.current).toBe(false)
        })
      })
    })
  })
})

describe('when using the name minting gas cost hook', () => {
  let selectedToken: Token
  let name: string
  let wallet: Wallet | null
  let chainNativeToken: Token

  beforeEach(() => {
    name = 'name'
    chainNativeToken = {
      symbol: 'ETH',
      address: '0x1',
      chainId: ChainId.ETHEREUM_MAINNET.toString(),
      usdPrice: 10
    } as Token
  })

  describe("and there's no wallet set", () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'MANA',
        address: '0x1',
        chainId: ChainId.ETHEREUM_MAINNET.toString()
      } as Token
      wallet = null
    })

    it('should return an undefined cost and the loading flag as false', () => {
      const { result } = renderHook(() => useNameMintingGasCost(name, selectedToken, chainNativeToken, wallet))
      expect(result.current.gasCost).toBe(undefined)
      expect(result.current.isFetchingGasCost).toBe(false)
    })
  })

  describe("and the wallet's network is not the same as the asset's one", () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'MANA',
        address: '0x1',
        chainId: ChainId.ETHEREUM_MAINNET.toString()
      } as Token
      wallet = {
        chainId: ChainId.MATIC_MAINNET,
        network: Network.MATIC
      } as Wallet
    })

    it('should return an undefined cost and the loading flag as false', () => {
      const { result } = renderHook(() => useNameMintingGasCost(name, selectedToken, chainNativeToken, wallet))
      expect(result.current.gasCost).toBe(undefined)
      expect(result.current.isFetchingGasCost).toBe(false)
    })
  })

  describe('and combination of selected tokens and chains results in the need of using a cross chain provider', () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'MANA',
        address: '0x1',
        chainId: ChainId.MATIC_MAINNET.toString()
      } as Token
      wallet = {
        chainId: ChainId.ETHEREUM_MAINNET,
        network: Network.ETHEREUM
      } as Wallet
    })

    it('should return an undefined cost and the loading flag as false', () => {
      const { result } = renderHook(() => useNameMintingGasCost(name, selectedToken, chainNativeToken, wallet))
      expect(result.current.gasCost).toBe(undefined)
      expect(result.current.isFetchingGasCost).toBe(false)
    })
  })

  describe('and all parameters are set to get the gas', () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'MANA',
        address: NATIVE_TOKEN,
        chainId: ChainId.ETHEREUM_MAINNET.toString(),
        usdPrice: 10
      } as Token
      wallet = {
        address: '0x1',
        chainId: ChainId.ETHEREUM_MAINNET,
        network: Network.ETHEREUM
      } as Wallet
    })

    describe('and the transactions gas estimation fails', () => {
      beforeEach(() => {
        ;(
          estimateNameMintingGas as jest.Mock<ReturnType<typeof estimateNameMintingGas>, Parameters<typeof estimateNameMintingGas>>
        ).mockRejectedValueOnce(undefined)
      })

      it('should return an undefined cost and the loading flag as false', async () => {
        const { result } = renderHook(() => useNameMintingGasCost(name, selectedToken, chainNativeToken, wallet))
        await waitFor(() => {
          expect(result.current.isFetchingGasCost).toBe(false)
        })
        expect(result.current.gasCost).toBe(undefined)
      })
    })

    describe('and the transactions gas estimation is successful', () => {
      beforeEach(() => {
        ;(
          estimateNameMintingGas as jest.Mock<ReturnType<typeof estimateNameMintingGas>, Parameters<typeof estimateNameMintingGas>>
        ).mockResolvedValueOnce(BigNumber.from('4000000000000000000'))
      })

      it('should return a total gas cost of 16, a USD gas cost of 160, the native token and the loading flag as false', async () => {
        const { result } = renderHook(() => useNameMintingGasCost(name, selectedToken, chainNativeToken, wallet))

        await waitFor(() => {
          expect(result.current.isFetchingGasCost).toBe(false)
        })
        expect(result.current.gasCost?.total).toEqual(ethers.utils.formatEther(BigNumber.from('16000000000000000000')))
        expect(result.current.gasCost?.token).toEqual(chainNativeToken)
        expect(result.current.gasCost?.totalUSDPrice).toEqual(160)
      })
    })
  })
})

describe('when using the buy nft gas cost hook', () => {
  let selectedToken: Token
  let nft: NFT
  let order: Order
  let wallet: Wallet | null
  let chainNativeToken: Token

  beforeEach(() => {
    nft = {
      id: 'aNftId',
      data: {}
    } as NFT
    order = {
      id: 'anOrderId',
      price: '1000000000000000000',
      chainId: ChainId.ETHEREUM_MAINNET,
      network: Network.ETHEREUM
    } as Order
    chainNativeToken = {
      symbol: 'ETH',
      address: '0x1',
      chainId: ChainId.ETHEREUM_MAINNET.toString(),
      usdPrice: 10
    } as Token
  })

  describe("and there's no wallet set", () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'MANA',
        address: '0x1',
        chainId: ChainId.ETHEREUM_MAINNET.toString()
      } as Token

      wallet = null
    })

    it('should return an undefined cost and the loading flag as false', () => {
      const { result } = renderHook(() => useBuyNftGasCost(nft, order, selectedToken, chainNativeToken, wallet))
      expect(result.current.gasCost).toBe(undefined)
      expect(result.current.isFetchingGasCost).toBe(false)
    })
  })

  describe("and the wallet's network is not the same as the asset's one", () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'MANA',
        address: '0x1',
        chainId: ChainId.ETHEREUM_MAINNET.toString()
      } as Token
      wallet = {
        chainId: ChainId.MATIC_MAINNET,
        network: Network.MATIC
      } as Wallet
    })

    it('should return an undefined cost and the loading flag as false', () => {
      const { result } = renderHook(() => useBuyNftGasCost(nft, order, selectedToken, chainNativeToken, wallet))
      expect(result.current.gasCost).toBe(undefined)
      expect(result.current.isFetchingGasCost).toBe(false)
    })
  })

  describe('and combination of selected tokens and chains results in the need of using a cross chain provider', () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'MANA',
        address: '0x1',
        chainId: ChainId.MATIC_MAINNET.toString()
      } as Token
      wallet = {
        chainId: ChainId.ETHEREUM_MAINNET,
        network: Network.ETHEREUM
      } as Wallet
    })

    it('should return an undefined cost and the loading flag as false', () => {
      const { result } = renderHook(() => useBuyNftGasCost(nft, order, selectedToken, chainNativeToken, wallet))
      expect(result.current.gasCost).toBe(undefined)
      expect(result.current.isFetchingGasCost).toBe(false)
    })
  })

  describe('and all parameters are set to get the gas', () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'MANA',
        address: NATIVE_TOKEN,
        chainId: ChainId.ETHEREUM_MAINNET.toString(),
        usdPrice: 10
      } as Token
      wallet = {
        address: '0x1',
        chainId: ChainId.ETHEREUM_MAINNET,
        network: Network.ETHEREUM
      } as Wallet
    })

    describe('and the transactions gas estimation fails', () => {
      beforeEach(() => {
        ;(estimateBuyNftGas as jest.Mock<ReturnType<typeof estimateBuyNftGas>, Parameters<typeof estimateBuyNftGas>>).mockRejectedValueOnce(
          undefined
        )
      })

      it('should return an undefined cost and the loading flag as false', async () => {
        const { result } = renderHook(() => useBuyNftGasCost(nft, order, selectedToken, chainNativeToken, wallet))
        await waitFor(() => {
          expect(result.current.isFetchingGasCost).toBe(false)
        })
        expect(result.current.gasCost).toBe(undefined)
      })
    })

    describe('and the transactions gas estimation is successful', () => {
      beforeEach(() => {
        ;(estimateBuyNftGas as jest.Mock<ReturnType<typeof estimateBuyNftGas>, Parameters<typeof estimateBuyNftGas>>).mockResolvedValueOnce(
          BigNumber.from('4000000000000000000')
        )
      })

      it('should return a total gas cost of 16, a USD gas cost of 160, the native token and the loading flag as false', async () => {
        const { result } = renderHook(() => useBuyNftGasCost(nft, order, selectedToken, chainNativeToken, wallet))

        await waitFor(() => {
          expect(result.current.isFetchingGasCost).toBe(false)
        })
        expect(result.current.gasCost?.total).toEqual(ethers.utils.formatEther(BigNumber.from('16000000000000000000')))
        expect(result.current.gasCost?.token).toEqual(chainNativeToken)
        expect(result.current.gasCost?.totalUSDPrice).toEqual(160)
      })
    })
  })
})

describe('when using the minting nft gas cost hook', () => {
  let selectedToken: Token
  let item: Item
  let wallet: Wallet | null
  let chainNativeToken: Token

  beforeEach(() => {
    item = {
      id: 'aNftId',
      price: '1000000000000000000',
      chainId: ChainId.ETHEREUM_MAINNET,
      network: Network.ETHEREUM
    } as Item
    chainNativeToken = {
      symbol: 'ETH',
      address: '0x1',
      chainId: ChainId.ETHEREUM_MAINNET.toString(),
      usdPrice: 10
    } as Token
  })

  describe("and there's no wallet set", () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'MANA',
        address: '0x1',
        chainId: ChainId.ETHEREUM_MAINNET.toString()
      } as Token

      wallet = null
    })

    it('should return an undefined cost and the loading flag as false', () => {
      const { result } = renderHook(() => useMintingNftGasCost(item, selectedToken, chainNativeToken, wallet))
      expect(result.current.gasCost).toBe(undefined)
      expect(result.current.isFetchingGasCost).toBe(false)
    })
  })

  describe("and the wallet's network is not the same as the asset's one", () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'MANA',
        address: '0x1',
        chainId: ChainId.ETHEREUM_MAINNET.toString()
      } as Token
      wallet = {
        chainId: ChainId.MATIC_MAINNET,
        network: Network.MATIC
      } as Wallet
    })

    it('should return an undefined cost and the loading flag as false', () => {
      const { result } = renderHook(() => useMintingNftGasCost(item, selectedToken, chainNativeToken, wallet))
      expect(result.current.gasCost).toBe(undefined)
      expect(result.current.isFetchingGasCost).toBe(false)
    })
  })

  describe('and combination of selected tokens and chains results in the need of using a cross chain provider', () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'MANA',
        address: '0x1',
        chainId: ChainId.MATIC_MAINNET.toString()
      } as Token
      wallet = {
        chainId: ChainId.ETHEREUM_MAINNET,
        network: Network.ETHEREUM
      } as Wallet
    })

    it('should return an undefined cost and the loading flag as false', () => {
      const { result } = renderHook(() => useMintingNftGasCost(item, selectedToken, chainNativeToken, wallet))
      expect(result.current.gasCost).toBe(undefined)
      expect(result.current.isFetchingGasCost).toBe(false)
    })
  })

  describe('and all parameters are set to get the gas', () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'MANA',
        address: NATIVE_TOKEN,
        chainId: ChainId.ETHEREUM_MAINNET.toString(),
        usdPrice: 10
      } as Token
      wallet = {
        address: '0x1',
        chainId: ChainId.ETHEREUM_MAINNET,
        network: Network.ETHEREUM
      } as Wallet
    })

    describe('and the transactions gas estimation fails', () => {
      beforeEach(() => {
        ;(
          estimateMintNftGas as jest.Mock<ReturnType<typeof estimateMintNftGas>, Parameters<typeof estimateMintNftGas>>
        ).mockRejectedValueOnce(undefined)
      })

      it('should return an undefined cost and the loading flag as false', async () => {
        const { result } = renderHook(() => useMintingNftGasCost(item, selectedToken, chainNativeToken, wallet))
        await waitFor(() => {
          expect(result.current.isFetchingGasCost).toBe(false)
        })
        expect(result.current.gasCost).toBe(undefined)
      })
    })

    describe('and the transactions gas estimation is successful', () => {
      beforeEach(() => {
        ;(
          estimateMintNftGas as jest.Mock<ReturnType<typeof estimateMintNftGas>, Parameters<typeof estimateMintNftGas>>
        ).mockResolvedValueOnce(BigNumber.from('4000000000000000000'))
      })

      it('should return a total gas cost of 16, a USD gas cost of 160, the native token and the loading flag as false', async () => {
        const { result } = renderHook(() => useMintingNftGasCost(item, selectedToken, chainNativeToken, wallet))

        await waitFor(() => {
          expect(result.current.isFetchingGasCost).toBe(false)
        })
        expect(result.current.gasCost?.total).toEqual(ethers.utils.formatEther(BigNumber.from('16000000000000000000')))
        expect(result.current.gasCost?.token).toEqual(chainNativeToken)
        expect(result.current.gasCost?.totalUSDPrice).toEqual(160)
      })
    })
  })
})

describe('when using the use token balance hook', () => {
  let address: string | undefined
  let selectedToken: Token
  let selectedChainId: ChainId

  describe('and the address is not set', () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'ETH',
        address: NATIVE_TOKEN,
        chainId: ChainId.ETHEREUM_MAINNET.toString()
      } as Token
      address = undefined
    })

    it('should return an undefined token balance and the loading flag as false', async () => {
      const { result } = renderHook(() => useTokenBalance(selectedToken, selectedChainId, address))
      await waitFor(() => {
        expect(result.current.isFetchingBalance).toBe(false)
      })
      expect(result.current.tokenBalance).toBe(undefined)
    })
  })

  describe('and the selected currency is MANA', () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'MANA',
        address: '0x3',
        chainId: ChainId.ETHEREUM_MAINNET.toString()
      } as Token
      address = '0x1'
      selectedChainId = ChainId.ETHEREUM_MAINNET
    })

    it('should return an undefined balance and the loading flag as false', async () => {
      const { result } = renderHook(() => useTokenBalance(selectedToken, selectedChainId, address))
      await waitFor(() => {
        expect(result.current.isFetchingBalance).toBe(false)
      })
      expect(result.current.tokenBalance).toBe(undefined)
    })
  })

  describe('and the selected token is the native one', () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'ETH',
        address: NATIVE_TOKEN,
        chainId: ChainId.ETHEREUM_MAINNET.toString()
      } as Token
      address = '0x1'
      selectedChainId = ChainId.ETHEREUM_MAINNET
    })

    it('should return the balance of the native token and the loading flag as false', async () => {
      const { result } = renderHook(() => useTokenBalance(selectedToken, selectedChainId, address))

      await waitFor(() => {
        expect(result.current.isFetchingBalance).toBe(false)
      })
      expect(result.current.tokenBalance).toEqual(BigNumber.from(3231))
    })
  })

  describe('and the selected token is not the native one and is not MANA', () => {
    beforeEach(() => {
      selectedToken = {
        symbol: 'USDC',
        address: '0x2',
        chainId: ChainId.ETHEREUM_MAINNET.toString()
      } as Token
      address = '0x1'
      selectedChainId = ChainId.ETHEREUM_MAINNET
    })

    it('should return the balance of the selected token and the loading flag as false', async () => {
      const { result } = renderHook(() => useTokenBalance(selectedToken, selectedChainId, address))

      await waitFor(() => {
        expect(result.current.isFetchingBalance).toBe(false)
      })
      expect(result.current.tokenBalance).toEqual(BigNumber.from(3232))
    })
  })
})

describe('when using the cross-chain route hook', () => {
  let mana: Token
  let usdc: Token
  let eth: Token
  let providerTokens: Token[]
  let wallet: Wallet
  let crossChainProvider: CrossChainProvider
  let track: jest.Mock
  let resolveRoute: Record<string, (route: Route) => void>
  let rejectRoute: Record<string, (error: Error) => void>

  const buildRoute = (fromAmount: string) =>
    ({
      route: { estimate: { gasCosts: [{ amount: '0', token: { symbol: 'ETH', decimals: 18 } }], feeCosts: [] }, params: { fromAmount } }
    }) as unknown as Route

  const renderRouteHook = () =>
    renderHook(
      ({ selectedToken }) =>
        useCrossChainNameMintingRoute(
          'aName',
          '100000000000000000000',
          ChainId.ETHEREUM_MAINNET,
          selectedToken,
          ChainId.ETHEREUM_MAINNET,
          providerTokens,
          crossChainProvider,
          wallet,
          false
        ),
      { initialProps: { selectedToken: usdc } }
    )

  beforeEach(() => {
    const chainId = ChainId.ETHEREUM_MAINNET.toString()
    mana = {
      symbol: 'MANA',
      address: getContract(ContractName.MANAToken, ChainId.ETHEREUM_MAINNET).address,
      chainId,
      decimals: 18
    } as Token
    usdc = { symbol: 'USDC', address: '0x1', chainId, decimals: 6 } as Token
    eth = { symbol: 'ETH', address: NATIVE_TOKEN, chainId, decimals: 18 } as Token
    providerTokens = [mana, usdc, eth]
    wallet = { address: '0x2', network: Network.ETHEREUM } as Wallet
    track = jest.fn()
    ;(getAnalytics as jest.Mock).mockReturnValue({ track })
    resolveRoute = {}
    rejectRoute = {}
    crossChainProvider = {
      isLibInitialized: () => true,
      getFromAmount: jest.fn().mockResolvedValue('1'),
      getRegisterNameRoute: jest.fn().mockImplementation(
        ({ fromToken }: { fromToken: string }) =>
          new Promise((resolve, reject) => {
            resolveRoute[fromToken] = resolve
            rejectRoute[fromToken] = reject
          })
      )
    } as unknown as CrossChainProvider
  })

  afterEach(() => {
    ;(getAnalytics as jest.Mock).mockReset()
    jest.clearAllMocks()
  })

  describe('and the route fails', () => {
    let result: ReturnType<typeof renderRouteHook>['result']

    beforeEach(async () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined)
      result = renderRouteHook().result
      await waitFor(() => expect(rejectRoute[usdc.address]).toBeDefined())
      await act(() => Promise.resolve(rejectRoute[usdc.address](new Error('No route'))))
    })

    afterEach(() => {
      jest.restoreAllMocks()
    })

    it('should report the route as failed', () => {
      expect(result.current.routeFailed).toBe(true)
    })

    it('should track the error', () => {
      expect(track).toHaveBeenCalledWith(events.ERROR_GETTING_ROUTE, expect.objectContaining({ selectedToken: usdc }))
    })
  })

  describe('and the route of the previously selected token arrives after the one of the current token', () => {
    let result: ReturnType<typeof renderRouteHook>['result']
    let ethRoute: Route

    beforeEach(async () => {
      ethRoute = buildRoute('30000000000000000')
      const hook = renderRouteHook()
      result = hook.result
      await waitFor(() => expect(resolveRoute[usdc.address]).toBeDefined())
      hook.rerender({ selectedToken: eth })
      await waitFor(() => expect(resolveRoute[eth.address]).toBeDefined())
      await act(() => Promise.resolve(resolveRoute[eth.address](ethRoute)))
      await act(() => Promise.resolve(resolveRoute[usdc.address](buildRoute('5000000'))))
    })

    it('should return the route of the current token', () => {
      expect(result.current.route).toBe(ethRoute)
    })

    it('should return the amount of the current token', () => {
      expect(result.current.fromAmount).toBe('0.030000')
    })
  })

  describe('and the route of the previously selected token fails while the one of the current token loads', () => {
    let result: ReturnType<typeof renderRouteHook>['result']

    beforeEach(async () => {
      const hook = renderRouteHook()
      result = hook.result
      await waitFor(() => expect(resolveRoute[usdc.address]).toBeDefined())
      hook.rerender({ selectedToken: eth })
      await waitFor(() => expect(resolveRoute[eth.address]).toBeDefined())
      await act(() => Promise.resolve(rejectRoute[usdc.address](new Error('No route'))))
    })

    it('should not report the route as failed', () => {
      expect(result.current.routeFailed).toBe(false)
    })

    it('should still be fetching the route of the current token', () => {
      expect(result.current.isFetchingRoute).toBe(true)
    })
  })

  describe('and a background refresh fails', () => {
    let result: ReturnType<typeof renderRouteHook>['result']
    let route: Route
    let stopRefreshing: () => void

    beforeEach(async () => {
      jest.spyOn(console, 'error').mockImplementation(() => undefined)
      route = buildRoute('5000000')
      result = renderRouteHook().result
      await waitFor(() => expect(resolveRoute[usdc.address]).toBeDefined())
      await act(() => Promise.resolve(resolveRoute[usdc.address](route)))
      jest.spyOn(Date, 'now').mockReturnValue(Date.now() + ROUTE_REFRESH_INTERVAL)
      stopRefreshing = result.current.keepRouteFresh()
      await waitFor(() => expect(crossChainProvider.getRegisterNameRoute).toHaveBeenCalledTimes(2))
      await act(() => Promise.resolve(rejectRoute[usdc.address](new Error('No route'))))
    })

    afterEach(() => {
      stopRefreshing()
      jest.restoreAllMocks()
    })

    it('should not report the route as failed', () => {
      expect(result.current.routeFailed).toBe(false)
    })

    it('should keep the current route', () => {
      expect(result.current.route).toBe(route)
    })

    it('should not track an error the user does not see', () => {
      expect(track).not.toHaveBeenCalled()
    })
  })

  describe('and the user goes back to a payment that needs no route once the route arrived', () => {
    let result: ReturnType<typeof renderRouteHook>['result']

    beforeEach(async () => {
      const hook = renderRouteHook()
      result = hook.result
      await waitFor(() => expect(resolveRoute[usdc.address]).toBeDefined())
      await act(() => Promise.resolve(resolveRoute[usdc.address](buildRoute('5000000'))))
      hook.rerender({ selectedToken: mana })
    })

    it('should not return a route', () => {
      expect(result.current.route).toBeUndefined()
    })
  })

  describe('and the user goes back to a payment that needs no route while it loads', () => {
    let result: ReturnType<typeof renderRouteHook>['result']

    beforeEach(async () => {
      const hook = renderRouteHook()
      result = hook.result
      await waitFor(() => expect(resolveRoute[usdc.address]).toBeDefined())
      hook.rerender({ selectedToken: mana })
      await act(() => Promise.resolve(resolveRoute[usdc.address](buildRoute('5000000'))))
    })

    it('should not return a route', () => {
      expect(result.current.route).toBeUndefined()
    })

    it('should not be fetching a route', () => {
      expect(result.current.isFetchingRoute).toBe(false)
    })
  })
})

describe('when getting the trade of a cross-chain route', () => {
  const chainId = ChainId.ETHEREUM_MAINNET
  const seller = '0x00000000000000000000000000000000000000aa'
  const collection = '0x00000000000000000000000000000000000000c1'
  const price = '100000000000000000000'
  const marketplace = getContract(ContractName.OffChainMarketplaceV2, chainId).address
  let usdc: Token
  let providerTokens: Token[]
  let wallet: Wallet
  let trade: Trade
  let getRoute: jest.Mock
  let crossChainProvider: CrossChainProvider

  type FetchTradeData = () => Promise<{ marketplaceAddress: string; onChainTrade: unknown }>

  const getFetchTradeData = async (): Promise<FetchTradeData> => {
    await waitFor(() => expect(getRoute).toHaveBeenCalled())
    return (getRoute.mock.calls[0] as [{ fetchTradeData: FetchTradeData }])[0].fetchTradeData
  }

  const buildTrade = (type: TradeType, sent: Trade['sent']): Trade => ({
    id: 'a-trade-id',
    signer: seller,
    signature: '0x01',
    type,
    network: Network.ETHEREUM,
    chainId,
    contract: marketplace,
    createdAt: 0,
    checks: {
      expiration: 1,
      effective: 0,
      uses: 1,
      salt: '0x' + '00'.repeat(32),
      allowedRoot: '0x' + '00'.repeat(32),
      contractSignatureIndex: 0,
      externalChecks: [],
      signerSignatureIndex: 0
    },
    sent,
    received: [
      {
        assetType: TradeAssetType.ERC20,
        contractAddress: getContract(ContractName.MANAToken, chainId).address,
        amount: price,
        extra: '0x',
        beneficiary: seller
      }
    ]
  })

  // Each one differs from the expected trade in a single field.
  const changes: [string, (trade: Trade) => Trade][] = [
    ['settles on a contract that is not a marketplace', t => ({ ...t, contract: '0x00000000000000000000000000000000000000c4' })],
    [
      'settles on the marketplace of another chain',
      t => ({ ...t, contract: getContract(ContractName.OffChainMarketplaceV2, ChainId.MATIC_MAINNET).address })
    ],
    ['has no contract', t => ({ ...t, contract: undefined }) as unknown as Trade],
    ['asks for another price', t => ({ ...t, received: [{ ...t.received[0], amount: '1' } as Trade['received'][0]] })],
    [
      'is priced in USD while the price was shown in MANA',
      t => ({ ...t, received: [{ ...t.received[0], assetType: TradeAssetType.USD_PEGGED_MANA } as Trade['received'][0]] })
    ]
  ]

  beforeEach(() => {
    const mana = {
      symbol: 'MANA',
      address: getContract(ContractName.MANAToken, chainId).address,
      chainId: chainId.toString(),
      decimals: 18
    } as Token
    usdc = { symbol: 'USDC', address: '0x1', chainId: chainId.toString(), decimals: 6 } as Token
    providerTokens = [mana, usdc]
    wallet = { address: '0x00000000000000000000000000000000000000b2', network: Network.ETHEREUM } as Wallet
    ;(getAnalytics as jest.Mock).mockReturnValue({ track: jest.fn() })
    getRoute = jest.fn().mockReturnValue(new Promise(() => undefined))
    crossChainProvider = {
      isLibInitialized: () => true,
      getFromAmount: jest.fn().mockResolvedValue('1'),
      getBuyNFTRoute: getRoute,
      getMintNFTRoute: getRoute
    } as unknown as CrossChainProvider
  })

  afterEach(() => {
    ;(getAnalytics as jest.Mock).mockReset()
    jest.restoreAllMocks()
  })

  describe('and the route buys the token of an order', () => {
    let order: Order

    const renderBuyNftRouteHook = (isUSDPegged: boolean) =>
      renderHook(() =>
        useCrossChainBuyNftRoute(order, price, isUSDPegged, chainId, usdc, chainId, providerTokens, crossChainProvider, wallet, 1)
      )

    beforeEach(() => {
      order = {
        contractAddress: collection,
        tokenId: '6',
        owner: seller,
        price,
        chainId,
        network: Network.ETHEREUM,
        tradeId: 'a-trade-id'
      } as Order
      trade = buildTrade(TradeType.PUBLIC_NFT_ORDER, [
        { assetType: TradeAssetType.ERC721, contractAddress: collection, tokenId: '6', extra: '0x' }
      ])
    })

    describe('and the trade is the one behind the order', () => {
      beforeEach(() => {
        jest.spyOn(TradeService.prototype, 'fetchTrade').mockResolvedValue(trade)
      })

      it('should resolve with the contract of the trade as the address of the marketplace', async () => {
        renderBuyNftRouteHook(false)
        const fetchTradeData = await getFetchTradeData()
        await expect(fetchTradeData()).resolves.toEqual(expect.objectContaining({ marketplaceAddress: marketplace }))
      })
    })

    describe('and the trade is priced in USD as the price was shown', () => {
      beforeEach(() => {
        trade = { ...trade, received: [{ ...trade.received[0], assetType: TradeAssetType.USD_PEGGED_MANA } as Trade['received'][0]] }
        jest.spyOn(TradeService.prototype, 'fetchTrade').mockResolvedValue(trade)
      })

      it('should resolve with the contract of the trade as the address of the marketplace', async () => {
        renderBuyNftRouteHook(true)
        const fetchTradeData = await getFetchTradeData()
        await expect(fetchTradeData()).resolves.toEqual(expect.objectContaining({ marketplaceAddress: marketplace }))
      })
    })

    describe('and the trade is priced in MANA while the price was shown in USD', () => {
      beforeEach(() => {
        jest.spyOn(TradeService.prototype, 'fetchTrade').mockResolvedValue(trade)
      })

      it('should reject saying that the listing changed', async () => {
        renderBuyNftRouteHook(true)
        const fetchTradeData = await getFetchTradeData()
        await expect(fetchTradeData()).rejects.toThrow(LISTING_CHANGED_ERROR)
      })
    })

    describe.each(changes)('and the trade %s', (_description, change) => {
      beforeEach(() => {
        jest.spyOn(TradeService.prototype, 'fetchTrade').mockResolvedValue(change(trade))
      })

      it('should reject saying that the listing changed', async () => {
        renderBuyNftRouteHook(false)
        const fetchTradeData = await getFetchTradeData()
        await expect(fetchTradeData()).rejects.toThrow(LISTING_CHANGED_ERROR)
      })
    })
  })

  describe('and the route mints an item', () => {
    let item: Item

    const renderMintNftRouteHook = (isUSDPegged: boolean) =>
      renderHook(() =>
        useCrossChainMintNftRoute(item, price, isUSDPegged, chainId, usdc, chainId, providerTokens, crossChainProvider, wallet)
      )

    beforeEach(() => {
      item = {
        contractAddress: collection,
        itemId: '3',
        creator: seller,
        price,
        chainId,
        network: Network.ETHEREUM,
        tradeId: 'a-trade-id'
      } as Item
      trade = buildTrade(TradeType.PUBLIC_ITEM_ORDER, [
        { assetType: TradeAssetType.COLLECTION_ITEM, contractAddress: collection, itemId: '3', extra: '0x' }
      ])
    })

    describe('and the trade is the one behind the item', () => {
      beforeEach(() => {
        jest.spyOn(TradeService.prototype, 'fetchTrade').mockResolvedValue(trade)
      })

      it('should resolve with the contract of the trade as the address of the marketplace', async () => {
        renderMintNftRouteHook(false)
        const fetchTradeData = await getFetchTradeData()
        await expect(fetchTradeData()).resolves.toEqual(expect.objectContaining({ marketplaceAddress: marketplace }))
      })
    })

    describe('and the trade is priced in MANA while the price was shown in USD', () => {
      beforeEach(() => {
        jest.spyOn(TradeService.prototype, 'fetchTrade').mockResolvedValue(trade)
      })

      it('should reject saying that the item changed', async () => {
        renderMintNftRouteHook(true)
        const fetchTradeData = await getFetchTradeData()
        await expect(fetchTradeData()).rejects.toThrow(ITEM_CHANGED_ERROR)
      })
    })

    describe.each(changes)('and the trade %s', (_description, change) => {
      beforeEach(() => {
        jest.spyOn(TradeService.prototype, 'fetchTrade').mockResolvedValue(change(trade))
      })

      it('should reject saying that the item changed', async () => {
        renderMintNftRouteHook(false)
        const fetchTradeData = await getFetchTradeData()
        await expect(fetchTradeData()).rejects.toThrow(ITEM_CHANGED_ERROR)
      })
    })
  })
})

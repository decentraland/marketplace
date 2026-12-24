import React from 'react'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { ChainId, NFTCategory, Network, Order } from '@dcl/schemas'
import { getChainIdByNetwork } from 'decentraland-dapps/dist/lib/eth'
import { Wallet } from 'decentraland-dapps/dist/modules/wallet/types'
import { PriceDenomination, TradePricing, fetchTradePricing } from '../../../modules/trade/denomination'
import { fetchManaUsdRate } from '../../../modules/trade/manaRate'
import { renderWithProviders } from '../../../utils/test'
import { Props } from './SellModal.types'
import { SellModal } from '.'

// The real one reads the global app config, which this spec does not initialise.
jest.mock('decentraland-dapps/dist/lib/eth', () => ({
  ...jest.requireActual<typeof import('decentraland-dapps/dist/lib/eth')>('decentraland-dapps/dist/lib/eth'),
  getChainIdByNetwork: jest.fn(),
  getNetworkProvider: jest.fn()
}))

jest.mock('../../../modules/trade/denomination', () => ({
  ...jest.requireActual<typeof import('../../../modules/trade/denomination')>('../../../modules/trade/denomination'),
  fetchTradePricing: jest.fn()
}))

jest.mock('../../../modules/trade/manaRate', () => ({
  ...jest.requireActual<typeof import('../../../modules/trade/manaRate')>('../../../modules/trade/manaRate'),
  fetchManaUsdRate: jest.fn()
}))

// The HOC only supplies `onAuthorizedAction`, which is passed as a prop.
jest.mock('decentraland-dapps/dist/containers', () => ({
  withAuthorizedAction: (Component: React.ComponentType) => Component,
  ChainButton: ({ children, disabled, onClick }: { children: React.ReactNode; disabled?: boolean; onClick?: () => void }) => (
    <button disabled={disabled} onClick={onClick}>
      {children}
    </button>
  )
}))

// It reads the price of MANA from the network.
jest.mock('../../ManaToFiat', () => ({ ManaToFiat: () => null }))

// Presentation only: it renders the asset and the Atlas.
jest.mock('../../AssetAction', () => ({
  AssetAction: ({ children }: { children: React.ReactNode }) => <div>{children}</div>
}))

const marketplaceAddress = '0xmarketplace'

describe('when listing an NFT again after cancelling its previous listing without leaving the page', () => {
  let props: Props
  let order: Order
  let fetchTradePricingMock: jest.MockedFunction<typeof fetchTradePricing>
  let fetchManaUsdRateMock: jest.MockedFunction<typeof fetchManaUsdRate>
  let rendered: ReturnType<typeof renderWithProviders>

  const renderSellModal = async () => {
    rendered = renderWithProviders(<SellModal {...props} order={order} />)
    await act(() => Promise.resolve())
  }
  const setOrder = async (order: Order | null) => {
    rendered.rerender(<SellModal {...props} order={order} />)
    await act(() => Promise.resolve())
  }
  const getPriceField = () => screen.getByPlaceholderText('1000')

  beforeEach(() => {
    fetchTradePricingMock = fetchTradePricing as jest.MockedFunction<typeof fetchTradePricing>
    fetchManaUsdRateMock = fetchManaUsdRate as jest.MockedFunction<typeof fetchManaUsdRate>
    ;(getChainIdByNetwork as jest.MockedFunction<typeof getChainIdByNetwork>).mockReturnValue(ChainId.MATIC_MAINNET)
    order = {
      id: 'anOrder',
      tradeId: 'aTradeId',
      price: '100000000000000000000',
      expiresAt: Date.now() + 1000000000,
      chainId: ChainId.MATIC_MAINNET,
      network: Network.MATIC,
      marketplaceAddress
    } as Order
    props = {
      nft: {
        id: 'anNFT',
        name: 'A wearable',
        tokenId: '1',
        contractAddress: '0xcollection',
        category: NFTCategory.WEARABLE,
        network: Network.MATIC,
        chainId: ChainId.MATIC_MAINNET,
        owner: '0xowner',
        vendor: 'decentraland',
        data: {}
      },
      order,
      wallet: { address: '0xowner' } as Wallet,
      isLoading: false,
      isCreatingOrder: false,
      isLoadingCancelOrder: false,
      isLoadingAuthorization: false,
      authorizationError: null,
      getContract: jest.fn().mockReturnValue({ address: '0xcollection', name: 'A collection', chainId: ChainId.MATIC_MAINNET }),
      onGoBack: jest.fn(),
      onCancelOrder: jest.fn(),
      onCreateOrder: jest.fn(),
      onClearOrderErrors: jest.fn(),
      onAuthorizedAction: jest.fn()
    } as unknown as Props
  })

  afterEach(() => {
    jest.resetAllMocks()
  })

  describe('and the previous listing was pegged to USD', () => {
    beforeEach(async () => {
      fetchTradePricingMock.mockResolvedValueOnce({ denomination: PriceDenomination.USD_PEGGED, marketplaceAddress })
      // $0.05 per MANA
      fetchManaUsdRateMock.mockResolvedValueOnce({ answer: 5000000n, decimals: 8 })
      await renderSellModal()
      await waitFor(() => expect(fetchManaUsdRateMock).toHaveBeenCalled())
      await act(() => new Promise(resolve => setTimeout(resolve)))
      await setOrder(null)
    })

    it('should not suggest a price, as the previous one is not in MANA', () => {
      expect(getPriceField()).toHaveValue('')
    })
  })

  describe('and the previous listing was priced in MANA', () => {
    beforeEach(async () => {
      fetchTradePricingMock.mockResolvedValueOnce({ denomination: PriceDenomination.MANA, marketplaceAddress })
      await renderSellModal()
      await setOrder(null)
    })

    it('should suggest the previous price', () => {
      expect(getPriceField()).toHaveValue('100.0')
    })
  })

  describe('and the trade of the previous listing could not be read', () => {
    beforeEach(async () => {
      fetchTradePricingMock.mockResolvedValueOnce({ denomination: PriceDenomination.MANA, marketplaceAddress: null })
      await renderSellModal()
      await setOrder(null)
    })

    it('should not suggest a price, as its currency is unknown', () => {
      expect(getPriceField()).toHaveValue('')
    })
  })

  describe('and the trade of the previous listing is read after it was cancelled', () => {
    let resolveTradePricing: (pricing: TradePricing) => void

    beforeEach(async () => {
      fetchTradePricingMock.mockReturnValueOnce(new Promise(resolve => (resolveTradePricing = resolve)))
      await renderSellModal()
      await setOrder(null)
      await act(() => Promise.resolve(resolveTradePricing({ denomination: PriceDenomination.MANA, marketplaceAddress })))
    })

    it('should suggest the previous price', () => {
      expect(getPriceField()).toHaveValue('100.0')
    })
  })

  describe('and the trade of the previous listing is read after the user typed another price', () => {
    let resolveTradePricing: (pricing: TradePricing) => void

    beforeEach(async () => {
      fetchTradePricingMock.mockReturnValueOnce(new Promise(resolve => (resolveTradePricing = resolve)))
      await renderSellModal()
      await setOrder(null)
      fireEvent.change(getPriceField(), { target: { value: '7' } })
      await act(() => Promise.resolve(resolveTradePricing({ denomination: PriceDenomination.MANA, marketplaceAddress })))
    })

    it('should keep the price of the user', () => {
      expect(getPriceField()).toHaveValue('7')
    })
  })

  describe('and the user clears the suggested price', () => {
    beforeEach(async () => {
      fetchTradePricingMock.mockResolvedValueOnce({ denomination: PriceDenomination.MANA, marketplaceAddress })
      await renderSellModal()
      await setOrder(null)
      fireEvent.change(getPriceField(), { target: { value: '' } })
    })

    it('should leave the field empty', () => {
      expect(getPriceField()).toHaveValue('')
    })
  })

  describe('and the previous listing was an on-chain order', () => {
    beforeEach(async () => {
      order = { ...order, tradeId: undefined }
      await renderSellModal()
      await setOrder(null)
    })

    it('should suggest the previous price', () => {
      expect(getPriceField()).toHaveValue('100.0')
    })

    it('should not look for a trade', () => {
      expect(fetchTradePricingMock).not.toHaveBeenCalled()
    })
  })
})

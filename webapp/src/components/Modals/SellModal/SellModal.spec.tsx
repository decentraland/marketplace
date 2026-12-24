import React from 'react'
import { act, screen } from '@testing-library/react'
import { ChainId, NFTCategory, Network, Order } from '@dcl/schemas'
import { getChainIdByNetwork } from 'decentraland-dapps/dist/lib/eth'
import { Wallet } from 'decentraland-dapps/dist/modules/wallet/types'
import { PriceDenomination, fetchTradePricing } from '../../../modules/trade/denomination'
import { fetchManaUsdRate } from '../../../modules/trade/manaRate'
import { renderWithProviders } from '../../../utils/test'
import SellModal from './SellModal'
import { Props } from './SellModal.types'

// The real one reads the global app config, which this spec does not initialise.
jest.mock('decentraland-dapps/dist/lib/eth', () => ({
  ...jest.requireActual<typeof import('decentraland-dapps/dist/lib/eth')>('decentraland-dapps/dist/lib/eth'),
  getChainIdByNetwork: jest.fn()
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
jest.mock('decentraland-dapps/dist/containers', () => {
  const Modal = ({ children }: { children: React.ReactNode }) => <div>{children}</div>
  Modal.Actions = ({ children }: { children: React.ReactNode }) => <div>{children}</div>
  return {
    withAuthorizedAction: (Component: React.ComponentType) => Component,
    ChainButton: ({ children }: { children: React.ReactNode }) => <button>{children}</button>,
    Modal
  }
})

// It reads the price of MANA from the network.
jest.mock('../../ManaToFiat', () => ({ ManaToFiat: () => null }))

const marketplaceAddress = '0xmarketplace'

describe('when the listing of the modal is cancelled and the form to list again is shown', () => {
  let props: Props
  let fetchTradePricingMock: jest.MockedFunction<typeof fetchTradePricing>

  const renderAndCancelListing = async () => {
    const { rerender } = renderWithProviders(<SellModal {...props} />)
    await act(() => new Promise(resolve => setTimeout(resolve)))
    rerender(<SellModal {...props} metadata={{ ...props.metadata, order: null }} />)
  }

  beforeEach(() => {
    fetchTradePricingMock = fetchTradePricing as jest.MockedFunction<typeof fetchTradePricing>
    ;(getChainIdByNetwork as jest.MockedFunction<typeof getChainIdByNetwork>).mockReturnValue(ChainId.MATIC_MAINNET)
    props = {
      metadata: {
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
        order: {
          id: 'anOrder',
          tradeId: 'aTradeId',
          price: '100000000000000000000',
          expiresAt: Date.now() + 1000000000,
          chainId: ChainId.MATIC_MAINNET,
          network: Network.MATIC,
          marketplaceAddress
        } as Order
      },
      wallet: { address: '0xowner' } as Wallet,
      error: null,
      isCreatingOrder: false,
      isCancelling: false,
      isLoadingAuthorization: false,
      authorizationError: null,
      getContract: jest.fn(),
      onClose: jest.fn(),
      onCancelOrder: jest.fn(),
      onCreateOrder: jest.fn(),
      onAuthorizedAction: jest.fn()
    } as unknown as Props
  })

  afterEach(() => {
    jest.resetAllMocks()
  })

  describe('and the listing was pegged to USD', () => {
    beforeEach(async () => {
      fetchTradePricingMock.mockResolvedValueOnce({ denomination: PriceDenomination.USD_PEGGED, marketplaceAddress })
      // $0.05 per MANA
      ;(fetchManaUsdRate as jest.MockedFunction<typeof fetchManaUsdRate>).mockResolvedValueOnce({ answer: 5000000n, decimals: 8 })
      await renderAndCancelListing()
    })

    it('should not suggest a price, as the previous one is not in MANA', () => {
      expect(screen.getByPlaceholderText('1000')).toHaveValue('')
    })
  })

  describe('and the listing was priced in MANA', () => {
    beforeEach(async () => {
      fetchTradePricingMock.mockResolvedValueOnce({ denomination: PriceDenomination.MANA, marketplaceAddress })
      await renderAndCancelListing()
    })

    it('should suggest the previous price', () => {
      expect(screen.getByPlaceholderText('1000')).toHaveValue('100.0')
    })
  })
})

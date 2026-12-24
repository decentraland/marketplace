import React from 'react'
import { act, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ChainId, NFTCategory, Network, Order } from '@dcl/schemas'
import { getChainIdByNetwork } from 'decentraland-dapps/dist/lib/eth'
import { CreditsResponse } from 'decentraland-dapps/dist/modules/credits/types'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { ContractName, getContract } from 'decentraland-transactions'
import { Asset, AssetType } from '../../../../modules/asset/types'
import { ListingAuthorizationStatus, fetchListingAuthorization } from '../../../../modules/order/authorization'
import { useListingAuthorization } from '../../../../modules/order/hooks'
import { PriceDenomination, TradePricing, fetchTradePricing } from '../../../../modules/trade/denomination'
import { fetchManaUsdRate } from '../../../../modules/trade/manaRate'
import { renderWithProviders } from '../../../../utils/test'
import BuyNFTButtons from './BuyNFTButtons'
import { Props } from './BuyNFTButtons.types'

const ITEM_PRICE = '100000000000000000000'

const ITEM = {
  id: 'an-item',
  itemId: '0',
  contractAddress: '0xcollection',
  category: NFTCategory.WEARABLE,
  network: Network.MATIC,
  chainId: ChainId.MATIC_MAINNET,
  price: ITEM_PRICE,
  available: 1,
  data: {},
  isOnSale: true
} as unknown as Asset

// What the mocked provider hands the render callback. Mutable so a test can list the same item on a
// different marketplace version; reset before each one.
let mockProvidedAsset: Asset = ITEM
let mockProvidedOrder: Order | null = null

// Supplies the loaded asset the real provider would resolve, so the render callback under test runs
// without the store and network machinery behind it.
jest.mock('../../../AssetProvider', () => ({
  AssetProvider: ({ children }: { children: (asset: Asset, order: Order | null) => React.ReactNode }) =>
    children(mockProvidedAsset, mockProvidedOrder)
}))

// The on-chain read behind the seller's permission; each test states the answer it needs.
jest.mock('../../../../modules/order/hooks', () => ({
  useListingAuthorization: jest.fn()
}))

jest.mock('../../../../modules/order/authorization', () => ({
  ...jest.requireActual<typeof import('../../../../modules/order/authorization')>('../../../../modules/order/authorization'),
  fetchListingAuthorization: jest.fn()
}))

// What the credits gate reads to know the MANA a listing costs. The conversion between the two stays real.
jest.mock('decentraland-dapps/dist/lib/eth', () => ({
  ...jest.requireActual<typeof import('decentraland-dapps/dist/lib/eth')>('decentraland-dapps/dist/lib/eth'),
  getChainIdByNetwork: jest.fn()
}))
jest.mock('../../../../modules/trade/denomination', () => ({
  ...jest.requireActual<typeof import('../../../../modules/trade/denomination')>('../../../../modules/trade/denomination'),
  fetchTradePricing: jest.fn()
}))
jest.mock('../../../../modules/trade/manaRate', () => ({
  ...jest.requireActual<typeof import('../../../../modules/trade/manaRate')>('../../../../modules/trade/manaRate'),
  fetchManaUsdRate: jest.fn()
}))

const mockedGetChainIdByNetwork = getChainIdByNetwork as jest.MockedFunction<typeof getChainIdByNetwork>
const mockedFetchTradePricing = fetchTradePricing as jest.MockedFunction<typeof fetchTradePricing>
const mockedFetchManaUsdRate = fetchManaUsdRate as jest.MockedFunction<typeof fetchManaUsdRate>
const mockedUseListingAuthorization = useListingAuthorization as jest.MockedFunction<typeof useListingAuthorization>
const mockedFetchListingAuthorization = fetchListingAuthorization as jest.MockedFunction<typeof fetchListingAuthorization>

beforeEach(() => {
  mockedUseListingAuthorization.mockReturnValue(ListingAuthorizationStatus.UNKNOWN)
})

afterEach(() => {
  mockProvidedAsset = ITEM
  mockProvidedOrder = null
  mockedFetchListingAuthorization.mockReset()
})

jest.mock('./BuyWithCryptoButton', () => ({ BuyWithCryptoButton: () => <button>buy</button> }))
jest.mock('./BuyWithCardButton', () => ({
  BuyWithCardButton: ({ onClick }: { onClick: () => void }) => <button onClick={onClick}>card</button>
}))

function renderButtons(url: string, overrides: Partial<Props> = {}) {
  const onBuyWithCrypto = jest.fn()
  const onUseCredits = jest.fn()
  const onExecuteOrderWithCard = jest.fn()
  const props = {
    asset: ITEM,
    assetType: AssetType.ITEM,
    isBuyingWithCryptoModalOpen: false,
    wallet: { address: '0xbuyer', networks: { [Network.MATIC]: { mana: 1000 }, [Network.ETHEREUM]: { mana: 0 } } },
    credits: null,
    isConnecting: false,
    onBuyWithCrypto,
    onExecuteOrderWithCard,
    onBuyItemWithCard: jest.fn(),
    onUseCredits,
    ...overrides
  } as unknown as Props

  const rendered = renderWithProviders(<BuyNFTButtons {...props} />, { initialEntries: [url] })
  // Re-renders the same component, which is what a dispatch sitting in the render body reacted to.
  const rerender = () => rendered.rerender(<BuyNFTButtons {...props} />)
  return { onBuyWithCrypto, onUseCredits, onExecuteOrderWithCard, rerender }
}

// A `buyWithCrypto=true` deep link opens the checkout on arrival. The call used to sit in the render
// body and reach the dispatch prop directly, which re-dispatched on every render and dropped the
// credits selection — the two things these tests pin.
describe('when a deep link asks for the checkout to be opened', () => {
  it('should open it once, not once per render', async () => {
    const { onBuyWithCrypto, rerender } = renderButtons('/?buyWithCrypto=true')

    await waitFor(() => expect(onBuyWithCrypto).toHaveBeenCalled())
    rerender()
    rerender()

    expect(onBuyWithCrypto).toHaveBeenCalledTimes(1)
  })

  it('should carry the credits selection that mobile-iap mode turns on', async () => {
    const { onBuyWithCrypto } = renderButtons('/?buyWithCrypto=true&view=mobile-iap')

    await waitFor(() => expect(onBuyWithCrypto).toHaveBeenCalled())
    expect(onBuyWithCrypto).toHaveBeenCalledWith(ITEM, null, true)
  })

  it('should carry the credits selection as off outside mobile-iap mode', async () => {
    const { onBuyWithCrypto } = renderButtons('/?buyWithCrypto=true')

    await waitFor(() => expect(onBuyWithCrypto).toHaveBeenCalled())
    expect(onBuyWithCrypto).toHaveBeenCalledWith(ITEM, null, false)
  })
})

describe('when no deep link asks for it', () => {
  it('should not open the checkout on its own', async () => {
    const { onBuyWithCrypto } = renderButtons('/')

    await waitFor(() => expect(screen.getByText('buy')).toBeInTheDocument())
    expect(onBuyWithCrypto).not.toHaveBeenCalled()
  })
})

describe('when the listing settles on a marketplace version Transak has no registration for', () => {
  beforeEach(async () => {
    mockProvidedAsset = {
      ...ITEM,
      tradeId: 'a-trade',
      tradeContractAddress: getContract(ContractName.OffChainMarketplaceV3, ChainId.MATIC_MAINNET).address
    } as unknown as Asset
    renderButtons('/')
    await screen.findByText('buy')
  })

  it('should not offer the card, since the widget could not execute the purchase', () => {
    expect(screen.queryByText('card')).not.toBeInTheDocument()
  })
})

describe('when the listing settles on a marketplace version Transak knows', () => {
  let card: HTMLElement

  beforeEach(async () => {
    mockProvidedAsset = {
      ...ITEM,
      tradeId: 'a-trade',
      tradeContractAddress: getContract(ContractName.OffChainMarketplaceV2, ChainId.MATIC_MAINNET).address
    } as unknown as Asset
    renderButtons('/')
    card = await screen.findByText('card')
  })

  it('should offer the card', () => {
    expect(card).toBeInTheDocument()
  })
})

describe('when the seller removed the marketplace permission to transfer the listed NFT', () => {
  let onBuyWithCrypto: jest.Mock

  beforeEach(async () => {
    mockProvidedAsset = { ...ITEM, tokenId: '25' } as unknown as Asset
    mockProvidedOrder = {
      id: 'an-order',
      chainId: ChainId.MATIC_MAINNET,
      marketplaceAddress: '0xmarketplace',
      owner: '0xseller',
      contractAddress: '0xcollection',
      tokenId: '25',
      price: ITEM_PRICE
    } as Order
    mockedUseListingAuthorization.mockReturnValue(ListingAuthorizationStatus.REVOKED)
    ;({ onBuyWithCrypto } = renderButtons('/?buyWithCrypto=true', { assetType: AssetType.NFT, tokenId: '25' }))
    await screen.findByTestId('listing-authorization-warning')
  })

  it('should tell the buyer why the listing cannot be bought', () => {
    expect(screen.getByTestId('listing-authorization-warning')).toHaveTextContent(t('listing_authorization.visitor'))
  })

  it('should not offer any way to pay', () => {
    expect(screen.queryByText('buy')).not.toBeInTheDocument()
  })

  it('should not open the checkout from the deep link', () => {
    expect(onBuyWithCrypto).not.toHaveBeenCalled()
  })
})

describe('when a deep link asks for the checkout while the seller permission is still being read', () => {
  let onBuyWithCrypto: jest.Mock
  let rerender: () => void

  beforeEach(async () => {
    mockProvidedAsset = { ...ITEM, tokenId: '25' } as unknown as Asset
    mockProvidedOrder = {
      id: 'an-order',
      chainId: ChainId.MATIC_MAINNET,
      marketplaceAddress: '0xmarketplace',
      owner: '0xseller',
      contractAddress: '0xcollection',
      tokenId: '25',
      price: ITEM_PRICE
    } as Order
    mockedUseListingAuthorization.mockReturnValue(ListingAuthorizationStatus.CHECKING)
    ;({ onBuyWithCrypto, rerender } = renderButtons('/?buyWithCrypto=true', { assetType: AssetType.NFT, tokenId: '25' }))
    await screen.findByText('buy')
  })

  it('should wait instead of opening the checkout', () => {
    expect(onBuyWithCrypto).not.toHaveBeenCalled()
  })

  describe('and the read finds the permission removed', () => {
    beforeEach(async () => {
      mockedUseListingAuthorization.mockReturnValue(ListingAuthorizationStatus.REVOKED)
      rerender()
      await screen.findByTestId('listing-authorization-warning')
    })

    it('should never open the checkout', () => {
      expect(onBuyWithCrypto).not.toHaveBeenCalled()
    })
  })

  describe('and the read finds the permission in place', () => {
    beforeEach(async () => {
      mockedUseListingAuthorization.mockReturnValue(ListingAuthorizationStatus.AUTHORIZED)
      rerender()
      await waitFor(() => expect(onBuyWithCrypto).toHaveBeenCalled())
    })

    it('should open the checkout once', () => {
      expect(onBuyWithCrypto).toHaveBeenCalledTimes(1)
    })
  })
})

describe('when the card is clicked before the seller permission was read', () => {
  let onExecuteOrderWithCard: jest.Mock

  beforeEach(() => {
    mockProvidedAsset = { ...ITEM, tokenId: '25' } as unknown as Asset
    mockProvidedOrder = {
      id: 'an-order',
      chainId: ChainId.MATIC_MAINNET,
      marketplaceAddress: '0xmarketplace',
      owner: '0xseller',
      contractAddress: '0xcollection',
      tokenId: '25',
      price: ITEM_PRICE
    } as Order
    mockedUseListingAuthorization.mockReturnValue(ListingAuthorizationStatus.CHECKING)
    ;({ onExecuteOrderWithCard } = renderButtons('/', { assetType: AssetType.NFT, tokenId: '25' }))
  })

  describe('and the read finds the permission removed', () => {
    beforeEach(async () => {
      mockedFetchListingAuthorization.mockResolvedValueOnce(ListingAuthorizationStatus.REVOKED)
      await userEvent.click(await screen.findByText('card'))
      // Settles the read the click started, so the assertion runs after the guard has made its decision.
      await act(async () => {
        await mockedFetchListingAuthorization.mock.results[0].value
      })
    })

    it('should not send the buyer to the card checkout', () => {
      expect(onExecuteOrderWithCard).not.toHaveBeenCalled()
    })
  })

  describe('and the read finds the permission in place', () => {
    beforeEach(async () => {
      mockedFetchListingAuthorization.mockResolvedValueOnce(ListingAuthorizationStatus.AUTHORIZED)
      await userEvent.click(await screen.findByText('card'))
    })

    it('should send the buyer to the card checkout', async () => {
      await waitFor(() => expect(onExecuteOrderWithCard).toHaveBeenCalledTimes(1))
    })
  })

  describe('and it is clicked again while the read runs', () => {
    beforeEach(async () => {
      let settle: (status: ListingAuthorizationStatus) => void = () => undefined
      mockedFetchListingAuthorization.mockReturnValueOnce(new Promise(resolve => (settle = resolve)))
      const card = await screen.findByText('card')
      await userEvent.click(card)
      await userEvent.click(card)
      await act(async () => {
        settle(ListingAuthorizationStatus.AUTHORIZED)
        await mockedFetchListingAuthorization.mock.results[0].value
      })
    })

    it('should read the permission once', () => {
      expect(mockedFetchListingAuthorization).toHaveBeenCalledTimes(1)
    })

    it('should open the card checkout once', () => {
      expect(onExecuteOrderWithCard).toHaveBeenCalledTimes(1)
    })
  })
})

describe('when a deep link already opened the checkout and the permission is read again later', () => {
  let onBuyWithCrypto: jest.Mock
  let rerender: () => void

  beforeEach(async () => {
    mockProvidedAsset = { ...ITEM, tokenId: '25' } as unknown as Asset
    mockProvidedOrder = {
      id: 'an-order',
      chainId: ChainId.MATIC_MAINNET,
      marketplaceAddress: '0xmarketplace',
      owner: '0xseller',
      contractAddress: '0xcollection',
      tokenId: '25',
      price: ITEM_PRICE
    } as Order
    mockedUseListingAuthorization.mockReturnValue(ListingAuthorizationStatus.AUTHORIZED)
    ;({ onBuyWithCrypto, rerender } = renderButtons('/?buyWithCrypto=true', { assetType: AssetType.NFT, tokenId: '25' }))
    await waitFor(() => expect(onBuyWithCrypto).toHaveBeenCalled())
    mockedUseListingAuthorization.mockReturnValue(ListingAuthorizationStatus.REVOKED)
    rerender()
    await screen.findByTestId('listing-authorization-warning')
    mockedUseListingAuthorization.mockReturnValue(ListingAuthorizationStatus.AUTHORIZED)
    rerender()
    await screen.findByText('buy')
  })

  it('should not open the checkout a second time without a click', () => {
    expect(onBuyWithCrypto).toHaveBeenCalledTimes(1)
  })
})

// The mobile in-app view is the one place the buy box still spends credits: it always pays with them,
// so the single checkout button is gated on the balance rather than offered as a choice.
describe('when the page is opened in the mobile in-app view', () => {
  let onBuyWithCrypto: jest.Mock
  let onUseCredits: jest.Mock
  let credits: CreditsResponse

  describe('and the credits balance covers the price', () => {
    beforeEach(async () => {
      credits = { totalCredits: ITEM_PRICE } as unknown as CreditsResponse
      ;({ onBuyWithCrypto, onUseCredits } = renderButtons('/?view=mobile-iap', { credits }))
      await screen.findByRole('button')
    })

    it('should switch the purchase to credits', () => {
      expect(onUseCredits).toHaveBeenCalledWith(true)
    })

    it('should let the buyer check out', () => {
      expect(screen.getByRole('button')).toBeEnabled()
    })

    describe('and the buyer checks out', () => {
      beforeEach(async () => {
        await userEvent.click(screen.getByRole('button'))
      })

      it('should pay the purchase with credits', () => {
        expect(onBuyWithCrypto).toHaveBeenCalledWith(ITEM, null, true)
      })
    })
  })

  describe('and the credits balance falls short of the price', () => {
    beforeEach(async () => {
      credits = { totalCredits: '1' } as unknown as CreditsResponse
      renderButtons('/?view=mobile-iap', { credits })
      await screen.findByRole('button')
    })

    it('should not let the buyer check out', () => {
      expect(screen.getByRole('button')).toBeDisabled()
    })
  })

  describe('and the listing is priced in MANA by a trade', () => {
    beforeEach(() => {
      credits = { totalCredits: ITEM_PRICE } as unknown as CreditsResponse
      mockProvidedAsset = { ...ITEM, tradeId: 'a-mana-trade' } as unknown as Asset
      mockedGetChainIdByNetwork.mockReturnValue(ChainId.MATIC_MAINNET)
    })

    afterEach(() => {
      mockedGetChainIdByNetwork.mockReset()
      mockedFetchTradePricing.mockReset()
    })

    describe('and the credits balance covers the price', () => {
      beforeEach(() => {
        mockedFetchTradePricing.mockResolvedValueOnce({ denomination: PriceDenomination.MANA, marketplaceAddress: '0xmarketplace' })
        renderButtons('/?view=mobile-iap', { credits })
      })

      it('should let the buyer check out', async () => {
        await waitFor(() => expect(screen.getByRole('button')).toBeEnabled())
      })
    })

    describe('and the trade cannot be read', () => {
      beforeEach(async () => {
        mockedFetchTradePricing.mockResolvedValueOnce({ denomination: PriceDenomination.MANA, marketplaceAddress: null })
        renderButtons('/?view=mobile-iap', { credits })
        await act(async () => {
          await new Promise(resolve => setTimeout(resolve, 0))
        })
      })

      it('should not let the buyer check out', () => {
        expect(screen.getByRole('button')).toBeDisabled()
      })
    })
  })

  describe('and the listing is priced in USD', () => {
    let peggedPricing: TradePricing

    beforeEach(() => {
      // $1.20, which at $0.05 per MANA costs 24 MANA.
      mockProvidedAsset = { ...ITEM, price: '1200000000000000000', tradeId: 'a-usd-pegged-trade' } as unknown as Asset
      peggedPricing = { denomination: PriceDenomination.USD_PEGGED, marketplaceAddress: '0xmarketplace' }
      mockedGetChainIdByNetwork.mockReturnValue(ChainId.MATIC_MAINNET)
      mockedFetchManaUsdRate.mockResolvedValue({ answer: 5000000n, decimals: 8 })
    })

    afterEach(() => {
      mockedGetChainIdByNetwork.mockReset()
      mockedFetchTradePricing.mockReset()
      mockedFetchManaUsdRate.mockReset()
    })

    describe('and the credits balance covers the USD amount but not the MANA it costs', () => {
      beforeEach(async () => {
        credits = { totalCredits: '23000000000000000000' } as unknown as CreditsResponse
        mockedFetchTradePricing.mockResolvedValueOnce(peggedPricing)
        renderButtons('/?view=mobile-iap', { credits })
        // Settles the price, so the assertion runs on the final answer and not on the pending one.
        await act(async () => {
          await new Promise(resolve => setTimeout(resolve, 0))
        })
      })

      it('should not let the buyer check out', () => {
        expect(screen.getByRole('button')).toBeDisabled()
      })
    })

    describe('and the credits balance covers the MANA it costs', () => {
      beforeEach(async () => {
        credits = { totalCredits: '24000000000000000000' } as unknown as CreditsResponse
        mockedFetchTradePricing.mockResolvedValueOnce(peggedPricing)
        renderButtons('/?view=mobile-iap', { credits })
        await act(async () => {
          await new Promise(resolve => setTimeout(resolve, 0))
        })
      })

      it('should not let the buyer check out, as credits cannot settle a USD price', () => {
        expect(screen.getByRole('button')).toBeDisabled()
      })
    })

    describe('and the price is still being read', () => {
      beforeEach(() => {
        credits = { totalCredits: ITEM_PRICE } as unknown as CreditsResponse
        mockedFetchTradePricing.mockReturnValueOnce(new Promise(() => undefined))
        renderButtons('/?view=mobile-iap', { credits })
      })

      it('should not let the buyer check out yet', () => {
        expect(screen.getByRole('button')).toBeDisabled()
      })
    })

    describe('and the MANA rate cannot be read', () => {
      beforeEach(async () => {
        credits = { totalCredits: ITEM_PRICE } as unknown as CreditsResponse
        mockedFetchTradePricing.mockResolvedValueOnce(peggedPricing)
        mockedFetchManaUsdRate.mockReset()
        mockedFetchManaUsdRate.mockRejectedValueOnce(new Error('No oracle'))
        renderButtons('/?view=mobile-iap', { credits })
        await act(async () => {
          await new Promise(resolve => setTimeout(resolve, 0))
        })
      })

      it('should not let the buyer check out', () => {
        expect(screen.getByRole('button')).toBeDisabled()
      })
    })

    describe('and it is the resale of an NFT', () => {
      beforeEach(async () => {
        credits = { totalCredits: '23000000000000000000' } as unknown as CreditsResponse
        mockProvidedAsset = { ...ITEM, tokenId: '25' } as unknown as Asset
        mockProvidedOrder = { id: 'an-order', price: '1200000000000000000', tradeId: 'a-usd-pegged-trade' } as Order
        mockedFetchTradePricing.mockResolvedValueOnce(peggedPricing)
        renderButtons('/?view=mobile-iap', { credits, assetType: AssetType.NFT, tokenId: '25' })
        await act(async () => {
          await new Promise(resolve => setTimeout(resolve, 0))
        })
      })

      it('should not let the buyer check out with credits that only cover the USD amount', () => {
        expect(screen.getByRole('button')).toBeDisabled()
      })
    })
  })
})

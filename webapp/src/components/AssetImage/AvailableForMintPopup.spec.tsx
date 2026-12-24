import { act, screen } from '@testing-library/react'
import { ChainId, Network, Rarity } from '@dcl/schemas'
import { getChainIdByNetwork } from 'decentraland-dapps/dist/lib/eth'
import { PriceDenomination, fetchTradePricing } from '../../modules/trade/denomination'
import { fetchManaUsdRate } from '../../modules/trade/manaRate'
import { renderWithProviders } from '../../utils/test'
import AvailableForMintPopup from './AvailableForMintPopup'
import { AvailableForMintPopupType } from './AssetImage.types'

jest.mock('decentraland-dapps/dist/lib/eth', () => ({
  ...jest.requireActual<typeof import('decentraland-dapps/dist/lib/eth')>('decentraland-dapps/dist/lib/eth'),
  getChainIdByNetwork: jest.fn()
}))
jest.mock('../../modules/trade/denomination', () => ({
  ...jest.requireActual<typeof import('../../modules/trade/denomination')>('../../modules/trade/denomination'),
  fetchTradePricing: jest.fn()
}))
// Only the oracle read is stubbed; the conversion arithmetic stays real.
jest.mock('../../modules/trade/manaRate', () => ({
  ...jest.requireActual<typeof import('../../modules/trade/manaRate')>('../../modules/trade/manaRate'),
  fetchManaUsdRate: jest.fn()
}))
jest.mock('../ManaToFiat', () => ({
  ManaToFiat: ({ mana }: { mana: string }) => <span data-testid="mana-to-fiat">{mana}</span>
}))

const mockedGetChainIdByNetwork = getChainIdByNetwork as jest.MockedFunction<typeof getChainIdByNetwork>
const mockedFetchTradePricing = fetchTradePricing as jest.MockedFunction<typeof fetchTradePricing>
const mockedFetchManaUsdRate = fetchManaUsdRate as jest.MockedFunction<typeof fetchManaUsdRate>

describe('when rendering the available for mint popup', () => {
  let props: AvailableForMintPopupType

  beforeEach(() => {
    props = {
      price: '1200000000000000000',
      tradeId: undefined,
      stock: 89,
      rarity: Rarity.LEGENDARY,
      contractAddress: '0xcollection',
      itemId: '3',
      network: Network.MATIC
    }
    mockedGetChainIdByNetwork.mockReturnValue(ChainId.MATIC_MAINNET)
  })

  afterEach(() => {
    mockedGetChainIdByNetwork.mockReset()
    mockedFetchTradePricing.mockReset()
    mockedFetchManaUsdRate.mockReset()
  })

  describe('and the mint is priced in USD', () => {
    beforeEach(() => {
      props = { ...props, tradeId: 'a-usd-pegged-trade' }
      mockedFetchTradePricing.mockResolvedValueOnce({
        denomination: PriceDenomination.USD_PEGGED,
        marketplaceAddress: '0xmarketplace'
      })
    })

    describe('and the MANA rate can be read', () => {
      beforeEach(async () => {
        // $0.05 per MANA, so $1.20 costs 24 MANA.
        mockedFetchManaUsdRate.mockResolvedValueOnce({ answer: 5000000n, decimals: 8 })
        renderWithProviders(<AvailableForMintPopup {...props} />)
        await screen.findByTestId('pegged-mana-price')
      })

      it('should show the MANA the mint costs', () => {
        expect(screen.getByTestId('pegged-mana-price')).toHaveTextContent('~24')
      })

      it('should not show the USD amount as if it was MANA', () => {
        expect(screen.queryByText('1.2')).not.toBeInTheDocument()
      })

      it('should not show a fiat value computed from the USD amount', () => {
        expect(screen.queryByTestId('mana-to-fiat')).not.toBeInTheDocument()
      })
    })

    describe('and the MANA rate cannot be read', () => {
      beforeEach(async () => {
        mockedFetchManaUsdRate.mockRejectedValueOnce(new Error('No oracle'))
        renderWithProviders(<AvailableForMintPopup {...props} />)
        await screen.findByTestId('pegged-mana-price-unavailable')
      })

      it('should not show the USD amount as if it was MANA', () => {
        expect(screen.queryByText('1.2')).not.toBeInTheDocument()
      })
    })
  })

  describe('and the mint is priced in MANA by a trade', () => {
    beforeEach(async () => {
      props = { ...props, tradeId: 'a-mana-trade' }
      mockedFetchTradePricing.mockResolvedValueOnce({ denomination: PriceDenomination.MANA, marketplaceAddress: '0xmarketplace' })
      renderWithProviders(<AvailableForMintPopup {...props} />)
      // Settles the trade, so the assertions run on the final answer and not on the first paint.
      await act(async () => {
        await new Promise(resolve => setTimeout(resolve, 0))
      })
    })

    it('should show the listed price as MANA', () => {
      expect(screen.getByText('1.2')).toBeInTheDocument()
    })

    it('should show the fiat value of the listed price', () => {
      expect(screen.getByTestId('mana-to-fiat')).toHaveTextContent('1200000000000000000')
    })
  })

  describe('and the mint has no trade behind it', () => {
    beforeEach(() => {
      renderWithProviders(<AvailableForMintPopup {...props} />)
    })

    it('should show the listed price as MANA', () => {
      expect(screen.getByText('1.2')).toBeInTheDocument()
    })

    it('should show the fiat value of the listed price', () => {
      expect(screen.getByTestId('mana-to-fiat')).toHaveTextContent('1200000000000000000')
    })
  })
})

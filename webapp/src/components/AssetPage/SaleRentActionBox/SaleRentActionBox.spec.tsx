import { screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { ChainId, NFTCategory, Network, Order, RentalListing, RentalStatus } from '@dcl/schemas'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Wallet } from 'decentraland-dapps/dist/modules/wallet/types'
import { STOLEN_NFT_KEYS } from '../../../lib/stolenNfts'
import { EstateSnapshotStatus } from '../../../modules/nft/hooks'
import { NFT } from '../../../modules/nft/types'
import { ListingAuthorizationStatus } from '../../../modules/order/authorization'
import { useListingAuthorization } from '../../../modules/order/hooks'
import { VendorName } from '../../../modules/vendor'
import { renderWithProviders } from '../../../utils/test'
import SaleRentActionBox from './SaleRentActionBox'
import { Props } from './SaleRentActionBox.types'

jest.mock('../../../modules/trade/hooks', () => ({
  useCheckoutPriceInMana: () => ({ status: 'ready', manaWei: '1', isUSDPegged: false })
}))
jest.mock('../SaleActionBox/BuyNFTButtons/BuyWithCryptoButton', () => ({
  BuyWithCryptoButton: () => <div data-testid="buy-with-crypto-button" />
}))
jest.mock('../../BidButton', () => ({ __esModule: true, default: () => <div data-testid="bid-button" /> }))
jest.mock('../../ListingPrice', () => ({ ListingPrice: () => <div /> }))
jest.mock('./PeriodsDropdown', () => ({
  PeriodsDropdown: ({ onChange }: { onChange: (index: number) => void }) => (
    <button data-testid="periods-dropdown" onClick={() => onChange(0)}>
      7 days
    </button>
  )
}))
jest.mock('../../../modules/order/hooks', () => ({ useListingAuthorization: jest.fn() }))

const mockedUseListingAuthorization = useListingAuthorization as jest.MockedFunction<typeof useListingAuthorization>

const [stolenChainId, stolenContractAddress, stolenTokenId] = STOLEN_NFT_KEYS.find(key => key.startsWith('1:'))!.split(':')

describe('SaleRentActionBox', () => {
  let props: Props
  let nft: NFT

  beforeEach(() => {
    nft = {
      id: 'a-parcel',
      contractAddress: '0xcontract',
      tokenId: '1',
      chainId: ChainId.ETHEREUM_MAINNET,
      network: Network.ETHEREUM,
      category: NFTCategory.PARCEL,
      owner: '0xowner',
      vendor: VendorName.DECENTRALAND,
      data: { parcel: { x: '1', y: '1', description: null } }
    } as NFT
    props = {
      nft,
      wallet: { address: '0xbuyer' } as Wallet,
      rental: null,
      order: { price: '1', network: Network.ETHEREUM, createdAt: Date.now() } as unknown as Order,
      userHasAlreadyBidsOnNft: false,
      currentMana: 10,
      isCrossChainLandEnabled: true,
      onRent: jest.fn(),
      onBuyWithCrypto: jest.fn()
    }
  })

  describe('when the seller removed the marketplace permission to transfer it', () => {
    beforeEach(() => {
      mockedUseListingAuthorization.mockReturnValue(ListingAuthorizationStatus.REVOKED)
    })

    afterEach(() => {
      mockedUseListingAuthorization.mockReset()
    })

    describe('and a visitor is looking at it', () => {
      it('should replace the buy button with the reason it cannot be bought', () => {
        const { getByText, queryByTestId } = renderWithProviders(<SaleRentActionBox {...props} />)
        expect(getByText(t('listing_authorization.visitor'))).toBeInTheDocument()
        expect(queryByTestId('buy-with-crypto-button')).not.toBeInTheDocument()
      })

      it('should still let the visitor make an offer', () => {
        const { getByTestId } = renderWithProviders(<SaleRentActionBox {...props} />)
        expect(getByTestId('bid-button')).toBeInTheDocument()
      })
    })

    describe('and the owner is looking at it', () => {
      beforeEach(() => {
        props.wallet = { address: '0xowner' } as Wallet
      })

      it('should tell the owner they removed the permission', () => {
        const { getByText } = renderWithProviders(<SaleRentActionBox {...props} />)
        expect(getByText(t('listing_authorization.owner'))).toBeInTheDocument()
      })
    })
  })

  describe('when the nft was not reported as stolen', () => {
    it('should render the buy and the bid buttons', () => {
      const { getByTestId } = renderWithProviders(<SaleRentActionBox {...props} />)
      expect(getByTestId('buy-with-crypto-button')).toBeInTheDocument()
      expect(getByTestId('bid-button')).toBeInTheDocument()
    })
  })

  describe('when the nft was reported as stolen', () => {
    beforeEach(() => {
      props.nft = { ...nft, chainId: Number(stolenChainId), contractAddress: stolenContractAddress, tokenId: stolenTokenId } as NFT
    })

    it('should not render the buy and the bid buttons', () => {
      const { queryByTestId } = renderWithProviders(<SaleRentActionBox {...props} />)
      expect(queryByTestId('buy-with-crypto-button')).not.toBeInTheDocument()
      expect(queryByTestId('bid-button')).not.toBeInTheDocument()
    })

    it('should not render the listing price', () => {
      const { queryByText } = renderWithProviders(<SaleRentActionBox {...props} />)
      expect(queryByText(t('global.price'))).not.toBeInTheDocument()
    })
  })

  describe('when the nft has an open rental listing', () => {
    beforeEach(() => {
      props.order = null
      props.rental = {
        id: 'a-rental',
        status: RentalStatus.OPEN,
        periods: [{ pricePerDay: '100000000000000000000', maxDays: 7, minDays: 7 }],
        network: Network.ETHEREUM,
        tenant: null,
        lessor: '0xowner'
      } as RentalListing
    })

    describe('and the listing is for an Estate', () => {
      let user: ReturnType<typeof userEvent.setup>

      beforeEach(() => {
        user = userEvent.setup()
        props.nft = { ...nft, category: NFTCategory.ESTATE }
        props.currentMana = 1000
      })

      afterEach(() => {
        jest.clearAllMocks()
      })

      describe.each([EstateSnapshotStatus.LOADING, EstateSnapshotStatus.OUT_OF_SYNC, EstateSnapshotStatus.UNAVAILABLE])(
        'and the composition is %s',
        status => {
          beforeEach(async () => {
            props.estateSnapshot = { status, retry: jest.fn(), confirm: jest.fn() }
            renderWithProviders(<SaleRentActionBox {...props} />)
            await user.click(screen.getByRole('button', { name: '7 days' }))
          })

          it('should keep the rent action disabled after selecting a period', () => {
            expect(screen.getAllByRole('button', { name: t('global.rent') }).every(button => button.hasAttribute('disabled'))).toBe(true)
          })
        }
      )

      describe('and the composition was verified', () => {
        beforeEach(async () => {
          props.estateSnapshot = { status: EstateSnapshotStatus.READY, fingerprint: '0x1234', retry: jest.fn(), confirm: jest.fn() }
          renderWithProviders(<SaleRentActionBox {...props} />)
          await user.click(screen.getByRole('button', { name: '7 days' }))
          await user.click(screen.getAllByRole('button', { name: t('global.rent') }).find(button => !button.hasAttribute('disabled'))!)
        })

        it('should open the confirmation with the reviewed fingerprint', () => {
          expect(props.onRent).toHaveBeenCalledWith(0, props.estateSnapshot?.fingerprint)
        })
      })
    })

    describe('and it was not reported as stolen', () => {
      it('should render the rent view', () => {
        const { getByTestId } = renderWithProviders(<SaleRentActionBox {...props} />)
        expect(getByTestId('periods-dropdown')).toBeInTheDocument()
      })
    })

    describe('and it was reported as stolen', () => {
      beforeEach(() => {
        props.nft = { ...nft, chainId: Number(stolenChainId), contractAddress: stolenContractAddress, tokenId: stolenTokenId } as NFT
      })

      it('should render the warning without any rent, buy or bid options', () => {
        const { getByTestId, queryByTestId, queryByText } = renderWithProviders(<SaleRentActionBox {...props} />)
        expect(getByTestId('stolen-nft-warning')).toBeInTheDocument()
        expect(queryByTestId('periods-dropdown')).not.toBeInTheDocument()
        expect(queryByText('Rent')).not.toBeInTheDocument()
        expect(queryByTestId('buy-with-crypto-button')).not.toBeInTheDocument()
        expect(queryByTestId('bid-button')).not.toBeInTheDocument()
      })
    })
  })
})

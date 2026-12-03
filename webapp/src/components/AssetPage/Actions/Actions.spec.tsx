import { Bid, Order } from '@dcl/schemas'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Wallet } from 'decentraland-dapps/dist/modules/wallet'
import { STOLEN_NFT_KEYS } from '../../../lib/stolenNfts'
import { NFT } from '../../../modules/nft/types'
import { ListingAuthorizationStatus } from '../../../modules/order/authorization'
import { useGetCurrentOrder, useListingAuthorization } from '../../../modules/order/hooks'
import { VendorName } from '../../../modules/vendor'
import { renderWithProviders } from '../../../utils/test'
import Actions from './Actions'
import { Props } from './Actions.types'

jest.mock('../../../modules/order/hooks')

const mockedUseListingAuthorization = useListingAuthorization as jest.MockedFunction<typeof useListingAuthorization>
const mockedUseGetCurrentOrder: jest.MockedFunction<typeof useGetCurrentOrder> = useGetCurrentOrder as jest.MockedFunction<
  typeof useGetCurrentOrder
>

describe('Actions Component', () => {
  let props: Props
  let nft: NFT
  let wallet: Wallet
  let order: Order | null
  let bids: Bid[]
  let onBuyWithCrypto: (order: Order) => void
  let onLeavingSite
  let address: string

  beforeEach(() => {
    mockedUseGetCurrentOrder.mockReset()
    address = '0xAnAddress'
    wallet = { address: 'user-wallet-address' } as Wallet
    nft = {
      contractAddress: 'nft-contract-address',
      tokenId: 'nft-token-id',
      vendor: VendorName.DECENTRALAND,
      data: {}
    } as NFT
    bids = []
    onBuyWithCrypto = jest.fn()
    onLeavingSite = jest.fn()
    props = {
      wallet,
      nft,
      bids,
      onBuyWithCrypto,
      onLeavingSite
    }
  })

  describe('and it has an order', () => {
    beforeEach(() => {
      order = {} as Order
      mockedUseGetCurrentOrder.mockReturnValue(order)
    })
    describe('and it is owner and can sell', () => {
      beforeEach(() => {
        nft.owner = address
        wallet.address = nft.owner
      })
      it('should render the update and the cancel sale button', () => {
        const { queryByText } = renderWithProviders(<Actions {...props} />)
        const updateButton = queryByText(t('asset_page.actions.update'))
        const cancelButton = queryByText(t('asset_page.actions.cancel_sale'))
        expect(updateButton).toBeInTheDocument()
        expect(cancelButton).toBeInTheDocument()
      })
    })
    describe('and the seller removed the marketplace permission to transfer it', () => {
      beforeEach(() => {
        mockedUseListingAuthorization.mockReturnValue(ListingAuthorizationStatus.REVOKED)
      })

      afterEach(() => {
        mockedUseListingAuthorization.mockReset()
      })

      describe('and a visitor is looking at it', () => {
        beforeEach(() => {
          nft.owner = '0xAnotherAddress'
          wallet.address = address
        })

        it('should replace the buy button with the reason it cannot be bought', () => {
          const { getByText, queryByText } = renderWithProviders(<Actions {...props} />)
          expect(getByText(t('listing_authorization.visitor'))).toBeInTheDocument()
          expect(queryByText(t('asset_page.actions.buy_with_mana'))).not.toBeInTheDocument()
        })
      })

      describe('and the owner is looking at it', () => {
        beforeEach(() => {
          nft.owner = address
          wallet.address = nft.owner
        })

        it('should tell the owner they removed the permission', () => {
          const { getByText } = renderWithProviders(<Actions {...props} />)
          expect(getByText(t('listing_authorization.owner'))).toBeInTheDocument()
        })
      })
    })
    describe('and its not the owner', () => {
      beforeEach(() => {
        nft.owner = '0xAnotherAddress'
        wallet.address = address
      })
      it('should render the bid button and not render the update and the cancel sale button', () => {
        const { queryByText } = renderWithProviders(<Actions {...props} />)
        const bidButton = queryByText(t('asset_page.actions.bid'))
        const updateButton = queryByText(t('asset_page.actions.update'))
        const cancelButton = queryByText(t('asset_page.actions.cancel_sale'))
        expect(bidButton).toBeInTheDocument()
        expect(updateButton).not.toBeInTheDocument()
        expect(cancelButton).not.toBeInTheDocument()
      })

      describe('and the nft was reported as stolen', () => {
        beforeEach(() => {
          const [chainId, contractAddress, tokenId] = STOLEN_NFT_KEYS[0].split(':')
          props.nft = { ...nft, chainId: Number(chainId), contractAddress, tokenId } as NFT
        })

        it('should not render the buy and the bid buttons', () => {
          const { queryByText } = renderWithProviders(<Actions {...props} />)
          expect(queryByText(t('asset_page.actions.buy_with_mana'))).not.toBeInTheDocument()
          expect(queryByText(t('asset_page.actions.bid'))).not.toBeInTheDocument()
        })
      })
    })
  })
  describe('and there is no order', () => {
    beforeEach(() => {
      order = null
      mockedUseGetCurrentOrder.mockReturnValue(order)
    })
    describe('and its the owner', () => {
      beforeEach(() => {
        nft.owner = address
        wallet.address = nft.owner
      })
      describe('and its an ENS name', () => {
        beforeEach(() => {
          nft.data.ens = { subdomain: '' }
        })
        it('should render the manage button', () => {
          const { queryByText } = renderWithProviders(<Actions {...props} />)
          const manageButton = queryByText(t('asset_page.actions.manage'))
          expect(manageButton).toBeInTheDocument()
        })
      })
      it('should render the sell and transfer button', () => {
        const { queryByText } = renderWithProviders(<Actions {...props} />)
        const sellButton = queryByText(t('asset_page.actions.sell'))
        const transferButton = queryByText(t('asset_page.actions.transfer'))
        expect(sellButton).toBeInTheDocument()
        expect(transferButton).toBeInTheDocument()
      })
    })
    describe('and it is not the owner', () => {
      beforeEach(() => {
        nft.owner = '0xAnotherAddress'
        wallet.address = address
      })
      it('should render the bid button', () => {
        const { queryByText } = renderWithProviders(<Actions {...props} />)
        const bidButton = queryByText(t('asset_page.actions.bid'))
        expect(bidButton).toBeInTheDocument()
      })

      describe('and the nft was reported as stolen', () => {
        beforeEach(() => {
          const [chainId, contractAddress, tokenId] = STOLEN_NFT_KEYS[0].split(':')
          props.nft = { ...nft, chainId: Number(chainId), contractAddress, tokenId } as NFT
        })

        it('should not render the bid button', () => {
          const { queryByText } = renderWithProviders(<Actions {...props} />)
          expect(queryByText(t('asset_page.actions.bid'))).not.toBeInTheDocument()
        })
      })
    })
  })
})

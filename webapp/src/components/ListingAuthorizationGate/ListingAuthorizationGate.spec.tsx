import { render, screen } from '@testing-library/react'
import { ChainId, Order } from '@dcl/schemas'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { ListingAuthorizationStatus } from '../../modules/order/authorization'
import { useListingAuthorization } from '../../modules/order/hooks'
import ListingAuthorizationGate from './ListingAuthorizationGate'

jest.mock('../../modules/order/hooks', () => ({
  useListingAuthorization: jest.fn()
}))

const mockedUseListingAuthorization = useListingAuthorization as jest.MockedFunction<typeof useListingAuthorization>

describe('when rendering the gate for a listing', () => {
  let order: Order

  beforeEach(() => {
    order = {
      id: 'an-order',
      chainId: ChainId.MATIC_MAINNET,
      marketplaceAddress: '0xmarketplace',
      owner: '0xseller',
      contractAddress: '0xcollection',
      tokenId: '25'
    } as Order
  })

  afterEach(() => {
    jest.resetAllMocks()
  })

  describe.each([ListingAuthorizationStatus.AUTHORIZED, ListingAuthorizationStatus.CHECKING, ListingAuthorizationStatus.UNKNOWN])(
    'and the seller permission is %s',
    status => {
      beforeEach(() => {
        mockedUseListingAuthorization.mockReturnValue(status)
        render(
          <ListingAuthorizationGate order={order}>
            <button>buy</button>
          </ListingAuthorizationGate>
        )
      })

      it('should render what it wraps', () => {
        expect(screen.getByRole('button', { name: 'buy' })).toBeInTheDocument()
      })

      it('should not show the warning', () => {
        expect(screen.queryByTestId('listing-authorization-warning')).not.toBeInTheDocument()
      })
    }
  )

  describe('and the seller removed the permission', () => {
    beforeEach(() => {
      mockedUseListingAuthorization.mockReturnValue(ListingAuthorizationStatus.REVOKED)
    })

    describe('and a visitor is looking at it', () => {
      beforeEach(() => {
        render(
          <ListingAuthorizationGate order={order}>
            <button>buy</button>
          </ListingAuthorizationGate>
        )
      })

      it('should replace what it wraps', () => {
        expect(screen.queryByRole('button', { name: 'buy' })).not.toBeInTheDocument()
      })

      it('should tell the visitor that the seller removed the permission', () => {
        expect(screen.getByText(t('listing_authorization.visitor'))).toBeInTheDocument()
      })
    })

    describe('and the seller is looking at their own listing', () => {
      beforeEach(() => {
        render(<ListingAuthorizationGate order={order} isOwnListing />)
      })

      it('should tell the seller that they removed the permission and what to do', () => {
        expect(screen.getByText(t('listing_authorization.owner'))).toBeInTheDocument()
      })
    })
  })
})

import { screen } from '@testing-library/react'
import { userEvent } from '@testing-library/user-event'
import { Network, NFTCategory, RentalListing } from '@dcl/schemas'
import { NFT } from '../../../modules/nft/types'
import { renderWithProviders } from '../../../utils/test'
import ConfirmRentModal from './ConfirmRentModal.container'
import { Metadata } from './ConfirmRentModal.types'

describe('when confirming an Estate rental', () => {
  let metadata: Metadata
  let user: ReturnType<typeof userEvent.setup>

  beforeEach(() => {
    user = userEvent.setup()
    metadata = {
      nft: {
        name: 'Test Estate',
        category: NFTCategory.ESTATE,
        network: Network.ETHEREUM,
        data: {
          estate: {
            size: 2,
            parcels: [
              { x: -1, y: 2 },
              { x: 0, y: 2 }
            ]
          }
        }
      } as NFT,
      rental: { periods: [{ pricePerDay: '1000000000000000000', maxDays: 7, minDays: 7 }] } as RentalListing,
      selectedPeriodIndex: 0,
      estateFingerprint: '0x1234'
    }
    renderWithProviders(<ConfirmRentModal name="ConfirmRentModal" metadata={metadata} onClose={jest.fn()} />)
  })

  afterEach(() => {
    jest.clearAllMocks()
  })

  it('should show the number of LANDs before confirming', () => {
    expect(screen.getByText('2 LAND')).toBeVisible()
  })

  describe('and the renter expands the parcel list', () => {
    beforeEach(async () => {
      await user.click(screen.getByText('2 LAND'))
    })

    it('should show the coordinates reviewed on the Estate page', () => {
      expect(screen.getByText('(-1, 2) · (0, 2)')).toBeVisible()
    })
  })
})

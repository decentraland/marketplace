import { useStore } from 'react-redux'
import { act, fireEvent } from '@testing-library/react'
import { Store } from 'redux'
import { Bid, BidSortBy, ChainId, Network } from '@dcl/schemas'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { acceptBidFailure } from '../../../../modules/bid/actions'
import { NFT } from '../../../../modules/nft/types'
import { marketplaceAPI } from '../../../../modules/vendor/decentraland/marketplace/api'
import { BID_CHANGED_ERROR } from '../../../../utils/reviewedTrade'
import { renderWithProviders } from '../../../../utils/test'
import { BidsTableContent } from './BidsTableContent'
import { Props } from './BidsTableContent.types'

jest.mock('../../../../modules/vendor/decentraland/marketplace/api')
jest.mock('../../../../modules/contract/hooks', () => ({ useERC721ContractName: () => 'LAND' }))
jest.mock('../../../AssetProvider', () => ({
  AssetProvider: ({ children }: { children: (asset: unknown) => JSX.Element | null }) =>
    children({ id: 'an-id', name: 'aName', network: 'ETHEREUM', data: {} })
}))
jest.mock('../../../LinkedProfile', () => ({ LinkedProfile: () => null }))
jest.mock('../../../ManaToFiat', () => ({ ManaToFiat: () => null }))

let store: Store
const StoreProbe = () => {
  store = useStore()
  return null
}

const STOLEN_LAND = {
  contractAddress: '0xf87e31492faf9a91b02ee0deaad50d51d56d5d4d',
  tokenId: '115792089237316195423570985008687907802567911994420732983414767500579666133014'
}

function renderBidsTableContent(nft: Partial<NFT>, address = '0xvisitor') {
  const props = {
    asset: { id: 'an-id', owner: '0xowner', chainId: ChainId.ETHEREUM_MAINNET, network: Network.ETHEREUM, ...nft } as NFT,
    address,
    sortBy: BidSortBy.MOST_EXPENSIVE,
    isAcceptingBid: false,
    onAccept: jest.fn(),
    onAuthorizedAction: jest.fn(),
    onCloseAuthorization: jest.fn(),
    isLoadingAuthorization: false,
    authorizationError: null,
    isMagicAutoSignEnabled: false
  } as unknown as Props
  return renderWithProviders(
    <>
      <StoreProbe />
      <BidsTableContent {...props} />
    </>
  )
}

beforeEach(() => {
  ;(marketplaceAPI.fetchBids as jest.Mock).mockResolvedValue({ results: [], total: 0 })
})

describe('when the NFT has no bids', () => {
  describe('and it was not stolen', () => {
    it('should show the make offer button', async () => {
      const screen = renderBidsTableContent({ contractAddress: STOLEN_LAND.contractAddress, tokenId: '1' })
      expect(await screen.findByRole('button', { name: t('bids_table.make_offer') })).toBeInTheDocument()
    })
  })

  describe('and it was stolen', () => {
    it('should not show the make offer button', async () => {
      const screen = renderBidsTableContent(STOLEN_LAND)
      expect(await screen.findByText(t('bids_table.no_bids'))).toBeInTheDocument()
      expect(screen.queryByRole('button', { name: t('bids_table.make_offer') })).not.toBeInTheDocument()
    })
  })
})

describe('when the owner of the NFT opens the confirmation of a bid', () => {
  let bid: Bid
  let screen: ReturnType<typeof renderBidsTableContent>

  beforeEach(async () => {
    bid = {
      id: 'a-bid-id',
      tradeId: 'a-trade-id',
      bidder: '0xbidder',
      seller: '0xowner',
      price: '1000000000000000000',
      contractAddress: STOLEN_LAND.contractAddress,
      tokenId: '1',
      network: Network.ETHEREUM,
      chainId: ChainId.ETHEREUM_MAINNET,
      createdAt: 1,
      expiresAt: Date.now() + 100000
    } as unknown as Bid
    ;(marketplaceAPI.fetchBids as jest.Mock).mockResolvedValue({ results: [bid], total: 1 })
    screen = renderBidsTableContent({ contractAddress: STOLEN_LAND.contractAddress, tokenId: '1' }, '0xowner')
    act(() => {
      store.dispatch(acceptBidFailure(bid, 'anEarlierError'))
    })
    fireEvent.click(await screen.findByRole('button', { name: t('offers_table.accept') }))
    await screen.findByText(t('bid_page.confirm.title'))
  })

  it('should not show an error left by an earlier action', () => {
    expect(screen.queryByText('anEarlierError')).not.toBeInTheDocument()
  })

  describe('and the bid is refused because its trade is not the one behind it', () => {
    beforeEach(() => {
      act(() => {
        store.dispatch(acceptBidFailure(bid, BID_CHANGED_ERROR))
      })
    })

    it('should explain in the confirmation why the bid could not be accepted', () => {
      expect(screen.getByText(t('bid.changed_since_reviewed'))).toBeInTheDocument()
    })
  })
})

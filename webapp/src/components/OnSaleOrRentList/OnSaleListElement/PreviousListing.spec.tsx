import { MemoryRouter } from 'react-router-dom'
import { fireEvent, render, screen, within } from '@testing-library/react'
import { ChainId, Network, NFTCategory, Order } from '@dcl/schemas'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Wallet } from 'decentraland-dapps/dist/modules/wallet/types'
import { ContractName, getContract } from 'decentraland-transactions'
import { NFT } from '../../../modules/nft/types'
import { cancelOnChainListing, readOnChainListing } from '../../../modules/order/onChainListing'
import OnSaleListElement from './OnSaleListElement'
import { PreviousListing } from './PreviousListing'

jest.mock('decentraland-ui', () => ({
  ...jest.requireActual<typeof import('decentraland-ui')>('decentraland-ui'),
  Mobile: () => null,
  NotMobile: ({ children }: { children: React.ReactNode }) => <>{children}</>
}))
jest.mock('../AssetCell', () => () => null)
jest.mock('../../EstateUpgradeWarning', () => () => null)
jest.mock('../../../modules/order/onChainListing', () => ({
  ...jest.requireActual<typeof import('../../../modules/order/onChainListing')>('../../../modules/order/onChainListing'),
  readOnChainListing: jest.fn(),
  cancelOnChainListing: jest.fn()
}))
jest.mock('decentraland-dapps/dist/containers', () => ({
  ChainButton: 'button'
}))
jest.mock('../../ListingPrice', () => ({
  ListingPrice: ({ price }: { price: string }) => <span>{price}</span>
}))

const nft = { chainId: ChainId.MATIC_MAINNET, network: Network.MATIC as const, contractAddress: 'asset', tokenId: '123' }
const owner = 'seller'
const previous = { market: 'Polygon V2' as const, id: 'old', price: '5000000000000000000' }

const asset = { ...nft, owner, category: NFTCategory.WEARABLE } as NFT
const current = { ...nft, owner, tradeId: 'current', price: '4000000000000000000', expiresAt: 2000000000 } as Order
function renderListing(showPreviousListing = true, address = owner, order = current) {
  render(
    <MemoryRouter>
      <table>
        <tbody>
          <OnSaleListElement nft={asset} order={order} wallet={{ address } as Wallet} showPreviousListing={showPreviousListing} />
        </tbody>
      </table>
    </MemoryRouter>
  )
}

beforeEach(() => {
  jest.clearAllMocks()
  jest
    .mocked(readOnChainListing)
    .mockImplementation((_asset, _owner, market) => Promise.resolve(market === previous.market ? previous : null))
})

describe('when managing a previous listing', () => {
  it('should skip lookups for other accounts or unrelated orders', () => {
    renderListing(false)
    renderListing(true, 'another')
    renderListing(true, owner, { ...current, tokenId: 'other' })
    renderListing(true, owner, { ...current, owner: 'another' })
    renderListing(true, owner, { ...current, tradeId: undefined })
    expect(readOnChainListing).not.toHaveBeenCalled()
  })

  it('should offer V1 cancellation while keeping the indexed Polygon V2 order visible', async () => {
    const v1 = { ...previous, market: 'Polygon V1' as const }
    const v2 = {
      ...current,
      tradeId: undefined,
      marketplaceAddress: getContract(ContractName.MarketplaceV2, nft.chainId).address.toLowerCase()
    }
    jest.mocked(readOnChainListing).mockResolvedValueOnce(v1)
    jest.mocked(cancelOnChainListing).mockResolvedValueOnce(true)
    renderListing(true, owner, v2)
    fireEvent.click(await screen.findByText(t('previous_listing.remove')))
    fireEvent.click(screen.getByText(t('previous_listing.remove')))
    expect(await screen.findByText(t('previous_listing.cancelled'))).toBeInTheDocument()
    expect(readOnChainListing).toHaveBeenCalledTimes(1)
    expect(readOnChainListing).toHaveBeenCalledWith(nft, owner, 'Polygon V1')
    expect(cancelOnChainListing).toHaveBeenCalledWith(asset, owner, v1)
    expect(screen.getByText(current.price)).toBeInTheDocument()
  })

  it('should let the seller remove an unindexed order in the sell dialog without a table', async () => {
    render(<PreviousListing inline nft={asset} owner={owner} current={null} />)
    fireEvent.click(await screen.findByText(t('previous_listing.remove')))
    expect(screen.getByText(t('previous_listing.confirm_inline'))).toBeInTheDocument()
    expect(screen.queryByRole('row')).toBeNull()
    jest.mocked(cancelOnChainListing).mockResolvedValueOnce(true)
    fireEvent.click(screen.getByText(t('previous_listing.remove')))
    expect(await screen.findByText(t('previous_listing.cancelled'))).toBeInTheDocument()
    expect(cancelOnChainListing).toHaveBeenCalledWith(asset, owner, previous)
  })

  it.each([4001, 'ACTION_REJECTED'])('should return to ready after rejecting a wallet request with code %s', async code => {
    jest.mocked(cancelOnChainListing).mockRejectedValueOnce({ code })
    renderListing()
    fireEvent.click(await screen.findByText(t('previous_listing.remove')))
    fireEvent.click(screen.getByText(t('previous_listing.remove')))
    expect(await screen.findByText(t('previous_listing.ready'))).toBeInTheDocument()
    expect(screen.queryByText(t('previous_listing.failed'))).toBeNull()
  })

  it('should ask the seller to recheck a delayed receipt instead of reporting failure', async () => {
    jest.mocked(cancelOnChainListing).mockRejectedValueOnce({ code: 'TIMEOUT' })
    renderListing()
    fireEvent.click(await screen.findByText(t('previous_listing.remove')))
    fireEvent.click(screen.getByText(t('previous_listing.remove')))
    expect(await screen.findByText(t('previous_listing.delayed'))).toBeInTheDocument()
    expect(screen.getByText(t('previous_listing.check'))).toBeInTheDocument()
  })

  it('should allow cancelling the previous listing even when both prices are equal', async () => {
    renderListing(true, owner, { ...current, price: previous.price })
    expect(await screen.findByText(t('previous_listing.remove'))).toBeInTheDocument()
  })

  it('should show its price and require explicit confirmation before cancelling it', async () => {
    renderListing()
    expect(await screen.findByText(previous.price)).toBeInTheDocument()
    fireEvent.click(screen.getByText(t('previous_listing.remove')))
    expect(screen.getByText(t('previous_listing.confirm'))).toBeInTheDocument()
    fireEvent.click(screen.getByText(t('previous_listing.keep')))
    expect(cancelOnChainListing).not.toHaveBeenCalled()
    jest.mocked(cancelOnChainListing).mockResolvedValueOnce(true)
    fireEvent.click(screen.getByText(t('previous_listing.remove')))
    fireEvent.click(screen.getByText(t('previous_listing.remove')))
    expect(screen.getByText(t('previous_listing.pending'))).toBeInTheDocument()
    expect(await screen.findByText(t('previous_listing.cancelled'))).toBeInTheDocument()
    expect(cancelOnChainListing).toHaveBeenCalledWith(asset, owner, previous)
    expect(screen.getByText(current.price)).toBeInTheDocument()
    expect(screen.queryByText(previous.price)).toBeNull()
    expect(screen.queryByText(t('previous_listing.remove'))).toBeNull()
  })

  it('should cancel only V1 when a Polygon NFT also has V2 and signed listings', async () => {
    const first = { ...previous, market: 'Polygon V1' as const }
    jest
      .mocked(readOnChainListing)
      .mockImplementation((_asset, _owner, market) => Promise.resolve(market === first.market ? first : previous))
    jest.mocked(cancelOnChainListing).mockResolvedValueOnce(true)
    renderListing()
    const v1 = within((await screen.findByText(/Polygon V1/)).closest('tr')!)
    fireEvent.click(v1.getByText(t('previous_listing.remove')))
    fireEvent.click(v1.getByText(t('previous_listing.remove')))
    expect(await v1.findByText(t('previous_listing.cancelled'))).toBeInTheDocument()
    expect(cancelOnChainListing).toHaveBeenCalledTimes(1)
    expect(cancelOnChainListing).toHaveBeenCalledWith(asset, owner, first)
    expect(screen.getByText(current.price)).toBeInTheDocument()
    expect(within(screen.getByText(/Polygon V2/).closest('tr')!).getByText(t('previous_listing.remove'))).toBeInTheDocument()
  })

  it('should let the owner retry a failed lookup and recheck a changed listing', async () => {
    jest.mocked(readOnChainListing).mockRejectedValueOnce(new Error('offline'))
    jest.mocked(cancelOnChainListing).mockResolvedValueOnce(false)
    renderListing()
    fireEvent.click(await screen.findByText(t('previous_listing.check')))
    fireEvent.click(await screen.findByText(t('previous_listing.remove')))
    fireEvent.click(screen.getByText(t('previous_listing.remove')))
    expect(await screen.findByText(t('previous_listing.changed'))).toBeInTheDocument()
    expect(screen.queryByText(t('previous_listing.remove'))).toBeNull()
  })
})

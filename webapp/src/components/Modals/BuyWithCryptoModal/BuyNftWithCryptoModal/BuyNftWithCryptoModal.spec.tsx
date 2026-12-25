import React from 'react'
import { MemoryRouter } from 'react-router-dom'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ChainId, NFTCategory, Network, Order } from '@dcl/schemas'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { STOLEN_NFT_KEYS } from '../../../../lib/stolenNfts'
import { EstateSnapshotState, EstateSnapshotStatus, useEstateSnapshot } from '../../../../modules/nft/hooks'
import { ListingAuthorizationStatus } from '../../../../modules/order/authorization'
import { useListingAuthorization } from '../../../../modules/order/hooks'
import { CheckoutPrice, useCheckoutPriceInMana } from '../../../../modules/trade/hooks'
import { BuyNftWithCryptoModal } from './BuyNftWithCryptoModal'
import { Props } from './BuyNftWithCryptoModal.types'

jest.mock('../../../../modules/trade/hooks')
jest.mock('../../../../modules/order/hooks')

// The estate snapshot is the thing under test; keep the rest of the module real so the
// component's own gating (`isEstateSnapshotBlocking`) runs.
jest.mock('../../../../modules/nft/hooks', () => ({
  ...jest.requireActual<typeof import('../../../../modules/nft/hooks')>('../../../../modules/nft/hooks'),
  useEstateSnapshot: jest.fn()
}))

// The HOC only supplies `onAuthorizedAction`, which the spec passes itself to drive the authorized
// callback. Identity keeps the component under test unwrapped.
jest.mock('decentraland-dapps/dist/containers/withAuthorizedAction', () => ({
  __esModule: true,
  default: (Component: React.ComponentType) => Component,
  AuthorizedAction: { BUY: 'BUY' }
}))

jest.mock('decentraland-transactions', () => ({
  ...jest.requireActual<typeof import('decentraland-transactions')>('decentraland-transactions'),
  getContract: () => ({ address: '0xmarketplace', name: 'OffChainMarketplaceV2' }),
  getContractName: () => 'OffChainMarketplaceV2'
}))

// The shared confirmation modal is replaced by a probe that exposes the buy action.
jest.mock('../BuyWithCryptoModal.container', () => ({
  __esModule: true,
  default: (props: { onBuyNatively: () => void; strictEstateSelection?: boolean }) => (
    <div data-testid="confirmation" data-strict={String(!!props.strictEstateSelection)}>
      <button onClick={props.onBuyNatively}>buy</button>
    </div>
  )
}))

const mockedUseCheckoutPriceInMana = useCheckoutPriceInMana as jest.MockedFunction<typeof useCheckoutPriceInMana>
const mockedUseEstateSnapshot = useEstateSnapshot as jest.MockedFunction<typeof useEstateSnapshot>
const mockedUseListingAuthorization = useListingAuthorization as jest.MockedFunction<typeof useListingAuthorization>

const FROZEN_FINGERPRINT = '0xa7fe55af6f4ca09a346312be9b76dba38436d52611e279e09440d564a457115e'

function renderModal(
  estate: Partial<EstateSnapshotState>,
  overrides: Partial<Props> = {},
  listingAuthorization = ListingAuthorizationStatus.AUTHORIZED
) {
  mockedUseListingAuthorization.mockReturnValue(listingAuthorization)
  mockedUseCheckoutPriceInMana.mockReturnValue({
    status: 'ready',
    manaWei: '1000000000000000000000',
    isUSDPegged: false
  } as CheckoutPrice)

  const confirm = jest.fn().mockResolvedValue(true)
  const retry = jest.fn()
  mockedUseEstateSnapshot.mockReturnValue({ status: EstateSnapshotStatus.READY, confirm, retry, ...estate } as EstateSnapshotState)

  const nft = {
    id: 'an-estate',
    tokenId: '6503',
    contractAddress: '0xestate',
    category: NFTCategory.ESTATE,
    network: Network.ETHEREUM,
    chainId: ChainId.ETHEREUM_MAINNET,
    data: { estate: { size: 2, parcels: [], description: null } }
  }
  const order = {
    price: '1000000000000000000000',
    chainId: ChainId.ETHEREUM_MAINNET,
    marketplaceAddress: '0xmarketplace',
    tradeId: 'a-trade'
  } as unknown as Order

  const onExecuteOrder = jest.fn()
  const onAuthorizedAction = jest.fn()

  const props = {
    name: 'BuyNftWithCryptoModal',
    metadata: { nft, order, useCredits: false },
    credits: null,
    connectedChainId: ChainId.ETHEREUM_MAINNET,
    isExecutingOrder: false,
    isExecutingOrderCrossChain: false,
    getContract: () => ({ address: '0xmana', name: 'MANAToken' }) as never,
    onExecuteOrder,
    onExecuteOrderCrossChain: jest.fn(),
    onExecuteOrderWithCard: jest.fn(),
    onAuthorizedAction,
    onClose: jest.fn(),
    ...overrides
  } as unknown as Props

  render(
    <MemoryRouter>
      <BuyNftWithCryptoModal {...props} />
    </MemoryRouter>
  )
  return { confirm, onExecuteOrder, onAuthorizedAction }
}

/** Presses buy and walks through the authorization callback the modal registers. */
async function buy(onAuthorizedAction: jest.Mock) {
  await userEvent.click(screen.getByRole('button', { name: 'buy' }))
  await waitFor(() => expect(onAuthorizedAction).toHaveBeenCalled())
  const { onAuthorized } = onAuthorizedAction.mock.calls[0][0] as { onAuthorized: (alreadyAuthorized: boolean) => void }
  onAuthorized(true)
}

describe('when the estate composition on screen is the one the registry holds', () => {
  // The checkout map must draw the frozen composition strictly, not expand it from a stale tile layer.
  it('should tell the confirmation to draw the estate strictly', () => {
    renderModal({
      status: EstateSnapshotStatus.READY,
      fingerprint: FROZEN_FINGERPRINT,
      snapshot: { blockNumber: 1, landIds: [], parcels: [], fingerprint: FROZEN_FINGERPRINT }
    })

    expect(screen.getByTestId('confirmation')).toHaveAttribute('data-strict', 'true')
  })

  it('should show the confirmation and execute against the frozen fingerprint', async () => {
    const { confirm, onExecuteOrder, onAuthorizedAction } = renderModal({
      status: EstateSnapshotStatus.READY,
      fingerprint: FROZEN_FINGERPRINT
    })

    expect(screen.getByTestId('confirmation')).toBeInTheDocument()
    await buy(onAuthorizedAction)

    await waitFor(() => expect(onExecuteOrder).toHaveBeenCalled())
    expect(confirm).toHaveBeenCalled()
    expect(onExecuteOrder.mock.calls[0][2]).toBe(FROZEN_FINGERPRINT)
  })

  it('should execute the order saying which unit its price was shown in', async () => {
    const { onExecuteOrder, onAuthorizedAction } = renderModal({
      status: EstateSnapshotStatus.READY,
      fingerprint: FROZEN_FINGERPRINT
    })

    await buy(onAuthorizedAction)

    await waitFor(() => expect(onExecuteOrder).toHaveBeenCalled())
    expect(onExecuteOrder.mock.calls[0][5]).toBe(false)
  })
})

describe('when the composition moved between opening the checkout and signing', () => {
  it('should not execute the order, and should show why', async () => {
    const confirm = jest.fn().mockResolvedValue(false)
    const { onExecuteOrder, onAuthorizedAction } = renderModal({
      status: EstateSnapshotStatus.READY,
      fingerprint: FROZEN_FINGERPRINT,
      confirm
    })

    await buy(onAuthorizedAction)

    await waitFor(() => expect(screen.getByText(t('estate_composition.changed'))).toBeInTheDocument())
    expect(onExecuteOrder).not.toHaveBeenCalled()
  })
})

describe.each([
  [EstateSnapshotStatus.LOADING, undefined],
  [EstateSnapshotStatus.UNAVAILABLE, undefined],
  [EstateSnapshotStatus.OUT_OF_SYNC, { blockNumber: 1, landIds: [], parcels: [{ x: 0, y: 0 }], fingerprint: '0x0' }]
])('when the estate composition is %s', (status, snapshot) => {
  it('should block the checkout instead of showing the confirmation', () => {
    renderModal({ status, snapshot } as Partial<EstateSnapshotState>)

    expect(screen.queryByTestId('confirmation')).not.toBeInTheDocument()
    expect(screen.getByText(t('estate_composition.modal_title'))).toBeInTheDocument()
  })
})

describe('when the registry could not be read', () => {
  it('should offer a retry', () => {
    const retry = jest.fn()
    renderModal({ status: EstateSnapshotStatus.UNAVAILABLE, retry })

    expect(screen.getByRole('button', { name: t('estate_composition.retry') })).toBeInTheDocument()
  })
})

describe('when the NFT was reported as stolen', () => {
  it('should block the checkout instead of showing the confirmation', () => {
    const [, contractAddress, tokenId] = STOLEN_NFT_KEYS.find(key => key.startsWith('1:'))!.split(':')
    const order = { price: '1', chainId: ChainId.ETHEREUM_MAINNET, marketplaceAddress: '0xmarketplace' } as unknown as Order
    const nft = {
      id: 'a-name',
      tokenId,
      contractAddress,
      category: NFTCategory.ENS,
      network: Network.ETHEREUM,
      chainId: ChainId.ETHEREUM_MAINNET,
      data: {}
    }
    const { onAuthorizedAction } = renderModal({ status: EstateSnapshotStatus.READY }, {
      metadata: { nft, order, useCredits: false }
    } as Partial<Props>)

    expect(screen.queryByTestId('confirmation')).not.toBeInTheDocument()
    expect(screen.getByText(t('stolen_nft_warning.label'))).toBeInTheDocument()
    expect(onAuthorizedAction).not.toHaveBeenCalled()
  })
})

describe('when the seller removed the marketplace permission to transfer the asset', () => {
  let onAuthorizedAction: jest.Mock

  beforeEach(() => {
    ;({ onAuthorizedAction } = renderModal({ status: EstateSnapshotStatus.READY }, {}, ListingAuthorizationStatus.REVOKED))
  })

  it('should block the checkout instead of showing the confirmation', () => {
    expect(screen.queryByTestId('confirmation')).not.toBeInTheDocument()
  })

  it('should tell the buyer why the listing cannot be bought', () => {
    expect(screen.getByText(t('listing_authorization.visitor'))).toBeInTheDocument()
  })

  it('should not put anything up for approval', () => {
    expect(onAuthorizedAction).not.toHaveBeenCalled()
  })
})

describe('when the seller permission is still being read', () => {
  beforeEach(() => {
    renderModal({ status: EstateSnapshotStatus.READY }, {}, ListingAuthorizationStatus.CHECKING)
  })

  it('should hold the checkout behind a loader', () => {
    expect(screen.getByTestId('checkout-price-loader')).toBeInTheDocument()
  })

  it('should not show the confirmation yet', () => {
    expect(screen.queryByTestId('confirmation')).not.toBeInTheDocument()
  })
})

describe('when the seller permission could not be read', () => {
  beforeEach(() => {
    renderModal({ status: EstateSnapshotStatus.READY }, {}, ListingAuthorizationStatus.UNKNOWN)
  })

  it('should let the buyer continue to the confirmation', () => {
    expect(screen.getByTestId('confirmation')).toBeInTheDocument()
  })
})

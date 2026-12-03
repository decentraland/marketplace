import { act, renderHook, waitFor } from '@testing-library/react'
import { ChainId, Order } from '@dcl/schemas'
import {
  ListingAuthorizationStatus,
  fetchListingAuthorization,
  peekListingAuthorization,
  subscribeToListingAuthorization
} from './authorization'
import { useListingAuthorization } from './hooks'

jest.mock('./authorization', () => ({
  ...jest.requireActual<typeof import('./authorization')>('./authorization'),
  fetchListingAuthorization: jest.fn(),
  peekListingAuthorization: jest.fn(),
  subscribeToListingAuthorization: jest.fn()
}))

const mockedFetch = fetchListingAuthorization as jest.MockedFunction<typeof fetchListingAuthorization>
const mockedPeek = peekListingAuthorization as jest.MockedFunction<typeof peekListingAuthorization>
const mockedSubscribe = subscribeToListingAuthorization as jest.MockedFunction<typeof subscribeToListingAuthorization>

const anOrder = (tokenId: string): Order =>
  ({
    id: `order-${tokenId}`,
    chainId: ChainId.MATIC_MAINNET,
    marketplaceAddress: '0xmarketplace',
    owner: '0xseller',
    contractAddress: '0xcollection',
    tokenId
  }) as Order

describe('when reading the seller permission for a listing', () => {
  let order: Order

  beforeEach(() => {
    order = anOrder('25')
    mockedPeek.mockReturnValue(undefined)
    mockedSubscribe.mockReturnValue(() => undefined)
  })

  afterEach(() => {
    jest.resetAllMocks()
  })

  describe('and there is no order', () => {
    let status: ListingAuthorizationStatus

    beforeEach(() => {
      status = renderHook(() => useListingAuthorization(null)).result.current
    })

    it('should report unknown', () => {
      expect(status).toBe(ListingAuthorizationStatus.UNKNOWN)
    })

    it('should not read the chain', () => {
      expect(mockedFetch).not.toHaveBeenCalled()
    })
  })

  describe('and a previous read already settled the answer', () => {
    let status: ListingAuthorizationStatus

    beforeEach(() => {
      mockedPeek.mockReturnValue(ListingAuthorizationStatus.REVOKED)
      status = renderHook(() => useListingAuthorization(order)).result.current
    })

    it('should answer on the first render without a loading state', () => {
      expect(status).toBe(ListingAuthorizationStatus.REVOKED)
    })
  })

  describe('and the read is in flight', () => {
    let result: { current: ListingAuthorizationStatus }

    beforeEach(() => {
      mockedFetch.mockResolvedValueOnce(ListingAuthorizationStatus.REVOKED)
      ;({ result } = renderHook(() => useListingAuthorization(order)))
    })

    it('should start as checking and settle on the answer', async () => {
      expect(result.current).toBe(ListingAuthorizationStatus.CHECKING)
      await waitFor(() => expect(result.current).toBe(ListingAuthorizationStatus.REVOKED))
    })
  })

  describe('and the order changes to another listing', () => {
    let result: { current: ListingAuthorizationStatus }
    let rerender: (props: { order: Order }) => void

    beforeEach(async () => {
      mockedFetch.mockResolvedValueOnce(ListingAuthorizationStatus.REVOKED).mockReturnValueOnce(new Promise(() => undefined))
      ;({ result, rerender } = renderHook(({ order }: { order: Order }) => useListingAuthorization(order), {
        initialProps: { order }
      }))
      await waitFor(() => expect(result.current).toBe(ListingAuthorizationStatus.REVOKED))
      rerender({ order: anOrder('26') })
    })

    it('should not carry the previous listing answer over to the new one', () => {
      expect(result.current).toBe(ListingAuthorizationStatus.CHECKING)
    })
  })

  describe('and the window regains focus after the seller restored the permission', () => {
    let result: { current: ListingAuthorizationStatus }

    beforeEach(async () => {
      mockedFetch.mockResolvedValueOnce(ListingAuthorizationStatus.REVOKED).mockResolvedValueOnce(ListingAuthorizationStatus.AUTHORIZED)
      ;({ result } = renderHook(() => useListingAuthorization(order)))
      await waitFor(() => expect(result.current).toBe(ListingAuthorizationStatus.REVOKED))
      act(() => {
        window.dispatchEvent(new Event('focus'))
      })
    })

    it('should read again and show the listing as buyable', async () => {
      await waitFor(() => expect(result.current).toBe(ListingAuthorizationStatus.AUTHORIZED))
    })

    it('should bypass the cached answer when reading again', () => {
      expect(mockedFetch).toHaveBeenLastCalledWith(order, { force: true })
    })
  })

  describe('and the window regains focus after a read that failed', () => {
    let result: { current: ListingAuthorizationStatus }
    let seen: ListingAuthorizationStatus[]

    beforeEach(async () => {
      seen = []
      mockedFetch.mockResolvedValueOnce(ListingAuthorizationStatus.UNKNOWN).mockReturnValueOnce(new Promise(() => undefined))
      ;({ result } = renderHook(() => {
        const status = useListingAuthorization(order)
        seen.push(status)
        return status
      }))
      await waitFor(() => expect(result.current).toBe(ListingAuthorizationStatus.UNKNOWN))
      seen = []
      act(() => {
        window.dispatchEvent(new Event('focus'))
      })
      await waitFor(() => expect(mockedFetch).toHaveBeenCalledTimes(2))
    })

    it('should keep letting the purchase through while it reads again, instead of going back to checking', () => {
      expect(seen).not.toContain(ListingAuthorizationStatus.CHECKING)
    })
  })

  describe('and the window regains focus but the re-read fails', () => {
    let result: { current: ListingAuthorizationStatus }

    beforeEach(async () => {
      mockedFetch.mockResolvedValueOnce(ListingAuthorizationStatus.REVOKED).mockResolvedValueOnce(ListingAuthorizationStatus.UNKNOWN)
      ;({ result } = renderHook(() => useListingAuthorization(order)))
      await waitFor(() => expect(result.current).toBe(ListingAuthorizationStatus.REVOKED))
      act(() => {
        window.dispatchEvent(new Event('focus'))
      })
      await waitFor(() => expect(mockedFetch).toHaveBeenCalledTimes(2))
      await act(async () => {
        await mockedFetch.mock.results[1].value
      })
    })

    it('should keep the answer it already had', () => {
      expect(result.current).toBe(ListingAuthorizationStatus.REVOKED)
    })
  })

  describe('and a read started elsewhere settles a new answer', () => {
    let result: { current: ListingAuthorizationStatus }

    beforeEach(async () => {
      mockedFetch.mockResolvedValueOnce(ListingAuthorizationStatus.UNKNOWN)
      ;({ result } = renderHook(() => useListingAuthorization(order)))
      await waitFor(() => expect(result.current).toBe(ListingAuthorizationStatus.UNKNOWN))
      const [, listener] = mockedSubscribe.mock.calls[0]
      act(() => {
        listener(ListingAuthorizationStatus.REVOKED)
      })
    })

    it('should take that answer', () => {
      expect(result.current).toBe(ListingAuthorizationStatus.REVOKED)
    })
  })
})

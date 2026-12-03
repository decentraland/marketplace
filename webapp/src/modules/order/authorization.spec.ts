import { ChainId, Order } from '@dcl/schemas'
import { getNetworkProvider } from 'decentraland-dapps/dist/lib/eth'
import {
  ListingAuthorizationStatus,
  clearListingAuthorizationCache,
  fetchListingAuthorization,
  subscribeToListingAuthorization
} from './authorization'

const isApprovedForAll = jest.fn()
const getApproved = jest.fn()

jest.mock('decentraland-dapps/dist/lib/eth', () => ({
  getNetworkProvider: jest.fn()
}))

jest.mock('ethers', () => {
  const actual: typeof import('ethers') = jest.requireActual('ethers')
  return {
    ethers: {
      ...actual.ethers,
      providers: { ...actual.ethers.providers, Web3Provider: class {} },
      Contract: class {
        constructor(public address: string) {}
        isApprovedForAll = (owner: string, operator: string): Promise<boolean> =>
          isApprovedForAll(this.address, owner, operator) as Promise<boolean>
        getApproved = (tokenId: string): Promise<string> => getApproved(this.address, tokenId) as Promise<string>
      }
    }
  }
})

const MARKETPLACE = '0x480a0f4e360e8964e68858dd231c2922f1df45ef'
const SELLER = '0x5e1ec9bdbf175206b4ea74efcd5d0ef8b28e5349'
const COLLECTION = '0x2d2004f2edff17688d12373db7649742060d7644'
const NO_ADDRESS = '0x0000000000000000000000000000000000000000'

describe('when reading whether a listing can still be bought', () => {
  let order: Order
  let status: ListingAuthorizationStatus

  beforeEach(() => {
    order = {
      id: 'an-order',
      chainId: ChainId.MATIC_MAINNET,
      marketplaceAddress: MARKETPLACE,
      owner: SELLER,
      contractAddress: COLLECTION,
      tokenId: '25'
    } as Order
    ;(getNetworkProvider as jest.Mock).mockResolvedValue({ request: jest.fn() })
  })

  afterEach(() => {
    jest.resetAllMocks()
    clearListingAuthorizationCache()
  })

  describe('and the seller approved the marketplace for the whole collection', () => {
    beforeEach(async () => {
      isApprovedForAll.mockResolvedValueOnce(true)
      status = await fetchListingAuthorization(order)
    })

    it('should report the listing as authorized', () => {
      expect(status).toBe(ListingAuthorizationStatus.AUTHORIZED)
    })

    it('should ask the collection about the seller and the marketplace the order was signed against', () => {
      expect(isApprovedForAll).toHaveBeenCalledWith(COLLECTION, SELLER, MARKETPLACE)
    })
  })

  describe('and the seller approved the marketplace for this token only', () => {
    beforeEach(async () => {
      isApprovedForAll.mockResolvedValueOnce(false)
      getApproved.mockResolvedValueOnce(MARKETPLACE.toUpperCase().replace('0X', '0x'))
      status = await fetchListingAuthorization(order)
    })

    it('should report the listing as authorized', () => {
      expect(status).toBe(ListingAuthorizationStatus.AUTHORIZED)
    })
  })

  describe('and the seller removed every permission the marketplace had', () => {
    beforeEach(async () => {
      isApprovedForAll.mockResolvedValueOnce(false)
      getApproved.mockResolvedValueOnce(NO_ADDRESS)
      status = await fetchListingAuthorization(order)
    })

    it('should report the listing as revoked', () => {
      expect(status).toBe(ListingAuthorizationStatus.REVOKED)
    })
  })

  describe('and the read fails', () => {
    beforeEach(async () => {
      isApprovedForAll.mockRejectedValueOnce(new Error('execution reverted'))
      status = await fetchListingAuthorization(order)
    })

    it('should report the listing as unknown so the purchase is not blocked', () => {
      expect(status).toBe(ListingAuthorizationStatus.UNKNOWN)
    })
  })

  describe('and the read never answers', () => {
    beforeEach(async () => {
      jest.useFakeTimers()
      isApprovedForAll.mockReturnValueOnce(new Promise(() => undefined))
      const pending = fetchListingAuthorization(order)
      await jest.advanceTimersByTimeAsync(5_000)
      status = await pending
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it('should give up and report the listing as unknown', () => {
      expect(status).toBe(ListingAuthorizationStatus.UNKNOWN)
    })
  })

  describe('and the order carries no marketplace address', () => {
    beforeEach(async () => {
      order = { ...order, marketplaceAddress: '' }
      status = await fetchListingAuthorization(order)
    })

    it('should report the listing as unknown', () => {
      expect(status).toBe(ListingAuthorizationStatus.UNKNOWN)
    })

    it('should not read the chain', () => {
      expect(getNetworkProvider).not.toHaveBeenCalled()
    })
  })

  describe('and the same listing is read twice', () => {
    beforeEach(async () => {
      isApprovedForAll.mockResolvedValueOnce(false)
      getApproved.mockResolvedValueOnce(NO_ADDRESS)
      await fetchListingAuthorization(order)
      status = await fetchListingAuthorization(order)
    })

    it('should answer the second read from the first one', () => {
      expect(isApprovedForAll).toHaveBeenCalledTimes(1)
    })

    it('should keep the first answer', () => {
      expect(status).toBe(ListingAuthorizationStatus.REVOKED)
    })
  })

  describe('and a failed read is followed by another one', () => {
    beforeEach(async () => {
      isApprovedForAll.mockRejectedValueOnce(new Error('network error')).mockResolvedValueOnce(true)
      await fetchListingAuthorization(order)
      status = await fetchListingAuthorization(order)
    })

    it('should read the chain again instead of remembering the failure', () => {
      expect(status).toBe(ListingAuthorizationStatus.AUTHORIZED)
    })
  })

  describe('and the token approval cannot be read', () => {
    beforeEach(async () => {
      isApprovedForAll.mockResolvedValueOnce(false)
      getApproved.mockRejectedValueOnce(new Error('execution reverted'))
      status = await fetchListingAuthorization(order)
    })

    it('should report the listing as unknown so the purchase is not blocked', () => {
      expect(status).toBe(ListingAuthorizationStatus.UNKNOWN)
    })
  })

  describe('and two callers ask at the same time', () => {
    let statuses: ListingAuthorizationStatus[]

    beforeEach(async () => {
      isApprovedForAll.mockResolvedValueOnce(true)
      statuses = await Promise.all([fetchListingAuthorization(order), fetchListingAuthorization(order)])
    })

    it('should read the chain once', () => {
      expect(isApprovedForAll).toHaveBeenCalledTimes(1)
    })

    it('should give both the same answer', () => {
      expect(statuses).toEqual([ListingAuthorizationStatus.AUTHORIZED, ListingAuthorizationStatus.AUTHORIZED])
    })
  })

  describe('and a revoked listing is read again after a few seconds', () => {
    beforeEach(async () => {
      jest.useFakeTimers()
      isApprovedForAll.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
      getApproved.mockResolvedValueOnce(NO_ADDRESS)
      await fetchListingAuthorization(order)
      jest.advanceTimersByTime(11_000)
      status = await fetchListingAuthorization(order)
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it('should read the chain again, so a seller who restored the permission is not kept blocked', () => {
      expect(status).toBe(ListingAuthorizationStatus.AUTHORIZED)
    })
  })

  describe('and an authorized listing is read again after a few seconds', () => {
    beforeEach(async () => {
      jest.useFakeTimers()
      isApprovedForAll.mockResolvedValueOnce(true)
      await fetchListingAuthorization(order)
      jest.advanceTimersByTime(11_000)
      status = await fetchListingAuthorization(order)
    })

    afterEach(() => {
      jest.useRealTimers()
    })

    it('should keep answering from the first read', () => {
      expect(isApprovedForAll).toHaveBeenCalledTimes(1)
    })
  })

  describe('and a settled answer is read again with force', () => {
    beforeEach(async () => {
      isApprovedForAll.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
      getApproved.mockResolvedValueOnce(NO_ADDRESS)
      await fetchListingAuthorization(order)
      status = await fetchListingAuthorization(order, { force: true })
    })

    it('should read the chain again instead of answering from the cache', () => {
      expect(status).toBe(ListingAuthorizationStatus.AUTHORIZED)
    })
  })

  describe('and a forced read arrives while another read is in flight', () => {
    let statuses: ListingAuthorizationStatus[]

    beforeEach(async () => {
      isApprovedForAll.mockResolvedValueOnce(true)
      statuses = await Promise.all([fetchListingAuthorization(order), fetchListingAuthorization(order, { force: true })])
    })

    it('should join the read in flight', () => {
      expect(isApprovedForAll).toHaveBeenCalledTimes(1)
    })

    it('should give both callers its answer', () => {
      expect(statuses).toEqual([ListingAuthorizationStatus.AUTHORIZED, ListingAuthorizationStatus.AUTHORIZED])
    })
  })

  describe('and someone is listening to the listing', () => {
    let listener: jest.Mock

    beforeEach(() => {
      listener = jest.fn()
      subscribeToListingAuthorization(order, listener)
    })

    describe('and a read settles an answer', () => {
      beforeEach(async () => {
        isApprovedForAll.mockResolvedValueOnce(false)
        getApproved.mockResolvedValueOnce(NO_ADDRESS)
        await fetchListingAuthorization(order)
      })

      it('should hand the listener that answer', () => {
        expect(listener).toHaveBeenCalledWith(ListingAuthorizationStatus.REVOKED)
      })
    })

    describe('and a read fails', () => {
      beforeEach(async () => {
        isApprovedForAll.mockRejectedValueOnce(new Error('network error'))
        await fetchListingAuthorization(order)
      })

      it('should not bother the listener', () => {
        expect(listener).not.toHaveBeenCalled()
      })
    })
  })

  describe('and a listener stopped listening', () => {
    let listener: jest.Mock

    beforeEach(async () => {
      listener = jest.fn()
      subscribeToListingAuthorization(order, listener)()
      isApprovedForAll.mockResolvedValueOnce(true)
      await fetchListingAuthorization(order)
    })

    it('should not call it', () => {
      expect(listener).not.toHaveBeenCalled()
    })
  })
})

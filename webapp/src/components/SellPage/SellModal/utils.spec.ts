import { ChainId, NFTCategory } from '@dcl/schemas'
import { ContractName, getContract } from 'decentraland-transactions'
import { NFT } from '../../../modules/nft/types'
import { mustCancelBeforeListing, showPriceBelowMarketValueWarning } from './utils'

describe('when showing a price confirmation modal', () => {
  let nft: NFT
  describe('and the NFT is not a land', () => {
    beforeAll(() => {
      nft = { category: NFTCategory.WEARABLE } as NFT
    })
    it('should NOT show a warning if the price is below threshold', () => {
      expect(showPriceBelowMarketValueWarning(nft, 1)).toBe(false)
    })
    it('should NOT show a warning if the price is above threshold', () => {
      expect(showPriceBelowMarketValueWarning(nft, 1000)).toBe(false)
    })
  })
  describe('and the NFT is a parcel', () => {
    beforeAll(() => {
      nft = { category: NFTCategory.PARCEL } as NFT
    })
    it('should show a warning if the price is below threshold', () => {
      expect(showPriceBelowMarketValueWarning(nft, 1)).toBe(true)
    })
    it('should NOT show a warning if the price is above threshold', () => {
      expect(showPriceBelowMarketValueWarning(nft, 1000)).toBe(false)
    })
  })
  describe('and the NFT is an estate', () => {
    beforeAll(() => {
      nft = { category: NFTCategory.ESTATE } as NFT
    })
    it('should show a warning if the price is below threshold', () => {
      expect(showPriceBelowMarketValueWarning(nft, 1)).toBe(true)
    })
    it('should NOT show a warning if the price is above threshold', () => {
      expect(showPriceBelowMarketValueWarning(nft, 1000)).toBe(false)
    })
  })
})

describe('when editing a listing', () => {
  const chainId = ChainId.MATIC_MAINNET
  const v2 = { chainId, marketplaceAddress: getContract(ContractName.MarketplaceV2, chainId).address.toLowerCase() }
  it.each([
    [ChainId.ETHEREUM_MAINNET, ContractName.Marketplace],
    [ChainId.MATIC_AMOY, ContractName.MarketplaceV2]
  ] as const)('should only replace orders within the same marketplace on chain %s', (id, name) => {
    const order = { chainId: id, marketplaceAddress: getContract(name, id).address }
    expect(mustCancelBeforeListing(order, false)).toBe(false)
    expect(mustCancelBeforeListing(order, true)).toBe(true)
  })

  it('should require cancellation when moving a Polygon V1 listing to V2', () => {
    expect(mustCancelBeforeListing({ chainId, marketplaceAddress: getContract(ContractName.Marketplace, chainId).address }, false)).toBe(
      true
    )
  })
  it('should require cancellation when moving from an on-chain order to a signed trade', () => {
    expect(mustCancelBeforeListing(v2, true)).toBe(true)
  })
  it('should require cancellation for an existing signed listing', () => {
    expect(mustCancelBeforeListing({ ...v2, tradeId: 'trade' }, true)).toBe(true)
  })
  it('should allow a first listing and updates within the on-chain marketplace', () => {
    expect(mustCancelBeforeListing(null, true)).toBe(false)
    expect(mustCancelBeforeListing(v2, false)).toBe(false)
  })
})

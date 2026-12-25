import { Bid, ChainId, Item, Network, Order, Trade, TradeAssetType, TradeType } from '@dcl/schemas'
import { ContractName, getContract } from 'decentraland-transactions'
import {
  BID_CHANGED_ERROR,
  ITEM_CHANGED_ERROR,
  LISTING_CHANGED_ERROR,
  assertTradeOfBid,
  assertTradeOfItem,
  assertTradeOfOrder,
  isTradeOfBid,
  isTradeOfItem,
  isTradeOfOrder
} from './reviewedTrade'

const mana = getContract(ContractName.MANAToken, ChainId.MATIC_MAINNET).address
const collection = '0x00000000000000000000000000000000000000C1'
const anotherContract = '0x00000000000000000000000000000000000000C2'
const seller = '0x00000000000000000000000000000000000000Aa'
const bidder = '0x00000000000000000000000000000000000000Bb'
const anotherAddress = '0x00000000000000000000000000000000000000Dd'
const anotherVersion = getContract(ContractName.OffChainMarketplaceV3, ChainId.MATIC_MAINNET).address
const marketplaceOfAnotherChain = getContract(ContractName.OffChainMarketplaceV2, ChainId.ETHEREUM_MAINNET).address
const legacyMarketplace = getContract(ContractName.MarketplaceV2, ChainId.MATIC_MAINNET).address

type Change = (trade: Trade) => Trade

function buildTrade(type: TradeType, signer: string, sent: Trade['sent'], received: Trade['received']): Trade {
  return {
    id: 'a-trade-id',
    signer,
    signature: '0x1',
    type,
    network: Network.MATIC,
    chainId: ChainId.MATIC_MAINNET,
    contract: getContract(ContractName.OffChainMarketplaceV2, ChainId.MATIC_MAINNET).address,
    createdAt: 0,
    checks: {
      expiration: 1,
      effective: 0,
      uses: 1,
      salt: '0x',
      allowedRoot: '0x',
      contractSignatureIndex: 0,
      externalChecks: [],
      signerSignatureIndex: 0
    },
    sent,
    received
  }
}

const withSent =
  (change: Record<string, unknown>): Change =>
  trade =>
    ({ ...trade, sent: [{ ...trade.sent[0], ...change }] }) as Trade
const withReceived =
  (change: Record<string, unknown>): Change =>
  trade =>
    ({ ...trade, received: [{ ...trade.received[0], ...change }] }) as Trade
const withContract =
  (contract: unknown): Change =>
  trade =>
    ({ ...trade, contract }) as Trade

// A trade that differs from the expected one only in the contract it settles on.
const otherContracts: [string, Change][] = [
  ['settles on a contract that is not a marketplace', withContract(anotherContract)],
  ['settles on the marketplace of another chain', withContract(marketplaceOfAnotherChain)],
  ['settles on a contract of its chain that is not an off-chain marketplace', withContract(legacyMarketplace)],
  ['settles on the MANA contract', withContract(mana)],
  ['has an empty contract', withContract('')],
  ['has no contract', withContract(undefined)]
]

describe('when checking that a trade is the one behind an order', () => {
  let order: Order
  let trade: Trade

  beforeEach(() => {
    order = {
      contractAddress: collection.toLowerCase(),
      tokenId: '631873750011343120187508166102022593913370572403294667525865865233',
      owner: seller.toLowerCase(),
      price: '60000000000000000000',
      chainId: ChainId.MATIC_MAINNET,
      network: Network.MATIC,
      tradeId: 'a-trade-id'
    } as Order
    // The shape `createPublicNFTOrderTrade` signs.
    trade = buildTrade(
      TradeType.PUBLIC_NFT_ORDER,
      seller,
      [{ assetType: TradeAssetType.ERC721, contractAddress: collection, tokenId: order.tokenId, extra: '' }],
      [{ assetType: TradeAssetType.ERC20, contractAddress: mana, amount: order.price, extra: '', beneficiary: seller }]
    )
  })

  describe('and the trade gives the token of the order for its price in MANA', () => {
    it('should accept it for an order reviewed in MANA, whatever the case of the addresses', () => {
      expect(isTradeOfOrder(trade, order, false)).toBe(true)
      expect(() => assertTradeOfOrder(trade, order, false)).not.toThrow()
    })

    it('should refuse it for an order reviewed in USD', () => {
      expect(isTradeOfOrder(trade, order, true)).toBe(false)
      expect(() => assertTradeOfOrder(trade, order, true)).toThrow(LISTING_CHANGED_ERROR)
    })

    it('should accept it when the unit that was reviewed is not known', () => {
      expect(isTradeOfOrder(trade, order, undefined)).toBe(true)
    })
  })

  describe('and the trade is priced in USD for the amount of the order', () => {
    beforeEach(() => {
      trade = withReceived({ assetType: TradeAssetType.USD_PEGGED_MANA })(trade)
    })

    it('should accept it for an order reviewed in USD', () => {
      expect(isTradeOfOrder(trade, order, true)).toBe(true)
      expect(() => assertTradeOfOrder(trade, order, true)).not.toThrow()
    })

    it('should refuse it for an order reviewed in MANA', () => {
      expect(isTradeOfOrder(trade, order, false)).toBe(false)
      expect(() => assertTradeOfOrder(trade, order, false)).toThrow(LISTING_CHANGED_ERROR)
    })

    it('should accept it when the unit that was reviewed is not known', () => {
      expect(isTradeOfOrder(trade, order, undefined)).toBe(true)
    })
  })

  describe('and the trade settles on another version of the off-chain marketplace of its chain', () => {
    it('should accept it', () => {
      expect(isTradeOfOrder(withContract(anotherVersion)(trade), order, false)).toBe(true)
      expect(isTradeOfOrder(withContract(anotherVersion.toUpperCase().replace('0X', '0x'))(trade), order, false)).toBe(true)
    })
  })

  describe('and the payment goes to an address other than the signer', () => {
    it('should accept it', () => {
      expect(isTradeOfOrder(withReceived({ beneficiary: anotherAddress })(trade), order, false)).toBe(true)
    })
  })

  describe('and the token carries a fingerprint', () => {
    it('should accept it', () => {
      expect(isTradeOfOrder(withSent({ extra: '0xaaaa' })(trade), order, false)).toBe(true)
    })
  })

  it.each<[string, Change]>([
    ['asks for a lower price', withReceived({ amount: '1' })],
    ['asks for a higher price', withReceived({ amount: '60000000000000000001' })],
    ['has no readable price', withReceived({ amount: '' })],
    ['is paid in another token', withReceived({ contractAddress: anotherContract })],
    ['is paid with a token instead of MANA', withReceived({ assetType: TradeAssetType.ERC721, tokenId: '60000000000000000000' })],
    ['gives another token', withSent({ tokenId: '18' })],
    ['gives a token of another contract', withSent({ contractAddress: anotherContract })],
    ['mints an item instead of giving the token', withSent({ assetType: TradeAssetType.COLLECTION_ITEM, itemId: '18' })],
    ['was signed by another address', t => ({ ...t, signer: anotherAddress })],
    ['belongs to another chain', t => ({ ...t, chainId: ChainId.MATIC_AMOY })],
    ['gives a second asset', t => ({ ...t, sent: [...t.sent, { ...t.sent[0] }] })],
    ['asks for a second asset', t => ({ ...t, received: [...t.received, { ...t.received[0] }] })],
    ['gives nothing', t => ({ ...t, sent: [] })],
    ['asks for nothing', t => ({ ...t, received: [] })],
    ...otherContracts
  ])('should refuse a trade that %s', (_description, change) => {
    expect(isTradeOfOrder(change(trade), order, false)).toBe(false)
    expect(isTradeOfOrder(change(trade), order, undefined)).toBe(false)
    expect(() => assertTradeOfOrder(change(trade), order, false)).toThrow(LISTING_CHANGED_ERROR)
  })

  it('should refuse a trade on a chain without MANA', () => {
    const chainId = 123456 as ChainId
    expect(isTradeOfOrder({ ...trade, chainId }, { ...order, chainId }, false)).toBe(false)
  })
})

describe('when checking that a trade is the one behind an item', () => {
  let item: Item
  let trade: Trade

  beforeEach(() => {
    item = {
      contractAddress: collection.toLowerCase(),
      itemId: '3',
      creator: seller.toLowerCase(),
      price: '2000000000000000000',
      chainId: ChainId.MATIC_MAINNET,
      network: Network.MATIC,
      tradeId: 'a-trade-id'
    } as Item
    trade = buildTrade(
      TradeType.PUBLIC_ITEM_ORDER,
      seller,
      [{ assetType: TradeAssetType.COLLECTION_ITEM, contractAddress: collection, itemId: '3', extra: '' }],
      [{ assetType: TradeAssetType.ERC20, contractAddress: mana, amount: item.price, extra: '', beneficiary: seller }]
    )
  })

  describe('and the trade mints the item for its price in MANA', () => {
    it('should accept it for an item reviewed in MANA', () => {
      expect(isTradeOfItem(trade, item, false)).toBe(true)
      expect(() => assertTradeOfItem(trade, item, false)).not.toThrow()
    })

    it('should refuse it for an item reviewed in USD', () => {
      expect(isTradeOfItem(trade, item, true)).toBe(false)
      expect(() => assertTradeOfItem(trade, item, true)).toThrow(ITEM_CHANGED_ERROR)
    })

    it('should accept it when the unit that was reviewed is not known', () => {
      expect(isTradeOfItem(trade, item, undefined)).toBe(true)
    })
  })

  describe('and the trade is priced in USD for the amount of the item', () => {
    beforeEach(() => {
      trade = withReceived({ assetType: TradeAssetType.USD_PEGGED_MANA })(trade)
    })

    it('should accept it for an item reviewed in USD', () => {
      expect(isTradeOfItem(trade, item, true)).toBe(true)
      expect(() => assertTradeOfItem(trade, item, true)).not.toThrow()
    })

    it('should refuse it for an item reviewed in MANA', () => {
      expect(isTradeOfItem(trade, item, false)).toBe(false)
      expect(() => assertTradeOfItem(trade, item, false)).toThrow(ITEM_CHANGED_ERROR)
    })

    it('should accept it when the unit that was reviewed is not known', () => {
      expect(isTradeOfItem(trade, item, undefined)).toBe(true)
    })
  })

  describe('and the trade settles on another version of the off-chain marketplace of its chain', () => {
    it('should accept it', () => {
      expect(isTradeOfItem(withContract(anotherVersion)(trade), item, false)).toBe(true)
    })
  })

  describe('and the trade was signed by an address other than the creator of the item', () => {
    it('should accept it', () => {
      expect(isTradeOfItem({ ...trade, signer: anotherAddress }, item, false)).toBe(true)
    })
  })

  it.each<[string, Change]>([
    ['asks for another price', withReceived({ amount: '2000000000000000001' })],
    ['is paid in another token', withReceived({ contractAddress: anotherContract })],
    ['mints another item', withSent({ itemId: '4' })],
    ['mints an item of another collection', withSent({ contractAddress: anotherContract })],
    ['gives a token instead of minting the item', withSent({ assetType: TradeAssetType.ERC721, tokenId: '3' })],
    ['belongs to another chain', t => ({ ...t, chainId: ChainId.MATIC_AMOY })],
    ['mints a second item', t => ({ ...t, sent: [...t.sent, { ...t.sent[0] }] })],
    ['asks for a second payment', t => ({ ...t, received: [...t.received, { ...t.received[0] }] })],
    ...otherContracts
  ])('should refuse a trade that %s', (_description, change) => {
    expect(isTradeOfItem(change(trade), item, false)).toBe(false)
    expect(isTradeOfItem(change(trade), item, undefined)).toBe(false)
    expect(() => assertTradeOfItem(change(trade), item, false)).toThrow(ITEM_CHANGED_ERROR)
  })
})

describe('when checking that a trade is the one behind a bid', () => {
  let bid: Bid
  let trade: Trade

  beforeEach(() => {
    bid = {
      contractAddress: collection.toLowerCase(),
      tokenId: '6',
      bidder: bidder.toLowerCase(),
      price: '7000000000000000000',
      fingerprint: '',
      chainId: ChainId.MATIC_MAINNET,
      network: Network.MATIC,
      tradeId: 'a-trade-id'
    } as Bid
    // The shape `createBidTrade` signs.
    trade = buildTrade(
      TradeType.BID,
      bidder,
      [{ assetType: TradeAssetType.ERC20, contractAddress: mana, amount: bid.price, extra: '' }],
      [{ assetType: TradeAssetType.ERC721, contractAddress: collection, tokenId: '6', extra: '', beneficiary: bidder }]
    )
  })

  describe('and the trade pays the price of the bid in MANA for its token', () => {
    it('should accept it', () => {
      expect(isTradeOfBid(trade, bid)).toBe(true)
      expect(() => assertTradeOfBid(trade, bid)).not.toThrow()
    })
  })

  describe('and the bid is for an item', () => {
    beforeEach(() => {
      bid = { ...bid, tokenId: undefined, itemId: '3' } as unknown as Bid
      delete (bid as { tokenId?: string }).tokenId
      trade = withReceived({ assetType: TradeAssetType.COLLECTION_ITEM, tokenId: undefined, itemId: '3' })(trade)
    })

    it('should accept the trade that asks for that item', () => {
      expect(isTradeOfBid(trade, bid)).toBe(true)
    })

    it('should refuse a trade that asks for another item', () => {
      expect(isTradeOfBid(withReceived({ itemId: '4' })(trade), bid)).toBe(false)
    })

    it('should refuse a trade that asks for a token', () => {
      expect(isTradeOfBid(withReceived({ assetType: TradeAssetType.ERC721, tokenId: '3' })(trade), bid)).toBe(false)
    })
  })

  describe('and the trade settles on another version of the off-chain marketplace of its chain', () => {
    it('should accept it', () => {
      expect(isTradeOfBid(withContract(anotherVersion)(trade), bid)).toBe(true)
    })
  })

  describe('and the token goes to an address other than the bidder', () => {
    it('should accept it', () => {
      expect(isTradeOfBid(withReceived({ beneficiary: '0x0000000000000000000000000000000000000000' })(trade), bid)).toBe(true)
    })
  })

  it.each<[string, Change]>([
    ['pays a lower price', withSent({ amount: '1' })],
    ['pays in another token', withSent({ contractAddress: anotherContract })],
    ['pays a price pegged to USD', withSent({ assetType: TradeAssetType.USD_PEGGED_MANA })],
    ['asks for another token', withReceived({ tokenId: '7' })],
    ['asks for a token of another contract', withReceived({ contractAddress: anotherContract })],
    ['was signed by another address', t => ({ ...t, signer: anotherAddress })],
    ['belongs to another chain', t => ({ ...t, chainId: ChainId.MATIC_AMOY })],
    ['asks for a second asset', t => ({ ...t, received: [...t.received, { ...t.received[0] }] })],
    ['pays with a second asset', t => ({ ...t, sent: [...t.sent, { ...t.sent[0] }] })],
    ...otherContracts
  ])('should refuse a trade that %s', (_description, change) => {
    expect(isTradeOfBid(change(trade), bid)).toBe(false)
    expect(() => assertTradeOfBid(change(trade), bid)).toThrow(BID_CHANGED_ERROR)
  })

  it('should refuse any trade for a bid that names neither a token nor an item', () => {
    const { tokenId: _tokenId, ...bidWithoutAsset } = bid as Bid & { tokenId: string }
    expect(isTradeOfBid(trade, bidWithoutAsset as Bid)).toBe(false)
  })
})

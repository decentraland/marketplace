import { ethers } from 'ethers'
import { select } from 'redux-saga/effects'
import { expectSaga } from 'redux-saga-test-plan'
import * as matchers from 'redux-saga-test-plan/matchers'
import { v4 as uuidv4 } from 'uuid'
import {
  BodyShape,
  ChainId,
  Item,
  ListingStatus,
  Network,
  NFTCategory,
  Order,
  Rarity,
  Trade,
  TradeAssetType,
  TradeType,
  WearableCategory
} from '@dcl/schemas'
import { getCredits } from 'decentraland-dapps/dist/modules/credits/selectors'
import { Transak } from 'decentraland-dapps/dist/modules/gateway/transak'
import { closeAllModals } from 'decentraland-dapps/dist/modules/modal/actions'
import { TradeService } from 'decentraland-dapps/dist/modules/trades/TradeService'
import { getAddress } from 'decentraland-dapps/dist/modules/wallet/selectors'
import { ContractName, getContract } from 'decentraland-transactions'
import { ITEM_CHANGED_ERROR, LISTING_CHANGED_ERROR } from '../../utils/reviewedTrade'
import { Asset } from '../asset/types'
import { getIsCreditsEnabled } from '../features/selectors'
import { resolveCheckoutPriceInMana } from '../trade/checkoutPrice'
import { getWallet } from '../wallet/selectors'
import { openTransak, openTransakFailure } from './actions'
import { transakSaga } from './sagas'

jest.mock('decentraland-dapps/dist/modules/gateway/transak')

jest.mock('../../config', () => ({
  config: {
    get: (key: string) => {
      const mockConfig = {
        MARKETPLACE_SERVER_URL: 'http://localhost:3000',
        TRANSAK_KEY: 'mock-key',
        TRANSAK_ENV: 'STAGING',
        TRANSAK_POLLING_DELAY: '1000',
        TRANSAK_PUSHER_APP_KEY: 'mock-pusher-key',
        TRANSAK_PUSHER_APP_CLUSTER: 'mock-cluster'
      }
      return mockConfig[key as keyof typeof mockConfig]
    }
  }
}))

const mockAsset: Asset = {
  id: 'mock-asset-id',
  chainId: ChainId.MATIC_AMOY,
  contractAddress: '0x0000000000000000000000000000000000000123',
  network: Network.MATIC,
  price: '1000000000000000000', // 1 MANA
  tokenId: '1',
  itemId: '1',
  name: 'Mock Asset',
  thumbnail: 'thumbnail.png',
  url: 'https://mock.url',
  category: NFTCategory.WEARABLE,
  rarity: Rarity.UNIQUE,
  available: 1,
  isOnSale: true,
  creator: '0x0000000000000000000000000000000000000123',
  beneficiary: null,
  createdAt: 0,
  updatedAt: 0,
  reviewedAt: 0,
  soldAt: 0,
  urn: 'mock:urn',
  firstListedAt: 0,
  data: {
    wearable: {
      description: 'Mock wearable',
      category: WearableCategory.EYEBROWS,
      bodyShapes: [BodyShape.MALE],
      isSmart: false,
      rarity: Rarity.UNIQUE
    }
  }
}

const mockWallet = {
  address: '0x0000000000000000000000000000000000000123',
  networks: {
    [Network.MATIC]: {
      chainId: ChainId.MATIC_MAINNET
    }
  }
}

const mockOrder: Order = {
  id: 'mock-order-id',
  marketplaceAddress: '0x0c8ad1f6aadf89d2eb19f01a100a6143108fe2b0',
  contractAddress: '0x0000000000000000000000000000000000000123',
  tokenId: '1',
  owner: '0x0000000000000000000000000000000000000123',
  buyer: null,
  price: '1000000000000000000', // 1 MANA
  status: ListingStatus.OPEN,
  expiresAt: Date.now() + 1000000,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  network: Network.MATIC,
  chainId: ChainId.MATIC_AMOY,
  issuedId: '1'
}

const mockCredits = {
  totalCredits: '500000000000000000', // 0.5 MANA
  credits: [
    {
      id: '1',
      amount: '500000000000000000',
      availableAmount: '500000000000000000',
      contract: getContract(ContractName.CreditsManager, ChainId.MATIC_AMOY).address,
      expiresAt: '1000',
      season: 1,
      signature: '0x0000000000000000000000000000000000000000000000000000000000000000',
      timestamp: '1000',
      userAddress: '0x0000000000000000000000000000000000000123'
    }
  ]
}

const mockTrade: Trade = {
  contract: getContract(ContractName.OffChainMarketplaceV2, ChainId.MATIC_AMOY).address,
  id: 'trade1',
  createdAt: Date.now(),
  signer: '0x0000000000000000000000000000000000000123',
  signature: '0x0000000000000000000000000000000000000000000000000000000000000000',
  type: TradeType.PUBLIC_NFT_ORDER,
  network: Network.MATIC,
  chainId: ChainId.MATIC_AMOY,
  checks: {
    expiration: Date.now() + 100000000000,
    effective: Date.now(),
    uses: 1,
    salt: '0x',
    allowedRoot: '0x',
    contractSignatureIndex: 0,
    externalChecks: [],
    signerSignatureIndex: 0
  },
  sent: [
    {
      assetType: TradeAssetType.ERC721,
      contractAddress: '0x0000000000000000000000000000000000000123',
      tokenId: '1',
      extra: ''
    }
  ],
  received: [
    {
      assetType: TradeAssetType.ERC20,
      contractAddress: '0x7ad72b9f944ea9793cf4055d88f81138cc2c63a0',
      amount: '1000000000000000000',
      extra: '',
      beneficiary: '0x0000000000000000000000000000000000000123'
    }
  ]
}

/**
 * The action types still queued after redux-saga-test-plan has consumed the ones a `.put(...)` expectation
 * matched. These specs used to assert nothing else was dispatched; the failure toast is now deliberately
 * dispatched alongside, because OPEN_TRANSAK_FAILURE has no reducer and on its own reaches no one.
 */
function putActionTypes(effects: { put?: unknown[] }): string[] {
  return ((effects.put ?? []) as { payload: { action: { type: string } } }[]).map(effect => effect.payload.action.type)
}

describe('when handling the open transak action', () => {
  afterEach(() => {
    jest.clearAllMocks()
  })

  describe('when there is no wallet connected', () => {
    beforeEach(() => {
      jest.spyOn(Transak.prototype, 'openWidget').mockImplementation(() => Promise.resolve())
    })
    it('should not open the Transak widget', () => {
      return expectSaga(transakSaga, () => undefined)
        .provide([[select(getWallet), null]])
        .dispatch(openTransak(mockAsset))
        .run({ silenceTimeout: true })
        .then(() => {
          expect(Transak.prototype.openWidget).not.toHaveBeenCalled()
        })
    })
  })

  describe('when the order has a tradeId', () => {
    beforeEach(() => {
      mockOrder.tradeId = uuidv4()
    })
    describe('and the listing is priced in USD', () => {
      let manaWei: string
      let peggedTrade: Trade

      beforeEach(() => {
        // What the marketplace converts the listing to at accept time, which is what the widget has to buy.
        manaWei = (BigInt(mockOrder.price) * 13n).toString()
        peggedTrade = {
          ...mockTrade,
          received: [{ ...mockTrade.received[0], assetType: TradeAssetType.USD_PEGGED_MANA } as Trade['received'][0]]
        }
      })

      describe('and the trade read is priced in MANA', () => {
        it('should fail without opening the widget', () => {
          return expectSaga(transakSaga, () => undefined)
            .provide([
              [select(getWallet), mockWallet],
              [select(getAddress), mockWallet.address],
              [select(getIsCreditsEnabled), false],
              [matchers.call.fn(TradeService.prototype.fetchTrade), mockTrade],
              [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei, isUSDPegged: true }]
            ])
            .dispatch(openTransak(mockAsset, mockOrder, false))
            .put(openTransakFailure(LISTING_CHANGED_ERROR))
            .run({ silenceTimeout: true, timeout: 500 })
            .then(() => {
              expect(Transak.prototype.openWidget).not.toHaveBeenCalled()
            })
        })
      })

      it('should quote the widget the converted amount rather than the listed one', () => {
        return expectSaga(transakSaga, () => undefined)
          .provide([
            [select(getWallet), mockWallet],
            [select(getAddress), mockWallet.address],
            [select(getIsCreditsEnabled), false],
            [matchers.call.fn(TradeService.prototype.fetchTrade), peggedTrade],
            [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei, isUSDPegged: true }]
          ])
          .dispatch(openTransak(mockAsset, mockOrder, false))
          .run({ silenceTimeout: true })
          .then(() => {
            expect(Transak.prototype.openWidget).toHaveBeenCalledWith(
              expect.objectContaining({
                nftData: [expect.objectContaining({ price: [+ethers.utils.formatEther(manaWei)] })]
              })
            )
          })
      })
    })

    describe('and using credits', () => {
      describe('and credits are enabled', () => {
        describe('and the user has enough credits', () => {
          it('should open the Transak widget with the correct configuration for credits', () => {
            return expectSaga(transakSaga, () => undefined)
              .provide([
                [select(getWallet), mockWallet],
                [select(getAddress), mockWallet.address],
                [select(getIsCreditsEnabled), true],
                [select(getCredits, mockWallet.address), mockCredits],
                [matchers.call.fn(TradeService.prototype.fetchTrade), mockTrade],
                [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei: mockOrder.price, isUSDPegged: false }]
              ])
              .put(closeAllModals())
              .dispatch(openTransak(mockAsset, mockOrder, true))
              .run({ silenceTimeout: true })
              .then(() => {
                expect(Transak.prototype.openWidget).toHaveBeenCalledWith(
                  expect.objectContaining({
                    walletAddress: mockWallet.address,
                    network: Network.MATIC
                  })
                )
              })
          })
        })

        /**
         * The credits route executes through the CreditsManager, which is what Transak has registered there,
         * and which resolves the marketplace from the trade on chain itself. A version Transak has no direct
         * registration for must therefore NOT block this route — only the direct `accept` route needs one.
         */
        describe('and the trade was signed against a marketplace Transak has no registration for', () => {
          let unregisteredTrade: Trade

          beforeEach(() => {
            unregisteredTrade = {
              ...mockTrade,
              contract: getContract(ContractName.OffChainMarketplaceV3, ChainId.MATIC_AMOY).address
            }
          })

          it('should still open the widget, because credits do not go through that registration', () => {
            return expectSaga(transakSaga, () => undefined)
              .provide([
                [select(getWallet), mockWallet],
                [select(getAddress), mockWallet.address],
                [select(getIsCreditsEnabled), true],
                [select(getCredits, mockWallet.address), mockCredits],
                [matchers.call.fn(TradeService.prototype.fetchTrade), unregisteredTrade],
                [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei: mockOrder.price, isUSDPegged: false }]
              ])
              .dispatch(openTransak(mockAsset, mockOrder, true))
              .run({ silenceTimeout: true, timeout: 500 })
              .then(() => {
                expect(Transak.prototype.openWidget).toHaveBeenCalled()
              })
          })
        })

        describe('and the user does not have enough credits', () => {
          it('should throw an error', () => {
            return expectSaga(transakSaga, () => undefined)
              .provide([
                [select(getWallet), mockWallet],
                [select(getAddress), mockWallet.address],
                [select(getIsCreditsEnabled), true],
                [select(getCredits, mockWallet.address), undefined],
                [matchers.call.fn(TradeService.prototype.fetchTrade), mockTrade],
                [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei: mockOrder.price, isUSDPegged: false }]
              ])
              .dispatch(openTransak(mockAsset, mockOrder, true))
              .put(openTransakFailure('No credits available'))
              .run()
              .then(({ effects }) => {
                expect(putActionTypes(effects)).toEqual(['Show toast'])
                expect(Transak.prototype.openWidget).not.toHaveBeenCalled()
              })
          })
        })
      })

      describe('and credits are not enabled', () => {
        it('should throw an error', () => {
          return expectSaga(transakSaga, () => undefined)
            .provide([
              [select(getWallet), mockWallet],
              [select(getIsCreditsEnabled), false],
              [select(getCredits, mockWallet.address), mockCredits],
              [matchers.call.fn(TradeService.prototype.fetchTrade), mockTrade],
              [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei: mockOrder.price, isUSDPegged: false }]
            ])
            .dispatch(openTransak(mockAsset, mockOrder, true))
            .put(openTransakFailure('Credits are not enabled'))
            .run()
            .then(({ effects }) => {
              expect(putActionTypes(effects)).toEqual(['Show toast'])
              expect(Transak.prototype.openWidget).not.toHaveBeenCalled()
            })
        })
      })
    })

    describe('and the trade is not the one behind the order', () => {
      const changedTrades: [string, Trade][] = [
        ['asks for another price', { ...mockTrade, received: [{ ...mockTrade.received[0], amount: '1' } as Trade['received'][0]] }],
        ['gives another token', { ...mockTrade, sent: [{ ...mockTrade.sent[0], tokenId: '2' } as Trade['sent'][0]] }],
        ['was signed by another address', { ...mockTrade, signer: '0x0000000000000000000000000000000000000456' }],
        [
          'is priced in USD while the listing is shown in MANA',
          { ...mockTrade, received: [{ ...mockTrade.received[0], assetType: TradeAssetType.USD_PEGGED_MANA } as Trade['received'][0]] }
        ],
        ['settles on a contract that is not a marketplace', { ...mockTrade, contract: '0x0000000000000000000000000000000000000456' }],
        [
          'settles on the marketplace of another chain',
          { ...mockTrade, contract: getContract(ContractName.OffChainMarketplaceV2, ChainId.MATIC_MAINNET).address }
        ]
      ]

      it.each(changedTrades)('should fail without opening the widget when it %s', (_description, trade) => {
        return expectSaga(transakSaga, () => undefined)
          .provide([
            [select(getWallet), mockWallet],
            [select(getAddress), mockWallet.address],
            [select(getIsCreditsEnabled), false],
            [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
            [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei: mockOrder.price, isUSDPegged: false }]
          ])
          .dispatch(openTransak(mockAsset, mockOrder))
          .put(openTransakFailure(LISTING_CHANGED_ERROR))
          .run({ silenceTimeout: true, timeout: 500 })
          .then(() => {
            expect(Transak.prototype.openWidget).not.toHaveBeenCalled()
          })
      })

      it.each(changedTrades)('should fail without opening the widget for a purchase with credits when it %s', (_description, trade) => {
        return expectSaga(transakSaga, () => undefined)
          .provide([
            [select(getWallet), mockWallet],
            [select(getAddress), mockWallet.address],
            [select(getIsCreditsEnabled), true],
            [select(getCredits, mockWallet.address), mockCredits],
            [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
            [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei: mockOrder.price, isUSDPegged: false }]
          ])
          .dispatch(openTransak(mockAsset, mockOrder, true))
          .put(openTransakFailure(LISTING_CHANGED_ERROR))
          .run({ silenceTimeout: true, timeout: 500 })
          .then(() => {
            expect(Transak.prototype.openWidget).not.toHaveBeenCalled()
          })
      })
    })

    describe('when not using credits', () => {
      /**
       * Transak executes `accept` on a contract it has registered on its own side, addressed by an opaque id.
       * A trade's signature only authorises the contract it was signed against, so running a V3-signed listing
       * through the pre-V3 registration reverts on chain — after the buyer has already been charged. Until V3
       * is registered with Transak there is no id to use, and refusing to open the widget is the only outcome
       * that does not take someone's money for a purchase that cannot complete.
       */
      describe('and the trade was signed against a marketplace Transak does not know', () => {
        let unregisteredTrade: Trade

        beforeEach(() => {
          unregisteredTrade = {
            ...mockTrade,
            contract: getContract(ContractName.OffChainMarketplaceV3, ChainId.MATIC_AMOY).address
          }
        })

        it('should fail without opening the widget', () => {
          return (
            expectSaga(transakSaga, () => undefined)
              .provide([
                [select(getWallet), mockWallet],
                [select(getAddress), mockWallet.address],
                [select(getIsCreditsEnabled), false],
                [matchers.call.fn(TradeService.prototype.fetchTrade), unregisteredTrade],
                [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei: mockOrder.price, isUSDPegged: false }]
              ])
              // The asset is an NFT, so the trade id reaches the saga through the order, not the asset.
              .dispatch(openTransak(mockAsset, { ...mockOrder, tradeId: 'mock-trade-id' }))
              .put(
                openTransakFailure(`${ContractName.OffChainMarketplaceV3} is not registered with Transak on chainId ${ChainId.MATIC_AMOY}`)
              )
              .run({ silenceTimeout: true, timeout: 500 })
              .then(() => {
                expect(Transak.prototype.openWidget).not.toHaveBeenCalled()
              })
          )
        })
      })

      describe('and the asset has a trade', () => {
        it('should open the Transak widget with the correct configuration for marketplace v3', () => {
          return expectSaga(transakSaga, () => undefined)
            .provide([
              [select(getWallet), mockWallet],
              [select(getAddress), mockWallet.address],
              [select(getIsCreditsEnabled), false],
              [matchers.call.fn(TradeService.prototype.fetchTrade), mockTrade],
              [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei: mockOrder.price, isUSDPegged: false }]
            ])
            .put(closeAllModals())
            .dispatch(openTransak({ ...mockAsset, tradeId: 'mock-trade-id' }))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(Transak.prototype.openWidget).toHaveBeenCalledWith(
                expect.objectContaining({
                  walletAddress: mockWallet.address,
                  network: Network.MATIC
                })
              )
            })
        })
      })

      describe('and the asset has an order', () => {
        beforeEach(() => {
          mockOrder.tradeId = undefined
        })
        it('should open the Transak widget with the correct configuration for marketplace v2', () => {
          return expectSaga(transakSaga, () => undefined)
            .provide([
              [select(getWallet), mockWallet],
              [select(getAddress), mockWallet.address],
              [select(getIsCreditsEnabled), false]
            ])
            .put(closeAllModals())
            .dispatch(openTransak(mockAsset, mockOrder))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(Transak.prototype.openWidget).toHaveBeenCalledWith(
                expect.objectContaining({
                  walletAddress: mockWallet.address,
                  network: Network.MATIC
                })
              )
            })
        })
      })

      describe('and the asset is a collection store item on a chain Transak has no store registration for', () => {
        let unregisteredStoreAsset: Asset

        beforeEach(() => {
          // An ITEM, so it takes the collection store branch: isNFT keys on `tokenId`, so an asset carrying
          // one never reaches it. Sepolia clears the multicall check that runs earlier but registers no store.
          const { tokenId: _tokenId, ...item } = mockAsset as Asset & { tokenId?: string }
          unregisteredStoreAsset = {
            ...item,
            itemId: '1',
            network: Network.ETHEREUM,
            chainId: ChainId.ETHEREUM_SEPOLIA
          } as unknown as Asset
        })

        it('should fail without opening the widget, rather than open one with no contract to execute', () => {
          return expectSaga(transakSaga, () => undefined)
            .provide([
              [select(getWallet), mockWallet],
              [select(getAddress), mockWallet.address],
              [select(getIsCreditsEnabled), false]
            ])
            .dispatch(openTransak(unregisteredStoreAsset))
            .put(openTransakFailure(`CollectionStore is not registered with Transak on chainId ${ChainId.ETHEREUM_SEPOLIA}`))
            .run({ silenceTimeout: true, timeout: 500 })
            .then(() => {
              expect(Transak.prototype.openWidget).not.toHaveBeenCalled()
            })
        })
      })

      describe('and the asset is a collection store item', () => {
        it('should open the Transak widget with the correct configuration for collection store', () => {
          const collectionStoreAsset: Asset = {
            ...mockAsset,
            itemId: '1',
            data: {
              ...mockAsset.data,
              wearable: {
                ...mockAsset.data.wearable,
                isSmart: false,
                description: 'Mock wearable',
                category: WearableCategory.EYEBROWS,
                bodyShapes: [BodyShape.MALE],
                rarity: Rarity.UNIQUE
              }
            }
          }

          return expectSaga(transakSaga, () => undefined)
            .provide([
              [select(getWallet), mockWallet],
              [select(getAddress), mockWallet.address],
              [select(getIsCreditsEnabled), false]
            ])
            .put(closeAllModals())
            .dispatch(openTransak(collectionStoreAsset))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(Transak.prototype.openWidget).toHaveBeenCalledWith(
                expect.objectContaining({
                  walletAddress: mockWallet.address,
                  network: Network.MATIC
                })
              )
            })
        })
      })
    })
  })

  describe('when the asset is an item on sale through a trade', () => {
    let item: Item
    let itemTrade: Trade

    beforeEach(() => {
      const { tokenId: _tokenId, ...assetWithoutTokenId } = mockAsset as Asset & { tokenId: string }
      item = { ...assetWithoutTokenId, tradeId: 'an-item-trade-id' } as Item
      itemTrade = {
        ...mockTrade,
        id: 'an-item-trade-id',
        type: TradeType.PUBLIC_ITEM_ORDER,
        sent: [{ assetType: TradeAssetType.COLLECTION_ITEM, contractAddress: mockAsset.contractAddress, itemId: '1', extra: '' }]
      }
    })

    describe('and the trade is the one behind the item', () => {
      it('should open the Transak widget', () => {
        return expectSaga(transakSaga, () => undefined)
          .provide([
            [select(getWallet), mockWallet],
            [select(getAddress), mockWallet.address],
            [select(getIsCreditsEnabled), false],
            [matchers.call.fn(TradeService.prototype.fetchTrade), itemTrade],
            [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei: item.price, isUSDPegged: false }]
          ])
          .put(closeAllModals())
          .dispatch(openTransak(item))
          .run({ silenceTimeout: true })
          .then(() => {
            expect(Transak.prototype.openWidget).toHaveBeenCalledWith(expect.objectContaining({ walletAddress: mockWallet.address }))
          })
      })
    })

    describe.each<[string, (trade: Trade) => Trade]>([
      ['asks for another price', t => ({ ...t, received: [{ ...t.received[0], amount: '1' } as Trade['received'][0]] })],
      ['mints another item', t => ({ ...t, sent: [{ ...t.sent[0], itemId: '2' } as Trade['sent'][0]] })],
      [
        'mints an item of another collection',
        t => ({ ...t, sent: [{ ...t.sent[0], contractAddress: '0x0000000000000000000000000000000000000456' }] })
      ],
      ['gives a token instead of minting the item', t => ({ ...t, sent: mockTrade.sent })],
      [
        'is priced in USD while the item is shown in MANA',
        t => ({ ...t, received: [{ ...t.received[0], assetType: TradeAssetType.USD_PEGGED_MANA } as Trade['received'][0]] })
      ],
      ['settles on a contract that is not a marketplace', t => ({ ...t, contract: '0x0000000000000000000000000000000000000456' })],
      ['belongs to another chain', t => ({ ...t, chainId: ChainId.MATIC_MAINNET })]
    ])('and the trade %s', (_description, change) => {
      it('should fail without opening the widget', () => {
        return expectSaga(transakSaga, () => undefined)
          .provide([
            [select(getWallet), mockWallet],
            [select(getAddress), mockWallet.address],
            [select(getIsCreditsEnabled), false],
            [matchers.call.fn(TradeService.prototype.fetchTrade), change(itemTrade)],
            [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei: item.price, isUSDPegged: false }]
          ])
          .dispatch(openTransak(item))
          .put(openTransakFailure(ITEM_CHANGED_ERROR))
          .run({ silenceTimeout: true, timeout: 500 })
          .then(() => {
            expect(Transak.prototype.openWidget).not.toHaveBeenCalled()
          })
      })

      it('should fail without opening the widget for a purchase with credits', () => {
        return expectSaga(transakSaga, () => undefined)
          .provide([
            [select(getWallet), mockWallet],
            [select(getAddress), mockWallet.address],
            [select(getIsCreditsEnabled), true],
            [select(getCredits, mockWallet.address), mockCredits],
            [matchers.call.fn(TradeService.prototype.fetchTrade), change(itemTrade)],
            [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei: item.price, isUSDPegged: false }]
          ])
          .dispatch(openTransak(item, undefined, true))
          .put(openTransakFailure(ITEM_CHANGED_ERROR))
          .run({ silenceTimeout: true, timeout: 500 })
          .then(() => {
            expect(Transak.prototype.openWidget).not.toHaveBeenCalled()
          })
      })
    })
  })

  describe('when the multicall contract is not found', () => {
    it('should throw an error', () => {
      const invalidNetworkAsset: Asset = {
        ...mockAsset,
        network: Network.ETHEREUM
      }

      return expectSaga(transakSaga, () => undefined)
        .provide([
          [select(getWallet), mockWallet],
          [select(getIsCreditsEnabled), false]
        ])
        .dispatch(openTransak(invalidNetworkAsset))
        .put(
          openTransakFailure(
            `Transak multicall contract not found for network ${invalidNetworkAsset.network} and chainId ${invalidNetworkAsset.chainId}`
          )
        )
        .run()
        .then(({ effects }) => {
          expect(putActionTypes(effects)).toEqual(['Show toast'])
          expect(Transak.prototype.openWidget).not.toHaveBeenCalled()
        })
    })
  })
})

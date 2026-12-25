import { call, getContext, select } from 'redux-saga/effects'
import { expectSaga } from 'redux-saga-test-plan'
import { throwError } from 'redux-saga-test-plan/providers'
import { Bid, ChainId, Network, RentalListing, RentalStatus, TradeAssetType, TradeCreation, TradeType, Trade } from '@dcl/schemas'
import { TradeService } from 'decentraland-dapps/dist/modules/trades/TradeService'
import { waitForTx } from 'decentraland-dapps/dist/modules/transaction/utils'
import { Wallet } from 'decentraland-dapps/dist/modules/wallet/types'
import { ContractName as TransactionContractName, getContract as getTransactionContract } from 'decentraland-transactions'
import { API_SIGNER } from '../../lib/api'
import { STOLEN_NFT_BID_ERROR, STOLEN_NFT_KEYS, STOLEN_NFT_SELL_ERROR } from '../../lib/stolenNfts'
import { BID_CHANGED_ERROR } from '../../utils/reviewedTrade'
import { Asset } from '../asset/types'
import { getContract } from '../contract/selectors'
import { getNft } from '../nft/selectors'
import { NFT } from '../nft/types'
import { getRentalById } from '../rental/selectors'
import { waitUntilRentalChangesStatus } from '../rental/utils'
import { locations } from '../routing/locations'
import { Vendor, VendorFactory, VendorName } from '../vendor'
import { BidService, MARKETPLACE_SERVER_URL } from '../vendor/decentraland'
import { Contract } from '../vendor/services'
import { getWallet } from '../wallet/selectors'
import {
  acceptBidFailure,
  acceptBidtransactionSubmitted,
  acceptBidRequest,
  acceptBidSuccess,
  placeBidRequest,
  placeBidSuccess,
  placeBidFailure,
  fetchBidsByAssetRequest,
  fetchBidsByAssetSuccess,
  fetchBidsByAssetFailure,
  cancelBidFailure,
  cancelBidRequest,
  cancelBidSuccess
} from './actions'
import { bidSaga } from './sagas'
import * as bidUtils from './utils'

let bidService: BidService
let tradeService: TradeService

beforeEach(() => {
  bidService = new BidService()
  tradeService = new TradeService(API_SIGNER, MARKETPLACE_SERVER_URL, () => undefined)
})

describe('when handling the creation of a bid', () => {
  let wallet: Wallet
  let asset: Asset
  let price: number
  let expiration: number
  let fingerprint: string

  beforeEach(() => {
    wallet = { address: '0x123' } as Wallet
    asset = { tokenId: 'token-id' } as Asset
    price = 1
    expiration = 123123
    fingerprint = 'fingerprint'
  })

  describe('and offchain bids are enabled', () => {
    let trade: TradeCreation
    let tradeServiceMock: TradeService

    describe('and the asset is an item', () => {
      beforeEach(() => {
        asset = { itemId: 'item-id', chainId: ChainId.ETHEREUM_SEPOLIA } as Asset
        trade = {
          signer: wallet.address,
          signature: 'signature',
          type: TradeType.BID,
          network: Network.ETHEREUM,
          chainId: ChainId.ETHEREUM_SEPOLIA,
          checks: {
            expiration: Date.now() + 100000000000,
            effective: Date.now(),
            uses: 1,
            salt: '',
            allowedRoot: '0x',
            contractSignatureIndex: 0,
            externalChecks: [],
            signerSignatureIndex: 0
          },
          sent: [
            {
              assetType: TradeAssetType.ERC20,
              contractAddress: '0x123',
              amount: '2',
              extra: ''
            }
          ],
          received: [
            {
              assetType: TradeAssetType.ERC721,
              contractAddress: '0x1234',
              tokenId: '1',
              extra: '',
              beneficiary: wallet.address
            }
          ]
        }
      })

      describe('and the trade creation finish successfully', () => {
        beforeEach(() => {
          tradeServiceMock = { addTrade: jest.fn().mockResolvedValue(trade) } as unknown as TradeService
        })

        it('should dispatch bid success action', () => {
          return expectSaga(bidSaga, bidService, tradeServiceMock)
            .provide([
              [select(getWallet), wallet],
              [call([bidUtils, 'createBidTrade'], asset, price, expiration, fingerprint), trade]
            ])
            .put(placeBidSuccess(asset, price, expiration, asset.chainId, wallet.address, fingerprint))
            .dispatch(placeBidRequest(asset, price, expiration, fingerprint))
            .run()
        })
      })

      describe('and the trade creation throws an error', () => {
        let error: string

        beforeEach(() => {
          error = 'Some error'
          tradeServiceMock = { addTrade: jest.fn().mockRejectedValue(new Error(error)) } as unknown as TradeService
        })

        it('should dispatch bid failure action', () => {
          return expectSaga(bidSaga, bidService, tradeServiceMock)
            .provide([
              [select(getWallet), wallet],
              [call([bidUtils, 'createBidTrade'], asset, price, expiration, fingerprint), trade]
            ])
            .put(placeBidFailure(asset, price, expiration, error, fingerprint))
            .dispatch(placeBidRequest(asset, price, expiration, fingerprint))
            .run()
        })
      })
    })

    describe('and the asset is an nft', () => {
      beforeEach(() => {
        asset = { tokenId: 'token-id', chainId: ChainId.ETHEREUM_SEPOLIA, vendor: VendorName.DECENTRALAND } as Asset
      })

      describe('and the trade creation finish successfully', () => {
        beforeEach(() => {
          tradeServiceMock = { addTrade: jest.fn().mockResolvedValue(trade) } as unknown as TradeService
        })

        it('should dispatch bid success action', () => {
          return expectSaga(bidSaga, bidService, tradeServiceMock)
            .provide([
              [select(getWallet), wallet],
              [call([bidUtils, 'createBidTrade'], asset, price, expiration, fingerprint), trade]
            ])
            .put(placeBidSuccess(asset, price, expiration, asset.chainId, wallet.address, fingerprint))
            .dispatch(placeBidRequest(asset, price, expiration, fingerprint))
            .run()
        })
      })

      describe('and the trade creation throws an error', () => {
        let error: string
        beforeEach(() => {
          error = 'Some error'
          tradeServiceMock = { addTrade: jest.fn().mockRejectedValue(new Error(error)) } as unknown as TradeService
        })

        it('should dispatch bid failure action', () => {
          return expectSaga(bidSaga, bidService, tradeServiceMock)
            .provide([
              [select(getWallet), wallet],
              [call([bidUtils, 'createBidTrade'], asset, price, expiration, fingerprint), trade]
            ])
            .put(placeBidFailure(asset, price, expiration, error, fingerprint))
            .dispatch(placeBidRequest(asset, price, expiration, fingerprint))
            .run()
        })
      })
    })
  })

  describe('and the nft was reported as stolen', () => {
    beforeEach(() => {
      const [chainId, contractAddress, tokenId] = STOLEN_NFT_KEYS[0].split(':')
      asset = { tokenId, contractAddress, chainId: Number(chainId), vendor: VendorName.DECENTRALAND } as Asset
    })

    it('should dispatch bid failure action without creating the bid', () => {
      return expectSaga(bidSaga, bidService, tradeService)
        .provide([[select(getWallet), wallet]])
        .put(placeBidFailure(asset, price, expiration, STOLEN_NFT_BID_ERROR, fingerprint))
        .not.call.fn(bidUtils.createBidTrade)
        .not.call.fn(tradeService.addTrade)
        .dispatch(placeBidRequest(asset, price, expiration, fingerprint))
        .run()
    })
  })

  describe('and wallet is not available', () => {
    beforeEach(() => {
      asset = { tokenId: 'token-id', chainId: ChainId.ETHEREUM_SEPOLIA, vendor: VendorName.DECENTRALAND } as Asset
    })

    it('should dispatch bid failure action', () => {
      return expectSaga(bidSaga, bidService, tradeService)
        .provide([[select(getWallet), null]])
        .put(placeBidFailure(asset, price, expiration, "Can't place a bid without a wallet", fingerprint))
        .dispatch(placeBidRequest(asset, price, expiration, fingerprint))
        .run()
    })
  })
})

describe('when handling the accepting a bid action', () => {
  let wallet: Wallet
  let address: string
  beforeEach(() => {
    address = 'anAddress'
    wallet = { address } as Wallet
  })

  describe('and the bid is on an nft reported as stolen', () => {
    it('should dispatch the accept bid failure without accepting it', () => {
      const [chainId, contractAddress, tokenId] = STOLEN_NFT_KEYS[0].split(':')
      const bid = { contractAddress, tokenId, chainId: Number(chainId), tradeId: 'a-trade' } as Bid

      return expectSaga(bidSaga, bidService, tradeService)
        .provide([
          [getContext('history'), { location: { pathname: 'aPath' } }],
          [select(getNft, contractAddress, tokenId), null],
          [select(getWallet), wallet]
        ])
        .put(acceptBidFailure(bid, STOLEN_NFT_SELL_ERROR))
        .not.call.fn(tradeService.fetchTrade)
        .not.call.fn(tradeService.accept)
        .dispatch(acceptBidRequest(bid))
        .run({ silenceTimeout: true })
    })
  })

  describe('and the bid is on an Estate that wraps a LAND reported as stolen', () => {
    it('should dispatch the accept bid failure without accepting it', () => {
      const estate = {
        chainId: ChainId.ETHEREUM_MAINNET,
        contractAddress: '0x959e104e1a4db6317fa58f8295f586e1a978c297',
        tokenId: '6528',
        vendor: VendorName.DECENTRALAND,
        data: { estate: { size: 1, parcels: [{ x: -149, y: 22 }], description: null } }
      } as unknown as NFT
      const bid = { contractAddress: estate.contractAddress, tokenId: estate.tokenId, chainId: estate.chainId, tradeId: 'a-trade' } as Bid

      return expectSaga(bidSaga, bidService, tradeService)
        .provide([
          [getContext('history'), { location: { pathname: 'aPath' } }],
          [select(getNft, estate.contractAddress, estate.tokenId), estate],
          [select(getWallet), wallet]
        ])
        .put(acceptBidFailure(bid, STOLEN_NFT_SELL_ERROR))
        .not.call.fn(tradeService.fetchTrade)
        .not.call.fn(tradeService.accept)
        .dispatch(acceptBidRequest(bid))
        .run({ silenceTimeout: true })
    })
  })

  describe('and offchain bids are not enabled', () => {
    describe('and getting the contract fails', () => {
      it('should dispatch an action signaling the failure of the action handling', () => {
        const bid = {
          contractAddress: '0x123'
        } as Bid

        return expectSaga(bidSaga, bidService, tradeService)
          .provide([
            [getContext('history'), { location: { pathname: 'aPath' } }],
            [select(getWallet), wallet],
            [select(getContract, { address: bid.contractAddress }), undefined]
          ])
          .put(acceptBidFailure(bid, `Couldn't find a valid vendor for contract ${bid.contractAddress}`))
          .dispatch(acceptBidRequest(bid))
          .run({ silenceTimeout: true })
      })
    })

    describe("when the contract doesn't exist for the given vendor", () => {
      it('should dispatch an action signaling the failure of the action handling', () => {
        const contractAddress = 'anAddress'
        const contract = {
          vendor: 'someVendor' as VendorName,
          address: contractAddress
        }
        const error = `Couldn't find a valid vendor for contract ${contractAddress}`
        const bid = {
          contractAddress: contract.address
        } as Bid

        return expectSaga(bidSaga, bidService, tradeService)
          .provide([
            [getContext('history'), { location: { pathname: 'aPath' } }],
            [select(getContract, { address: bid.contractAddress }), contract],
            [select(getWallet), wallet],
            [call([VendorFactory, 'build'], contract.vendor), throwError(new Error(error))]
          ])
          .put(acceptBidFailure(bid, error))
          .dispatch(acceptBidRequest(bid))
          .run({ silenceTimeout: true })
      })
    })

    describe('when accepting a bid request fails', () => {
      it('should dispatch an action signaling the failure of the action handling', () => {
        const bid = {
          contractAddress: '0x123'
        } as Bid
        const error = { message: 'anError' }
        const contract = {
          vendor: VendorName.DECENTRALAND
        }
        const vendor = VendorFactory.build(contract.vendor)

        return expectSaga(bidSaga, bidService, tradeService)
          .provide([
            [getContext('history'), { location: { pathname: 'aPath' } }],
            [select(getContract, { address: bid.contractAddress }), contract],
            [call([VendorFactory, 'build'], contract.vendor), vendor],
            [select(getWallet), wallet],
            [call([vendor.bidService!, 'accept'], wallet, bid), Promise.reject(error)]
          ])
          .put(acceptBidFailure(bid, error.message))
          .dispatch(acceptBidRequest(bid))
          .run({ silenceTimeout: true })
      })
    })

    describe('and sending the transaction is successful', () => {
      let nft: NFT
      let contract: Contract
      let vendor: Vendor<VendorName.DECENTRALAND>
      let txHash: string
      let bid: Bid
      let address: string
      let wallet: Wallet
      beforeEach(() => {
        nft = {
          vendor: VendorName.DECENTRALAND,
          openRentalId: 'aRentalId',
          contractAddress: '0x123',
          tokenId: '1'
        } as NFT
        contract = {
          vendor: VendorName.DECENTRALAND
        } as Contract
        vendor = VendorFactory.build(contract.vendor!)
        txHash = 'someHash'
        bid = {
          contractAddress: '0x123',
          price: '1'
        } as Bid
        address = 'anAddress'
        wallet = { address } as Wallet
      })

      describe('and the transaction finishes', () => {
        describe('and it has an rental with status OPEN', () => {
          let rental: RentalListing
          beforeEach(() => {
            nft.openRentalId = 'aRentalId'
            rental = {
              id: nft.openRentalId,
              status: RentalStatus.OPEN
            } as RentalListing
          })
          it('should dispatch an action signaling the success of the action handling and cancel an existing rental listing', () => {
            return expectSaga(bidSaga, bidService, tradeService)
              .provide([
                [getContext('history'), { location: { pathname: locations.nft(nft.contractAddress, nft.tokenId) } }],
                [select(getContract, { address: bid.contractAddress }), contract],
                [call([VendorFactory, 'build'], contract.vendor!), vendor],
                [select(getWallet), wallet],
                [select(getNft, nft.contractAddress, nft.tokenId), nft],
                [select(getRentalById, nft.openRentalId!), rental],
                [call([vendor.bidService!, 'accept'], wallet, bid), Promise.resolve(txHash)],
                [call(waitForTx, txHash), Promise.resolve()],
                [call(waitUntilRentalChangesStatus, nft, RentalStatus.CANCELLED), Promise.resolve()]
              ])
              .put(acceptBidSuccess(bid))
              .put(acceptBidtransactionSubmitted(bid, txHash))
              .dispatch(acceptBidRequest(bid))
              .run({ silenceTimeout: true })
          })
        })

        describe('and it does not have a rental', () => {
          beforeEach(() => {
            nft.openRentalId = null
          })
          it('should dispatch an action signaling the success of the action handling', () => {
            return expectSaga(bidSaga, bidService, tradeService)
              .provide([
                [getContext('history'), { location: { pathname: locations.nft(nft.contractAddress, nft.tokenId) } }],
                [select(getContract, { address: bid.contractAddress }), contract],
                [call([VendorFactory, 'build'], contract.vendor!), vendor],
                [select(getWallet), wallet],
                [select(getNft, nft.contractAddress, nft.tokenId), nft],
                [call([vendor.bidService!, 'accept'], wallet, bid), Promise.resolve(txHash)],
                [call(waitForTx, txHash), Promise.resolve()]
              ])
              .put(acceptBidSuccess(bid))
              .put(acceptBidtransactionSubmitted(bid, txHash))
              .dispatch(acceptBidRequest(bid))
              .run({ silenceTimeout: true })
          })
        })
      })
      describe('and the transaction gets reverted', () => {
        it('should put the action to notify that the transaction was submitted and the claim LAND failure action with an error', () => {
          return expectSaga(bidSaga, bidService, tradeService)
            .provide([
              [getContext('history'), { location: { pathname: locations.nft(nft.contractAddress, nft.tokenId) } }],
              [select(getContract, { address: bid.contractAddress }), contract],
              [call([VendorFactory, 'build'], contract.vendor!), vendor],
              [select(getWallet), wallet],
              [select(getNft, nft.contractAddress, nft.tokenId), nft],
              [call([vendor.bidService!, 'accept'], wallet, bid), Promise.resolve(txHash)],
              [call(waitForTx, txHash), Promise.reject(new Error('anError'))]
            ])
            .put(acceptBidFailure(bid, 'anError'))
            .put(acceptBidtransactionSubmitted(bid, txHash))
            .dispatch(acceptBidRequest(bid))
            .run({ silenceTimeout: true })
        })
      })
    })
  })

  describe('and offchain bids are enabled', () => {
    let tradeServiceMock: jest.Mocked<TradeService>
    let bid: Bid

    describe('and getting the trade by id fails', () => {
      let error: string

      beforeEach(() => {
        error = 'Some error'
        bid = {
          contractAddress: '0x123',
          tradeId: 'atrade-id'
        } as Bid
        tradeServiceMock = { fetchTrade: jest.fn().mockRejectedValue(new Error(error)) } as unknown as jest.Mocked<TradeService>
      })

      it('should dispatch an action signaling the failure of the action handling', () => {
        return expectSaga(bidSaga, bidService, tradeServiceMock)
          .provide([
            [getContext('history'), { location: { pathname: 'aPath' } }],
            [select(getWallet), wallet]
          ])
          .put(acceptBidFailure(bid, error))
          .dispatch(acceptBidRequest(bid))
          .run({ silenceTimeout: true })
      })
    })

    describe('and the trade was fetched', () => {
      const bidder = '0x00000000000000000000000000000000000000Bb'
      const nftAddress = '0x00000000000000000000000000000000000000C1'
      let trade: Trade
      let txHash: string

      beforeEach(() => {
        bid = {
          contractAddress: nftAddress,
          tokenId: '1',
          bidder,
          chainId: ChainId.ETHEREUM_SEPOLIA,
          network: Network.ETHEREUM,
          tradeId: 'atrade-id',
          price: '123'
        } as Bid

        trade = {
          contract: getTransactionContract(TransactionContractName.OffChainMarketplaceV2, ChainId.ETHEREUM_SEPOLIA).address,
          id: 'atrade-id',
          signer: bidder.toLowerCase(),
          signature: '0x123123',
          type: TradeType.BID,
          network: Network.ETHEREUM,
          chainId: ChainId.ETHEREUM_SEPOLIA,
          createdAt: Date.now(),
          checks: {
            expiration: Date.now() + 100000000000,
            effective: Date.now(),
            uses: 1,
            salt: '',
            allowedRoot: '0x',
            contractSignatureIndex: 0,
            externalChecks: [],
            signerSignatureIndex: 0
          },
          sent: [
            {
              assetType: TradeAssetType.ERC20,
              contractAddress: getTransactionContract(TransactionContractName.MANAToken, ChainId.ETHEREUM_SEPOLIA).address,
              amount: '123',
              extra: ''
            }
          ],
          received: [
            {
              assetType: TradeAssetType.ERC721,
              contractAddress: nftAddress.toLowerCase(),
              tokenId: '1',
              extra: '',
              beneficiary: bidder
            }
          ]
        }

        txHash = '0x12312412'

        tradeServiceMock = {
          fetchTrade: jest.fn().mockImplementation(() => Promise.resolve(trade)),
          accept: jest.fn().mockResolvedValue(txHash)
        } as unknown as jest.Mocked<TradeService>
      })

      describe('and the trade is the one behind the bid', () => {
        it('should dispatch an action signaling the success of the action handling', () => {
          return expectSaga(bidSaga, bidService, tradeServiceMock)
            .provide([
              [getContext('history'), { location: { pathname: 'aPath' } }],
              [select(getNft, bid.contractAddress, '1'), null],
              [select(getWallet), wallet],
              [call(waitForTx, txHash), Promise.resolve()]
            ])
            .put(acceptBidSuccess(bid))
            .dispatch(acceptBidRequest(bid))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(tradeServiceMock.accept).toHaveBeenCalledWith(trade, wallet.address)
            })
        })
      })

      describe('and the bid is for an item and the trade is the one behind it', () => {
        beforeEach(() => {
          bid = {
            contractAddress: nftAddress,
            itemId: '7',
            bidder,
            chainId: ChainId.ETHEREUM_SEPOLIA,
            network: Network.ETHEREUM,
            tradeId: 'atrade-id',
            price: '123'
          } as Bid
          trade = {
            ...trade,
            received: [
              { assetType: TradeAssetType.COLLECTION_ITEM, contractAddress: nftAddress, itemId: '7', extra: '', beneficiary: bidder }
            ]
          }
        })

        it('should dispatch an action signaling the success of the action handling', () => {
          return expectSaga(bidSaga, bidService, tradeServiceMock)
            .provide([
              [getContext('history'), { location: { pathname: 'aPath' } }],
              [select(getWallet), wallet],
              [call(waitForTx, txHash), Promise.resolve()]
            ])
            .put(acceptBidSuccess(bid))
            .dispatch(acceptBidRequest(bid))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(tradeServiceMock.accept).toHaveBeenCalledWith(trade, wallet.address)
            })
        })
      })

      describe.each<[string, (trade: Trade) => Trade]>([
        ['pays another price', t => ({ ...t, sent: [{ ...t.sent[0], amount: '1' }] }) as Trade],
        ['pays in another token', t => ({ ...t, sent: [{ ...t.sent[0], contractAddress: '0x00000000000000000000000000000000000000C3' }] })],
        ['pays a price pegged to USD', t => ({ ...t, sent: [{ ...t.sent[0], assetType: TradeAssetType.USD_PEGGED_MANA }] }) as Trade],
        ['asks for another token', t => ({ ...t, received: [{ ...t.received[0], tokenId: '2' }] }) as Trade],
        [
          'asks for a token of another contract',
          t => ({ ...t, received: [{ ...t.received[0], contractAddress: '0x00000000000000000000000000000000000000C2' }] })
        ],
        ['was signed by another address', t => ({ ...t, signer: '0x00000000000000000000000000000000000000Dd' })],
        ['belongs to another chain', t => ({ ...t, chainId: ChainId.MATIC_AMOY })],
        ['asks for a second asset', t => ({ ...t, received: [...t.received, { ...t.received[0], tokenId: '2' }] }) as Trade],
        ['pays with a second asset', t => ({ ...t, sent: [...t.sent, { ...t.sent[0] }] })],
        ['settles on a contract that is not a marketplace', t => ({ ...t, contract: '0x00000000000000000000000000000000000000C4' })],
        [
          'settles on the marketplace of another chain',
          t => ({
            ...t,
            contract: getTransactionContract(TransactionContractName.OffChainMarketplaceV2, ChainId.MATIC_MAINNET).address
          })
        ],
        ['has no contract', t => ({ ...t, contract: undefined }) as unknown as Trade]
      ])('and the trade %s', (_description, change) => {
        beforeEach(() => {
          trade = change(trade)
        })

        it('should dispatch an action signaling the failure without accepting the trade', () => {
          return expectSaga(bidSaga, bidService, tradeServiceMock)
            .provide([
              [getContext('history'), { location: { pathname: 'aPath' } }],
              [select(getNft, bid.contractAddress, '1'), null],
              [select(getWallet), wallet]
            ])
            .put(acceptBidFailure(bid, BID_CHANGED_ERROR))
            .dispatch(acceptBidRequest(bid))
            .run({ silenceTimeout: true })
            .then(() => {
              expect(tradeServiceMock.accept).not.toHaveBeenCalled()
            })
        })
      })
    })
  })
})

describe('when handling the fetching of bids by asset', () => {
  let asset: Asset
  let bids: Bid[]
  let bidServiceMock: jest.Mocked<BidService>

  beforeEach(() => {
    asset = { tokenId: 'token-id' } as Asset
    bids = [{ id: '1', bidAddress: '0x123' } as Bid]
    bidServiceMock = { fetchBids: jest.fn().mockResolvedValue({ results: bids }) } as unknown as jest.Mocked<BidService>
  })

  describe('and offchain bids are enabled', () => {
    describe('and the fetching of bids by asset is successful', () => {
      beforeEach(() => {
        bidServiceMock = { fetchBids: jest.fn().mockResolvedValue({ results: bids }) } as unknown as jest.Mocked<BidService>
      })

      it('should dispatch an action signaling the success of the action handling', () => {
        return expectSaga(bidSaga, bidServiceMock, tradeService)
          .put(fetchBidsByAssetSuccess(asset, bids))
          .dispatch(fetchBidsByAssetRequest(asset))
          .run()
      })
    })

    describe('and the fetching of bids by asset fails', () => {
      let error: Error

      beforeEach(() => {
        error = new Error('Some error')
        bidServiceMock = { fetchBids: jest.fn().mockRejectedValue(error) } as unknown as jest.Mocked<BidService>
      })

      it('should dispatch an action signaling the failure of the action handling', () => {
        return expectSaga(bidSaga, bidServiceMock, tradeService)
          .put(fetchBidsByAssetFailure(asset, error.message))
          .dispatch(fetchBidsByAssetRequest(asset))
          .run()
      })
    })
  })
})
describe('when handling the cancellation of a bid action', () => {
  let wallet: Wallet
  let address: string
  beforeEach(() => {
    address = 'anAddress'
    wallet = { address } as Wallet
  })

  describe('and offchain bids are not enabled', () => {
    describe('and getting the contract fails', () => {
      it('should dispatch an action signaling the failure of the action handling', () => {
        const bid = {
          contractAddress: '0x123'
        } as Bid

        return expectSaga(bidSaga, bidService, tradeService)
          .provide([
            [select(getWallet), wallet],
            [select(getContract, { address: bid.contractAddress }), { address: bid.contractAddress }]
          ])
          .put(cancelBidFailure(bid, `Couldn't find a valid vendor for contract ${bid.contractAddress}`))
          .dispatch(cancelBidRequest(bid))
          .run({ silenceTimeout: true })
      })
    })

    describe("when the contract doesn't exist for the given vendor", () => {
      it('should dispatch an action signaling the failure of the action handling', () => {
        const contractAddress = 'anAddress'
        const contract = {
          vendor: 'someVendor' as VendorName,
          address: contractAddress
        }
        const error = `Invalid vendor "${contract.vendor}"`
        const bid = {
          contractAddress: contract.address
        } as Bid

        return expectSaga(bidSaga, bidService, tradeService)
          .provide([
            [select(getContract, { address: bid.contractAddress }), contract],
            [select(getWallet), wallet],
            [call([VendorFactory, 'build'], contract.vendor), throwError(new Error(error))]
          ])
          .put(cancelBidFailure(bid, error))
          .dispatch(cancelBidRequest(bid))
          .run({ silenceTimeout: true })
      })
    })

    describe('when canceling the bid request fails', () => {
      it('should dispatch an action signaling the failure of the action handling', () => {
        const bid = {
          contractAddress: '0x123'
        } as Bid
        const error = { message: 'anError' }
        const contract = {
          vendor: VendorName.DECENTRALAND
        }
        const vendor = VendorFactory.build(contract.vendor)

        return expectSaga(bidSaga, bidService, tradeService)
          .provide([
            [select(getContract, { address: bid.contractAddress }), contract],
            [call([VendorFactory, 'build'], contract.vendor), vendor],
            [select(getWallet), wallet],
            [call([vendor.bidService!, 'cancel'], wallet, bid), Promise.reject(error)]
          ])
          .put(cancelBidFailure(bid, error.message))
          .dispatch(cancelBidRequest(bid))
          .run({ silenceTimeout: true })
      })
    })

    describe('and sending the transaction is successful', () => {
      let nft: NFT
      let contract: Contract
      let vendor: Vendor<VendorName.DECENTRALAND>
      let txHash: string
      let bid: Bid
      let address: string
      let wallet: Wallet
      beforeEach(() => {
        nft = {
          vendor: VendorName.DECENTRALAND,
          openRentalId: 'aRentalId'
        } as NFT
        contract = {
          vendor: VendorName.DECENTRALAND
        } as Contract
        vendor = VendorFactory.build(contract.vendor!)
        txHash = 'someHash'
        bid = {
          contractAddress: '0x123',
          price: '1'
        } as Bid
        address = 'anAddress'
        wallet = { address } as Wallet
      })

      describe('and the transaction finishes successfully', () => {
        it('should dispatch an action signaling the success of the action handling', () => {
          return expectSaga(bidSaga, bidService, tradeService)
            .provide([
              [select(getContract, { address: bid.contractAddress }), contract],
              [call([VendorFactory, 'build'], contract.vendor!), vendor],
              [select(getWallet), wallet],
              [select(getNft, nft.contractAddress, nft.tokenId), nft],
              [call([vendor.bidService!, 'cancel'], wallet, bid), Promise.resolve(txHash)],
              [call(waitForTx, txHash), Promise.resolve()]
            ])
            .put(cancelBidSuccess(bid, txHash))
            .dispatch(cancelBidRequest(bid))
            .run({ silenceTimeout: true })
        })
      })
    })
  })

  describe('and offchain bids are enabled', () => {
    let tradeServiceMock: jest.Mocked<TradeService>
    let bid: Bid

    describe('and getting the trade by id fails', () => {
      let error: string

      beforeEach(() => {
        error = 'Some error'
        bid = {
          contractAddress: '0x123',
          tradeId: 'atrade-id'
        } as Bid
        tradeServiceMock = { fetchTrade: jest.fn().mockRejectedValue(new Error(error)) } as unknown as jest.Mocked<TradeService>
      })

      it('should dispatch an action signaling the failure of the action handling', () => {
        return expectSaga(bidSaga, bidService, tradeServiceMock)
          .provide([
            [getContext('history'), { location: { pathname: 'aPath' } }],
            [select(getWallet), wallet]
          ])
          .put(acceptBidFailure(bid, error))
          .dispatch(acceptBidRequest(bid))
          .run({ silenceTimeout: true })
      })
    })

    describe('and the trade cancel transaction was sent successfully', () => {
      let trade: Trade
      let txHash: string

      beforeEach(() => {
        trade = {
          contract: getTransactionContract(TransactionContractName.OffChainMarketplaceV2, ChainId.ETHEREUM_SEPOLIA).address,
          id: 'atrade-id',
          signer: '0x123',
          signature: '0x123123',
          type: TradeType.BID,
          network: Network.ETHEREUM,
          chainId: ChainId.ETHEREUM_SEPOLIA,
          createdAt: Date.now(),
          checks: {
            expiration: Date.now() + 100000000000,
            effective: Date.now(),
            uses: 1,
            salt: '',
            allowedRoot: '0x',
            contractSignatureIndex: 0,
            externalChecks: [],
            signerSignatureIndex: 0
          },
          sent: [
            {
              assetType: TradeAssetType.ERC20,
              contractAddress: '0x1231',
              amount: '2',
              extra: ''
            }
          ],
          received: [
            {
              assetType: TradeAssetType.ERC721,
              contractAddress: '0x12321',
              tokenId: '1',
              extra: '',
              beneficiary: '0x123'
            }
          ]
        }

        bid = {
          contractAddress: '0x123',
          tradeId: 'atrade-id',
          price: '123'
        } as Bid

        txHash = '0x12312412'

        tradeServiceMock = {
          fetchTrade: jest.fn().mockResolvedValue(trade),
          cancel: jest.fn().mockResolvedValue(txHash)
        } as unknown as jest.Mocked<TradeService>
      })

      it('should dispatch an action signaling the success of the action handling', () => {
        return expectSaga(bidSaga, bidService, tradeServiceMock)
          .provide([
            [select(getWallet), wallet],
            [call(waitForTx, txHash), Promise.resolve()]
          ])
          .put(cancelBidSuccess(bid, txHash))
          .dispatch(cancelBidRequest(bid))
          .run({ silenceTimeout: true })
      })
    })
  })
})

import { call, getContext, select, take } from 'redux-saga/effects'
import { expectSaga } from 'redux-saga-test-plan'
import * as matchers from 'redux-saga-test-plan/matchers'
import { throwError } from 'redux-saga-test-plan/providers'
import { v4 as uuidv4 } from 'uuid'
import { ChainId, NFTCategory, Network, Order, RentalListing, RentalStatus, Trade, TradeAssetType } from '@dcl/schemas'
import { CreditsService } from 'decentraland-dapps/dist/lib/credits'
import { pollCreditsBalanceRequest } from 'decentraland-dapps/dist/modules/credits/actions'
import { getCredits } from 'decentraland-dapps/dist/modules/credits/selectors'
import { CreditsResponse } from 'decentraland-dapps/dist/modules/credits/types'
import { setPurchase } from 'decentraland-dapps/dist/modules/gateway/actions'
import { TradeType } from 'decentraland-dapps/dist/modules/gateway/transak/types'
import { ManaPurchase, NFTPurchase, PurchaseStatus } from 'decentraland-dapps/dist/modules/gateway/types'
import { closeModal, openModal } from 'decentraland-dapps/dist/modules/modal/actions'
import { TradeService } from 'decentraland-dapps/dist/modules/trades/TradeService'
import { waitForTx } from 'decentraland-dapps/dist/modules/transaction/utils'
import { ProviderType, Wallet } from 'decentraland-dapps/dist/modules/wallet/types'
import { ContractName, ErrorCode, getContract } from 'decentraland-transactions'
import { NetworkGatewayType } from 'decentraland-ui'
import { API_SIGNER } from '../../lib/api'
import { STOLEN_NFT_BUY_ERROR, STOLEN_NFT_KEYS } from '../../lib/stolenNfts'
import { LISTING_CHANGED_ERROR } from '../../utils/reviewedTrade'
import { buyAssetWithCard, BUY_NFTS_WITH_CARD_EXPLANATION_POPUP_KEY } from '../asset/utils'
import { getIsCreditsEnabled, getIsOffchainPublicNFTOrdersEnabled } from '../features/selectors'
import { waitForFeatureFlagsToBeLoaded } from '../features/utils'
import { fetchNFTRequest, FETCH_NFT_FAILURE } from '../nft/actions'
import { getData as getNFTs } from '../nft/selectors'
import { NFT } from '../nft/types'
import { getNFT } from '../nft/utils'
import { getRentalById } from '../rental/selectors'
import { waitUntilRentalChangesStatus } from '../rental/utils'
import { resolveCheckoutPriceInMana } from '../trade/checkoutPrice'
import { openTransak } from '../transak/actions'
import { VendorName } from '../vendor'
import { MARKETPLACE_SERVER_URL } from '../vendor/decentraland'
import { Vendor, VendorFactory } from '../vendor/VendorFactory'
import { getWallet } from '../wallet/selectors'
import {
  cancelOrderRequest,
  cancelOrderFailure,
  createOrderSuccess,
  createOrderFailure,
  createOrderRequest,
  executeOrderFailure,
  executeOrderRequest,
  executeOrderSuccess,
  executeOrderTransactionSubmitted,
  executeOrderWithCardFailure,
  executeOrderWithCardRequest,
  executeOrderWithCardSuccess
} from './actions'
import { canListingContractTransfer, LISTING_UNAVAILABLE_ERROR } from './listingApproval'
import { assertNoOnChainListing } from './onChainListing'
import { orderSaga } from './sagas'
import { createPublicNFTOrderTrade } from './utils'

// Reads approvals on chain. Every test sees a deliverable listing unless it provides otherwise.
jest.mock('./listingApproval', () => ({
  ...jest.requireActual<typeof import('./listingApproval')>('./listingApproval'),
  canListingContractTransfer: () => Promise.resolve(true)
}))

let nft: NFT
let order: Order
let fingerprint: string
let txHash: string
let wallet: Wallet
let manaPurchase: ManaPurchase
let nftPurchase: NFTPurchase
let contractAddress: string
let tokenId: string
let tradeService: TradeService

beforeEach(() => {
  contractAddress = 'contractAddress'
  tokenId = 'anId'

  nft = {
    name: 'aName',
    contractAddress: 'aContractAddress',
    tokenId: 'aTokenId',
    openRentalId: null,
    vendor: VendorName.DECENTRALAND,
    chainId: ChainId.MATIC_MAINNET
  } as NFT
  order = {
    contractAddress: 'aContractAddress',
    tokenId: 'aTokenId',
    price: '100000000000'
  } as Order
  fingerprint = 'aFingerprint'
  txHash = '0x9fc518261399c1bd236997706347f8b117a061cef5518073b1c3eefd5efbff84'
  wallet = {
    address: 'anAddress',
    networks: {
      [Network.ETHEREUM]: { mana: 1, chainId: ChainId.ETHEREUM_GOERLI },
      [Network.MATIC]: { mana: 1, chainId: ChainId.MATIC_MAINNET }
    },
    network: Network.ETHEREUM,
    chainId: ChainId.ETHEREUM_GOERLI,
    providerType: ProviderType.NETWORK
  }
  manaPurchase = {
    address: 'anAddress',
    id: 'anId',
    network: Network.ETHEREUM,
    timestamp: 1671028355396,
    status: PurchaseStatus.PENDING,
    gateway: NetworkGatewayType.TRANSAK,
    txHash,
    paymentMethod: 'paymentMethod',
    amount: 10
  }
  nftPurchase = {
    ...manaPurchase,
    nft: {
      contractAddress,
      tokenId,
      itemId: undefined,
      tradeType: TradeType.SECONDARY,
      cryptoAmount: 10
    }
  }

  tradeService = new TradeService(API_SIGNER, MARKETPLACE_SERVER_URL, () => undefined)
})

describe('when handling the execute order request action', () => {
  describe('and the nft was reported as stolen', () => {
    beforeEach(() => {
      const [chainId, stolenContractAddress, stolenTokenId] = STOLEN_NFT_KEYS[0].split(':')
      nft = { ...nft, chainId: Number(chainId), contractAddress: stolenContractAddress, tokenId: stolenTokenId }
      order = { ...order, contractAddress: stolenContractAddress, tokenId: stolenTokenId }
    })

    it('should put the execute order failure without trying to buy it', () => {
      return expectSaga(orderSaga, tradeService)
        .put(executeOrderFailure(order, nft, STOLEN_NFT_BUY_ERROR))
        .not.call.fn(waitForFeatureFlagsToBeLoaded)
        .not.call.fn(tradeService.accept)
        .dispatch(executeOrderRequest(order, nft, fingerprint))
        .run({ silenceTimeout: true })
    })
  })

  describe("and the nft doesn't have the same contract address as the order", () => {
    beforeEach(() => {
      order.contractAddress = 'anotherContractAddress'
    })

    it("should put the execute order failure with an error message saying that the order doesn't match the NFT", () => {
      return expectSaga(orderSaga, tradeService)
        .provide([
          [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
          [select(getIsOffchainPublicNFTOrdersEnabled), false]
        ])
        .put(executeOrderFailure(order, nft, 'The order does not match the NFT'))
        .dispatch(executeOrderRequest(order, nft, fingerprint))
        .run({ silenceTimeout: true })
    })
  })

  describe("and the nft doesn't have the same token id as the order", () => {
    beforeEach(() => {
      order.tokenId = 'anotherTokenId'
    })

    it("should put the execute order failure with the an error message saying that the order doesn't match the NFT", () => {
      return expectSaga(orderSaga, tradeService)
        .put(executeOrderFailure(order, nft, 'The order does not match the NFT'))
        .dispatch(executeOrderRequest(order, nft, fingerprint))
        .run({ silenceTimeout: true })
    })
  })

  describe('when executing an order with a trade using credits', () => {
    let trade: Trade
    let mockCredits: CreditsResponse

    beforeEach(() => {
      nft = { ...nft, tokenId: '123' }
      order = {
        ...order,
        tokenId: '123',
        owner: '0x00000000000000000000000000000000000000aa',
        chainId: ChainId.ETHEREUM_SEPOLIA,
        tradeId: uuidv4()
      }

      mockCredits = {
        totalCredits: 200000000000,
        credits: [
          {
            id: '1',
            amount: '200000000000',
            availableAmount: '200000000000',
            contract: '0x123',
            expiresAt: '1000',
            season: 1,
            signature: '123',
            timestamp: '1000',
            userAddress: wallet.address
          }
        ]
      }

      trade = {
        contract: getContract(ContractName.OffChainMarketplaceV2, ChainId.ETHEREUM_SEPOLIA).address,
        id: order.tradeId!,
        createdAt: Date.now(),
        signer: order.owner,
        signature: '0x324234',
        type: 'public_nft_order',
        network: Network.ETHEREUM,
        chainId: ChainId.ETHEREUM_SEPOLIA,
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
        sent: [{ assetType: TradeAssetType.ERC721, contractAddress: order.contractAddress, tokenId: order.tokenId, extra: '' }],
        received: [
          {
            assetType: TradeAssetType.ERC20,
            contractAddress: getContract(ContractName.MANAToken, ChainId.ETHEREUM_SEPOLIA).address,
            amount: order.price,
            extra: '',
            beneficiary: order.owner
          }
        ]
      } as Trade
    })

    describe('and credits are enabled and available', () => {
      describe('and the listing is priced in USD', () => {
        let manaWei: string

        beforeEach(() => {
          // What the marketplace converts the listing to at accept time, which is what leaves the balance.
          // Above the listed price and still inside the credits balance, so the assertion is about the
          // amount and not about the clamp below.
          manaWei = ((BigInt(order.price) * 3n) / 2n).toString()
        })

        it('should poll for the balance the converted amount leaves, not the listed one', () => {
          return expectSaga(orderSaga, tradeService)
            .provide([
              [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
              [select(getIsOffchainPublicNFTOrdersEnabled), true],
              [select(getWallet), wallet],
              [select(getIsCreditsEnabled), true],
              [select(getCredits, wallet.address), mockCredits],
              [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
              [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei, isUSDPegged: true }],
              [matchers.call.fn(CreditsService.prototype.useCreditsMarketplace), Promise.resolve(txHash)]
            ])
            .put(pollCreditsBalanceRequest(wallet.address, BigInt(mockCredits.totalCredits) - BigInt(manaWei)))
            .dispatch(executeOrderRequest(order, nft, fingerprint, false, true))
            .run({ silenceTimeout: true })
        })
      })

      describe('and resolving the price fails after the transaction was submitted', () => {
        it('should still report the purchase as submitted, since the poll is best effort', () => {
          return expectSaga(orderSaga, tradeService)
            .provide([
              [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
              [select(getIsOffchainPublicNFTOrdersEnabled), true],
              [select(getWallet), wallet],
              [select(getIsCreditsEnabled), true],
              [select(getCredits, wallet.address), mockCredits],
              [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
              [matchers.call.fn(resolveCheckoutPriceInMana), Promise.reject(new Error('oracle unreachable'))],
              [matchers.call.fn(CreditsService.prototype.useCreditsMarketplace), Promise.resolve(txHash)]
            ])
            .put(executeOrderTransactionSubmitted(order, nft, txHash))
            .put(executeOrderSuccess(txHash, nft))
            .dispatch(executeOrderRequest(order, nft, fingerprint, false, true))
            .run({ silenceTimeout: true })
        })
      })

      describe('and the credits do not cover the price', () => {
        it('should poll for an empty balance rather than a negative one', () => {
          return expectSaga(orderSaga, tradeService)
            .provide([
              [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
              [select(getIsOffchainPublicNFTOrdersEnabled), true],
              [select(getWallet), wallet],
              [select(getIsCreditsEnabled), true],
              [select(getCredits, wallet.address), mockCredits],
              [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
              [
                matchers.call.fn(resolveCheckoutPriceInMana),
                { manaWei: (BigInt(mockCredits.totalCredits) * 2n).toString(), isUSDPegged: true }
              ],
              [matchers.call.fn(CreditsService.prototype.useCreditsMarketplace), Promise.resolve(txHash)]
            ])
            .put(pollCreditsBalanceRequest(wallet.address, 0n))
            .dispatch(executeOrderRequest(order, nft, fingerprint, false, true))
            .run({ silenceTimeout: true })
        })
      })

      describe('and the price cannot be resolved', () => {
        it('should not poll a balance it cannot know', () => {
          return expectSaga(orderSaga, tradeService)
            .provide([
              [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
              [select(getIsOffchainPublicNFTOrdersEnabled), true],
              [select(getWallet), wallet],
              [select(getIsCreditsEnabled), true],
              [select(getCredits, wallet.address), mockCredits],
              [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
              [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei: null, isUSDPegged: true }],
              [matchers.call.fn(CreditsService.prototype.useCreditsMarketplace), Promise.resolve(txHash)]
            ])
            .not.put.actionType(pollCreditsBalanceRequest(wallet.address, 0n).type)
            .dispatch(executeOrderRequest(order, nft, fingerprint, false, true))
            .run({ silenceTimeout: true })
        })
      })

      it('should execute the order with credits and poll the credits balance', () => {
        return expectSaga(orderSaga, tradeService)
          .provide([
            [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
            [select(getIsOffchainPublicNFTOrdersEnabled), true],
            [select(getWallet), wallet],
            [select(getIsCreditsEnabled), true],
            [select(getCredits, wallet.address), mockCredits],
            [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
            [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei: order.price, isUSDPegged: false }],
            [matchers.call.fn(CreditsService.prototype.useCreditsMarketplace), Promise.resolve(txHash)]
          ])
          .put(executeOrderTransactionSubmitted(order, nft, txHash))
          .put(executeOrderSuccess(txHash, nft))
          .put(pollCreditsBalanceRequest(wallet.address, BigInt(mockCredits.totalCredits) - BigInt(order.price)))
          .dispatch(executeOrderRequest(order, nft, fingerprint, false, true))
          .run({ silenceTimeout: true })
      })
    })

    describe('and credits are not enabled', () => {
      it('should fail with an error message saying that credits are not enabled', () => {
        return expectSaga(orderSaga, tradeService)
          .provide([
            [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
            [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
            [select(getIsOffchainPublicNFTOrdersEnabled), true],
            [select(getWallet), wallet],
            [select(getIsCreditsEnabled), false]
          ])
          .put(executeOrderFailure(order, nft, 'Credits are not enabled', undefined, false))
          .dispatch(executeOrderRequest(order, nft, fingerprint, false, true))
          .run({ silenceTimeout: true })
      })
    })

    describe('and no credits are available', () => {
      it('should fail with an error message saying that no credits are available', () => {
        return expectSaga(orderSaga, tradeService)
          .provide([
            [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
            [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
            [select(getIsOffchainPublicNFTOrdersEnabled), true],
            [select(getWallet), wallet],
            [select(getIsCreditsEnabled), true],
            [select(getCredits, wallet.address), undefined]
          ])
          .put(executeOrderFailure(order, nft, 'No credits available', undefined, false))
          .dispatch(executeOrderRequest(order, nft, fingerprint, false, true))
          .run({ silenceTimeout: true })
      })
    })
  })

  describe('when executing an order with the legacy marketplace using credits', () => {
    let vendor: Vendor<VendorName>
    let mockCredits: CreditsResponse

    beforeEach(() => {
      vendor = VendorFactory.build(nft.vendor, undefined)

      mockCredits = {
        totalCredits: 200000000000,
        credits: [
          {
            id: '1',
            amount: '200000000000',
            availableAmount: '200000000000',
            contract: '0x123',
            expiresAt: '1000',
            season: 1,
            signature: '123',
            timestamp: '1000',
            userAddress: wallet.address
          }
        ]
      }
    })

    describe('and credits are enabled and available', () => {
      it('should execute the order with credits and poll the credits balance', () => {
        return expectSaga(orderSaga, tradeService)
          .provide([
            [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
            [select(getIsOffchainPublicNFTOrdersEnabled), false],
            [select(getWallet), wallet],
            [select(getIsCreditsEnabled), true],
            [select(getCredits, wallet.address), mockCredits],
            [call([VendorFactory, 'build'], nft.vendor, undefined), vendor],
            [matchers.call.fn(resolveCheckoutPriceInMana), { manaWei: order.price, isUSDPegged: false }],
            [matchers.call.fn(CreditsService.prototype.useCreditsLegacyMarketplace), Promise.resolve(txHash)]
          ])
          .put(executeOrderTransactionSubmitted(order, nft, txHash))
          .put(executeOrderSuccess(txHash, nft))
          .put(pollCreditsBalanceRequest(wallet.address, BigInt(mockCredits.totalCredits) - BigInt(order.price)))
          .dispatch(executeOrderRequest(order, nft, fingerprint, false, true))
          .run({ silenceTimeout: true })
      })
    })

    describe('and credits are not enabled', () => {
      it('should fail with an error message saying that credits are not enabled', () => {
        return expectSaga(orderSaga, tradeService)
          .provide([
            [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
            [select(getIsOffchainPublicNFTOrdersEnabled), false],
            [select(getWallet), wallet],
            [select(getIsCreditsEnabled), false],
            [call([VendorFactory, 'build'], nft.vendor, undefined), vendor]
          ])
          .put(executeOrderFailure(order, nft, 'Credits are not enabled', undefined, false))
          .dispatch(executeOrderRequest(order, nft, fingerprint, false, true))
          .run({ silenceTimeout: true })
      })
    })

    describe('and no credits are available', () => {
      it('should fail with an error message saying that no credits are available', () => {
        return expectSaga(orderSaga, tradeService)
          .provide([
            [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
            [select(getIsOffchainPublicNFTOrdersEnabled), false],
            [select(getWallet), wallet],
            [select(getIsCreditsEnabled), true],
            [select(getCredits, wallet.address), undefined],
            [call([VendorFactory, 'build'], nft.vendor, undefined), vendor]
          ])
          .put(executeOrderFailure(order, nft, 'No credits available', undefined, false))
          .dispatch(executeOrderRequest(order, nft, fingerprint, false, true))
          .run({ silenceTimeout: true })
      })
    })

    describe('and credits amount is zero', () => {
      it('should fail with an error message saying that no credits are available', () => {
        return expectSaga(orderSaga, tradeService)
          .provide([
            [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
            [select(getIsOffchainPublicNFTOrdersEnabled), false],
            [select(getWallet), wallet],
            [select(getIsCreditsEnabled), true],
            [select(getCredits, wallet.address), { ...mockCredits, totalCredits: 0 }],
            [call([VendorFactory, 'build'], nft.vendor, undefined), vendor]
          ])
          .put(executeOrderFailure(order, nft, 'No credits available', undefined, false))
          .dispatch(executeOrderRequest(order, nft, fingerprint, false, true))
          .run({ silenceTimeout: true })
      })
    })
  })

  describe('and the seller no longer lets the legacy marketplace transfer the NFT', () => {
    let vendor: Vendor<VendorName>

    beforeEach(() => {
      vendor = VendorFactory.build(nft.vendor, undefined)
    })

    it('should put the execute order failure without executing the order', () => {
      return expectSaga(orderSaga, tradeService)
        .provide([
          [select(getIsOffchainPublicNFTOrdersEnabled), false],
          [select(getIsCreditsEnabled), false],
          [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
          [select(getWallet), wallet],
          [call([VendorFactory, 'build'], nft.vendor, undefined), vendor],
          [matchers.call.fn(canListingContractTransfer), false]
        ])
        .not.call.fn(vendor.orderService.execute)
        .put(executeOrderFailure(order, nft, LISTING_UNAVAILABLE_ERROR))
        .dispatch(executeOrderRequest(order, nft, fingerprint))
        .run({ silenceTimeout: true })
    })
  })

  describe('and the order execution fails', () => {
    let vendor: Vendor<VendorName>
    let error: Error & { code?: ErrorCode }
    let errorMessage: string

    beforeEach(() => {
      vendor = VendorFactory.build(nft.vendor, undefined)
      errorMessage = 'The execution was reverted'
      error = new Error(errorMessage)
      error.code = ErrorCode.SALE_PRICE_TOO_LOW
    })

    it('should put the execute order failure with the error message and the error code', () => {
      return expectSaga(orderSaga, tradeService)
        .provide([
          [select(getIsOffchainPublicNFTOrdersEnabled), false],
          [select(getIsCreditsEnabled), false],
          [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
          [select(getWallet), wallet],
          [call([VendorFactory, 'build'], nft.vendor, undefined), vendor],
          [call([vendor.orderService, 'execute'], wallet, nft, order, fingerprint), throwError(error)]
        ])
        .put(executeOrderFailure(order, nft, errorMessage, ErrorCode.SALE_PRICE_TOO_LOW))
        .dispatch(executeOrderRequest(order, nft, fingerprint))
        .run({ silenceTimeout: true })
    })
  })

  describe('and the order execution is successful', () => {
    let txHash: string
    let vendor: Vendor<VendorName>
    let rentalListing: RentalListing

    beforeEach(() => {
      txHash = 'aTxHash'
      vendor = VendorFactory.build(nft.vendor)
    })

    describe('and the NFT has a rental', () => {
      beforeEach(() => {
        nft.openRentalId = 'anOpenRentalId'
        rentalListing = {
          id: 'anOpenRentalId',
          status: RentalStatus.CANCELLED
        } as RentalListing
      })

      it('should wait for the transaction to be completed and the rental to change its status to cancelled and put the success action', () => {
        return expectSaga(orderSaga, tradeService)
          .provide([
            [select(getWallet), wallet],
            [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
            [select(getIsOffchainPublicNFTOrdersEnabled), false],
            [select(getIsCreditsEnabled), false],
            [call([VendorFactory, 'build'], nft.vendor, undefined), vendor],
            [select(getRentalById, nft.openRentalId!), rentalListing],
            [call(waitUntilRentalChangesStatus, nft, RentalStatus.CANCELLED), Promise.resolve()],
            [call([vendor.orderService, 'execute'], wallet, nft, order, fingerprint), Promise.resolve(txHash)],
            [call(waitForTx, txHash), Promise.resolve()]
          ])
          .put(executeOrderTransactionSubmitted(order, nft, txHash))
          .put(executeOrderSuccess(txHash, nft))
          .dispatch(executeOrderRequest(order, nft, fingerprint))
          .run({ silenceTimeout: true })
      })
    })

    describe("and the NFT doesn't have a rental", () => {
      beforeEach(() => {
        nft.openRentalId = null
      })

      it('should put the success action', () => {
        return expectSaga(orderSaga, tradeService)
          .provide([
            [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
            [select(getIsOffchainPublicNFTOrdersEnabled), false],
            [select(getIsCreditsEnabled), false],
            [call([VendorFactory, 'build'], nft.vendor, undefined), vendor],
            [select(getWallet), wallet],
            [call([vendor.orderService, 'execute'], wallet, nft, order, fingerprint), Promise.resolve(txHash)]
          ])
          .put(executeOrderTransactionSubmitted(order, nft, txHash))
          .dispatch(executeOrderRequest(order, nft, fingerprint))
          .run({ silenceTimeout: true })
      })
    })
  })
})

describe('when handling the execute order with card action', () => {
  beforeEach(() => {
    jest.spyOn(Object.getPrototypeOf(localStorage), 'setItem')
  })

  afterEach(() => {
    jest.restoreAllMocks()
  })

  describe('when the nft was reported as stolen', () => {
    beforeEach(() => {
      const [chainId, stolenContractAddress, stolenTokenId] = STOLEN_NFT_KEYS[0].split(':')
      nft = { ...nft, chainId: Number(chainId), contractAddress: stolenContractAddress, tokenId: stolenTokenId }
    })

    it('should put the execute order with card failure without opening the card checkout', () => {
      return expectSaga(orderSaga, tradeService)
        .put(executeOrderWithCardFailure(STOLEN_NFT_BUY_ERROR))
        .not.call.fn(buyAssetWithCard)
        .not.put(openTransak(nft))
        .dispatch(executeOrderWithCardRequest(nft))
        .run({ silenceTimeout: true })
    })
  })

  describe('when the explanation modal has already been shown', () => {
    it('should open Transak widget', () => {
      return expectSaga(orderSaga, tradeService)
        .provide([
          [call([localStorage, 'getItem'], BUY_NFTS_WITH_CARD_EXPLANATION_POPUP_KEY), 'true'],
          [select(getIsOffchainPublicNFTOrdersEnabled), true]
        ])
        .put(openTransak(nft))
        .dispatch(executeOrderWithCardRequest(nft))
        .run({ silenceTimeout: true })
        .then(() => {
          expect(localStorage.setItem).not.toHaveBeenCalled()
        })
    })
  })

  describe('when the explanation modal is shown and the user closes it', () => {
    it('should not set nft in the local storage to show the modal again later', () => {
      return expectSaga(orderSaga, tradeService)
        .provide([[call([localStorage, 'getItem'], BUY_NFTS_WITH_CARD_EXPLANATION_POPUP_KEY), null]])
        .put(openModal('BuyWithCardExplanationModal', { asset: nft, order: undefined, useCredits: false }))
        .dispatch(executeOrderWithCardRequest(nft))
        .dispatch(closeModal('BuyWithCardExplanationModal'))
        .run({ silenceTimeout: true })
        .then(() => {
          expect(localStorage.setItem).not.toHaveBeenCalled()
        })
    })
  })

  describe('when the buyer chose to pay with credits', () => {
    let args: unknown[] | undefined

    beforeEach(async () => {
      args = undefined
      await expectSaga(orderSaga, tradeService)
        .provide([
          {
            call: (effect, next) => {
              if (effect.fn === buyAssetWithCard) {
                args = effect.args
                return undefined
              }
              return next()
            }
          }
        ])
        .dispatch(executeOrderWithCardRequest(nft, order, true))
        .run({ silenceTimeout: true })
    })

    it('should carry that choice into the card purchase, which decides both the route and the amount', () => {
      expect(args).toEqual([nft, order, true])
    })
  })

  describe('when opening Transak Widget fails', () => {
    let errorMessage: string

    beforeEach(() => {
      errorMessage = 'The execution was reverted'
    })

    it('should dispatch an action signaling the failure of the action handling', () => {
      return expectSaga(orderSaga, tradeService)
        .provide([[call(buyAssetWithCard, nft, undefined, false), Promise.reject(new Error(errorMessage))]])
        .put(executeOrderWithCardFailure(errorMessage))
        .dispatch(executeOrderWithCardRequest(nft))
        .run({ silenceTimeout: true })
    })
  })
})

describe('when handling the set purchase action', () => {
  describe('when it is a MANA purchase', () => {
    it('should not put any new action', () => {
      return expectSaga(orderSaga, tradeService)
        .dispatch(setPurchase(manaPurchase))
        .run({ silenceTimeout: true })
        .then(({ effects }) => {
          expect(effects.put).toBeUndefined()
        })
    })
  })

  describe('when it is an NFT purchase', () => {
    describe('when it is a primary market purchase', () => {
      it('should not put any new action', () => {
        return expectSaga(orderSaga, tradeService)
          .dispatch(
            setPurchase({
              ...nftPurchase,
              nft: {
                ...nftPurchase.nft,
                itemId: nftPurchase.nft.tokenId,
                tradeType: TradeType.PRIMARY,
                tokenId: undefined
              }
            })
          )
          .run({ silenceTimeout: true })
          .then(({ effects }) => {
            expect(effects.put).toBeUndefined()
          })
      })
    })

    describe('when it is incomplete', () => {
      it('should not put any new action', () => {
        return expectSaga(orderSaga, tradeService)
          .provide([[select(getNFTs), {}]])
          .dispatch(setPurchase(nftPurchase))
          .run({ silenceTimeout: true })
          .then(({ effects }) => {
            expect(effects.put).toBeUndefined()
          })
      })
    })

    describe('when it is complete without a txHash', () => {
      it('should not put any new action', () => {
        return expectSaga(orderSaga, tradeService)
          .provide([[select(getNFTs), {}]])
          .dispatch(
            setPurchase({
              ...nftPurchase,
              txHash: null,
              status: PurchaseStatus.COMPLETE
            })
          )
          .run({ silenceTimeout: true })
          .then(({ effects }) => {
            expect(effects.put).toBeUndefined()
          })
      })
    })

    describe('when it is a complete and it has a txHash', () => {
      describe('when the nft does not yet exist in the store', () => {
        it('should put the action signaling the fetch nft request', () => {
          return expectSaga(orderSaga, tradeService)
            .provide([[select(getNFTs), {}]])
            .put(fetchNFTRequest(contractAddress, tokenId!))
            .dispatch(
              setPurchase({
                ...nftPurchase,
                txHash,
                status: PurchaseStatus.COMPLETE
              })
            )
            .run({ silenceTimeout: true })
            .then(({ effects }) => {
              expect(effects.put).toBeUndefined()
            })
        })
      })

      describe('when the action of fetching the nft has been dispatched', () => {
        let errorMessage: string

        beforeEach(() => {
          errorMessage = 'The execution was reverted'
        })

        describe('when the fetch nft request fails', () => {
          it('should put an action signaling the failure of the execute order with card request', () => {
            return expectSaga(orderSaga, tradeService)
              .provide([
                [select(getNFTs), {}],
                [take(FETCH_NFT_FAILURE), { payload: { error: errorMessage } }]
              ])
              .put(fetchNFTRequest(contractAddress, tokenId!))
              .put(executeOrderWithCardFailure(errorMessage))
              .dispatch(
                setPurchase({
                  ...nftPurchase,
                  txHash,
                  status: PurchaseStatus.COMPLETE
                })
              )
              .run({ silenceTimeout: true })
          })
        })
      })

      describe('when the nft already exists in the store', () => {
        const nfts = { anNFTId: nft }

        it('should put an action signaling the success of the execute order with card request', () => {
          return expectSaga(orderSaga, tradeService)
            .provide([
              [select(getNFTs), nfts],
              [call(getNFT, contractAddress, tokenId, nfts), nft]
            ])
            .put(
              executeOrderWithCardSuccess(
                {
                  ...nftPurchase,
                  status: PurchaseStatus.COMPLETE
                },
                nft,
                txHash
              )
            )
            .dispatch(
              setPurchase({
                ...nftPurchase,
                txHash,
                status: PurchaseStatus.COMPLETE
              })
            )
            .run({ silenceTimeout: true })
        })
      })
    })
  })
})

describe('when accepting an off-chain order for an estate', () => {
  let estateNft: NFT
  let estateOrder: Order
  let baseTrade: Trade
  const reviewedFingerprint = '0xaaaa'

  beforeEach(() => {
    estateNft = { ...nft, category: NFTCategory.ESTATE, contractAddress: '0xestate', tokenId: '6503' } as NFT
    estateOrder = {
      ...order,
      contractAddress: '0xestate',
      tokenId: '6503',
      owner: wallet.address,
      chainId: ChainId.ETHEREUM_SEPOLIA,
      tradeId: uuidv4()
    } as Order
    baseTrade = {
      id: estateOrder.tradeId!,
      signer: wallet.address,
      signature: '0x1',
      type: 'public_nft_order',
      network: Network.ETHEREUM,
      chainId: ChainId.ETHEREUM_SEPOLIA,
      contract: getContract(ContractName.OffChainMarketplaceV2, ChainId.ETHEREUM_SEPOLIA).address,
      createdAt: Date.now(),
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
      received: [
        {
          assetType: TradeAssetType.ERC20,
          contractAddress: getContract(ContractName.MANAToken, ChainId.ETHEREUM_SEPOLIA).address,
          amount: estateOrder.price,
          extra: '',
          beneficiary: wallet.address
        }
      ]
    } as unknown as Trade
  })

  // The seller signs the composition into the trade; accepting it settles that composition. The buyer
  // must not be able to accept a trade bound to a different LAND set than the one they reviewed.
  describe('and the trade binds a different composition than the one reviewed', () => {
    it('should fail without accepting the trade', () => {
      const trade = {
        ...baseTrade,
        sent: [{ assetType: TradeAssetType.ERC721, contractAddress: '0xestate', tokenId: '6503', extra: '0xbbbb' }]
      } as unknown as Trade

      return expectSaga(orderSaga, tradeService)
        .provide([
          [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
          [select(getIsOffchainPublicNFTOrdersEnabled), true],
          [select(getWallet), wallet],
          [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
          [matchers.call.fn(TradeService.prototype.accept), Promise.resolve(txHash)]
        ])
        .not.call.fn(TradeService.prototype.accept)
        .put(executeOrderFailure(estateOrder, estateNft, 'The Estate composition changed since it was reviewed'))
        .dispatch(executeOrderRequest(estateOrder, estateNft, reviewedFingerprint))
        .run({ silenceTimeout: true })
    })
  })

  describe('and the trade binds the reviewed composition', () => {
    it('should accept the trade', () => {
      const trade = {
        ...baseTrade,
        sent: [{ assetType: TradeAssetType.ERC721, contractAddress: '0xestate', tokenId: '6503', extra: reviewedFingerprint }]
      } as unknown as Trade

      return expectSaga(orderSaga, tradeService)
        .provide([
          [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
          [select(getIsOffchainPublicNFTOrdersEnabled), true],
          [select(getWallet), wallet],
          [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
          [matchers.call.fn(TradeService.prototype.accept), Promise.resolve(txHash)]
        ])
        .call.fn(TradeService.prototype.accept)
        .put(executeOrderTransactionSubmitted(estateOrder, estateNft, txHash))
        .dispatch(executeOrderRequest(estateOrder, estateNft, reviewedFingerprint))
        .run({ silenceTimeout: true })
    })

    describe('and the seller no longer lets the trade contract transfer the estate', () => {
      it('should fail without accepting the trade', () => {
        const trade = {
          ...baseTrade,
          sent: [{ assetType: TradeAssetType.ERC721, contractAddress: '0xestate', tokenId: '6503', extra: reviewedFingerprint }]
        } as unknown as Trade

        return expectSaga(orderSaga, tradeService)
          .provide([
            [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
            [select(getIsOffchainPublicNFTOrdersEnabled), true],
            [select(getWallet), wallet],
            [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
            [matchers.call.fn(canListingContractTransfer), false],
            [matchers.call.fn(TradeService.prototype.accept), Promise.resolve(txHash)]
          ])
          .call(canListingContractTransfer, estateNft.chainId, '0xestate', '6503', trade.signer, trade.contract)
          .not.call.fn(TradeService.prototype.accept)
          .put(executeOrderFailure(estateOrder, estateNft, LISTING_UNAVAILABLE_ERROR))
          .dispatch(executeOrderRequest(estateOrder, estateNft, reviewedFingerprint))
          .run({ silenceTimeout: true })
      })
    })
  })
})

describe('when accepting an off-chain order', () => {
  const seller = '0x00000000000000000000000000000000000000Aa'
  const manaAddress = getContract(ContractName.MANAToken, ChainId.ETHEREUM_SEPOLIA).address
  let tradedNft: NFT
  let tradedOrder: Order
  let trade: Trade
  let mockCredits: CreditsResponse

  beforeEach(() => {
    tradedNft = { ...nft, contractAddress: '0x00000000000000000000000000000000000000C1', tokenId: '6503' } as NFT
    tradedOrder = {
      ...order,
      contractAddress: tradedNft.contractAddress,
      tokenId: tradedNft.tokenId,
      owner: seller,
      chainId: ChainId.ETHEREUM_SEPOLIA,
      tradeId: uuidv4()
    } as Order
    trade = {
      id: tradedOrder.tradeId!,
      signer: seller.toLowerCase(),
      signature: '0x1',
      type: 'public_nft_order',
      network: Network.ETHEREUM,
      chainId: ChainId.ETHEREUM_SEPOLIA,
      contract: getContract(ContractName.OffChainMarketplaceV2, ChainId.ETHEREUM_SEPOLIA).address,
      createdAt: Date.now(),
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
      sent: [{ assetType: TradeAssetType.ERC721, contractAddress: tradedOrder.contractAddress.toLowerCase(), tokenId: '6503', extra: '' }],
      received: [
        { assetType: TradeAssetType.ERC20, contractAddress: manaAddress, amount: tradedOrder.price, extra: '', beneficiary: seller }
      ]
    } as unknown as Trade
    mockCredits = {
      totalCredits: 200000000000,
      credits: [
        {
          id: '1',
          amount: '200000000000',
          availableAmount: '200000000000',
          contract: '0x123',
          expiresAt: '1000',
          season: 1,
          signature: '123',
          timestamp: '1000',
          userAddress: wallet.address
        }
      ]
    }
  })

  describe('and the trade is the one behind the order', () => {
    it('should accept the trade', () => {
      return expectSaga(orderSaga, tradeService)
        .provide([
          [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
          [select(getIsOffchainPublicNFTOrdersEnabled), true],
          [select(getWallet), wallet],
          [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
          [matchers.call.fn(TradeService.prototype.accept), Promise.resolve(txHash)]
        ])
        .call.fn(TradeService.prototype.accept)
        .put(executeOrderTransactionSubmitted(tradedOrder, tradedNft, txHash))
        .dispatch(executeOrderRequest(tradedOrder, tradedNft))
        .run({ silenceTimeout: true })
    })
  })

  describe('and the trade settles on another version of the off-chain marketplace of its chain', () => {
    beforeEach(() => {
      trade = { ...trade, contract: getContract(ContractName.OffChainMarketplaceV3, ChainId.ETHEREUM_SEPOLIA).address }
    })

    it('should accept the trade', () => {
      return expectSaga(orderSaga, tradeService)
        .provide([
          [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
          [select(getIsOffchainPublicNFTOrdersEnabled), true],
          [select(getWallet), wallet],
          [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
          [matchers.call.fn(TradeService.prototype.accept), Promise.resolve(txHash)]
        ])
        .call.fn(TradeService.prototype.accept)
        .put(executeOrderTransactionSubmitted(tradedOrder, tradedNft, txHash))
        .dispatch(executeOrderRequest(tradedOrder, tradedNft, undefined, undefined, undefined, false))
        .run({ silenceTimeout: true })
    })
  })

  describe.each<[string, TradeAssetType, boolean | undefined, boolean]>([
    ['MANA and the order was reviewed in MANA', TradeAssetType.ERC20, false, true],
    ['MANA and the order was reviewed in USD', TradeAssetType.ERC20, true, false],
    ['MANA and the unit that was reviewed is not known', TradeAssetType.ERC20, undefined, true],
    ['USD and the order was reviewed in USD', TradeAssetType.USD_PEGGED_MANA, true, true],
    ['USD and the order was reviewed in MANA', TradeAssetType.USD_PEGGED_MANA, false, false],
    ['USD and the unit that was reviewed is not known', TradeAssetType.USD_PEGGED_MANA, undefined, true]
  ])('and the trade is priced in %s', (_description, assetType, isUSDPegged, isAccepted) => {
    beforeEach(() => {
      trade = { ...trade, received: [{ ...trade.received[0], assetType }] } as Trade
    })

    it(isAccepted ? 'should accept the trade' : 'should fail without accepting the trade', () => {
      const saga = expectSaga(orderSaga, tradeService).provide([
        [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
        [select(getIsOffchainPublicNFTOrdersEnabled), true],
        [select(getWallet), wallet],
        [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
        [matchers.call.fn(TradeService.prototype.accept), Promise.resolve(txHash)]
      ])
      return (
        isAccepted
          ? saga.call.fn(TradeService.prototype.accept).put(executeOrderTransactionSubmitted(tradedOrder, tradedNft, txHash))
          : saga.not.call.fn(TradeService.prototype.accept).put(executeOrderFailure(tradedOrder, tradedNft, LISTING_CHANGED_ERROR))
      )
        .dispatch(executeOrderRequest(tradedOrder, tradedNft, undefined, undefined, undefined, isUSDPegged))
        .run({ silenceTimeout: true })
    })
  })

  describe.each<[string, (trade: Trade) => Trade]>([
    ['asks for another price', t => ({ ...t, received: [{ ...t.received[0], amount: '1' }] }) as Trade],
    ['gives another token', t => ({ ...t, sent: [{ ...t.sent[0], tokenId: '6504' }] }) as Trade],
    [
      'gives a token of another contract',
      t => ({ ...t, sent: [{ ...t.sent[0], contractAddress: '0x00000000000000000000000000000000000000C2' }] })
    ],
    [
      'is paid in another token',
      t => ({ ...t, received: [{ ...t.received[0], contractAddress: '0x00000000000000000000000000000000000000C3' }] })
    ],
    ['was signed by another address', t => ({ ...t, signer: '0x00000000000000000000000000000000000000Bb' })],
    ['belongs to another chain', t => ({ ...t, chainId: ChainId.MATIC_AMOY })],
    ['gives a second asset', t => ({ ...t, sent: [...t.sent, { ...t.sent[0], tokenId: '6504' }] }) as Trade],
    ['asks for a second asset', t => ({ ...t, received: [...t.received, { ...t.received[0] }] })],
    ['gives nothing', t => ({ ...t, sent: [] })],
    ['settles on a contract that is not a marketplace', t => ({ ...t, contract: '0x00000000000000000000000000000000000000C4' })],
    [
      'settles on the marketplace of another chain',
      t => ({ ...t, contract: getContract(ContractName.OffChainMarketplaceV2, ChainId.MATIC_MAINNET).address })
    ],
    ['has no contract', t => ({ ...t, contract: undefined }) as unknown as Trade]
  ])('and the trade %s', (_description, change) => {
    beforeEach(() => {
      trade = change(trade)
    })

    it('should fail without accepting the trade', () => {
      return expectSaga(orderSaga, tradeService)
        .provide([
          [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
          [select(getIsOffchainPublicNFTOrdersEnabled), true],
          [select(getWallet), wallet],
          [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
          [matchers.call.fn(TradeService.prototype.accept), Promise.resolve(txHash)]
        ])
        .not.call.fn(TradeService.prototype.accept)
        .put(executeOrderFailure(tradedOrder, tradedNft, LISTING_CHANGED_ERROR))
        .dispatch(executeOrderRequest(tradedOrder, tradedNft))
        .run({ silenceTimeout: true })
    })

    it('should fail without spending credits on the trade', () => {
      return expectSaga(orderSaga, tradeService)
        .provide([
          [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
          [select(getIsOffchainPublicNFTOrdersEnabled), true],
          [select(getWallet), wallet],
          [select(getIsCreditsEnabled), true],
          [select(getCredits, wallet.address), mockCredits],
          [matchers.call.fn(TradeService.prototype.fetchTrade), trade],
          [matchers.call.fn(CreditsService.prototype.useCreditsMarketplace), Promise.resolve(txHash)]
        ])
        .not.call.fn(CreditsService.prototype.useCreditsMarketplace)
        .put(executeOrderFailure(tradedOrder, tradedNft, LISTING_CHANGED_ERROR, undefined, false))
        .dispatch(executeOrderRequest(tradedOrder, tradedNft, undefined, false, true))
        .run({ silenceTimeout: true })
    })
  })
})

describe('when buying an estate with credits on a legacy order', () => {
  let estateNft: NFT
  let legacyOrder: Order
  let mockCredits: CreditsResponse

  beforeEach(() => {
    estateNft = { ...nft, category: NFTCategory.ESTATE, contractAddress: '0xestate', tokenId: '6503' } as NFT
    // No tradeId -> the legacy branch, whose credits path settles through executeOrder (no fingerprint).
    legacyOrder = { ...order, contractAddress: '0xestate', tokenId: '6503' } as Order
    mockCredits = {
      totalCredits: 200000000000,
      credits: [
        {
          id: '1',
          amount: '200000000000',
          availableAmount: '200000000000',
          contract: '0x123',
          expiresAt: '1000',
          season: 1,
          signature: '123',
          timestamp: '1000',
          userAddress: wallet.address
        }
      ]
    }
  })

  it('should refuse it rather than settle without binding the composition', () => {
    return expectSaga(orderSaga, tradeService)
      .provide([
        [matchers.call.fn(waitForFeatureFlagsToBeLoaded), true],
        [select(getIsOffchainPublicNFTOrdersEnabled), true],
        [select(getWallet), wallet],
        [select(getIsCreditsEnabled), true],
        [select(getCredits, wallet.address), mockCredits],
        [matchers.call.fn(CreditsService.prototype.useCreditsLegacyMarketplace), Promise.resolve(txHash)]
      ])
      .not.call.fn(CreditsService.prototype.useCreditsLegacyMarketplace)
      .put(executeOrderFailure(legacyOrder, estateNft, 'Credits cannot be used to buy an Estate on this listing', undefined, false))
      .dispatch(executeOrderRequest(legacyOrder, estateNft, fingerprint, false, true))
      .run({ silenceTimeout: true })
  })
})

describe('when creating an on-chain order on Polygon', () => {
  it('should stop before creating on V2 if V1 has an active listing', () => {
    nft = { ...nft, owner: wallet.address, chainId: ChainId.MATIC_MAINNET, network: Network.MATIC }
    return expectSaga(orderSaga, tradeService)
      .provide([
        [call(waitForFeatureFlagsToBeLoaded), undefined],
        [select(getIsOffchainPublicNFTOrdersEnabled), false],
        [call(assertNoOnChainListing, nft, nft.owner, ['Polygon V1']), throwError(new Error('active'))]
      ])
      .not.select(getWallet)
      .put(createOrderFailure(nft, 4, 5000, 'active'))
      .dispatch(createOrderRequest(nft, 4, 5000))
      .run({ silenceTimeout: true })
  })
})

describe('when creating a signed NFT listing', () => {
  beforeEach(() => {
    nft = { ...nft, owner: wallet.address }
  })

  it('should submit the trade once the previous listing is gone', () => {
    const trade = { signer: nft.owner }
    return expectSaga(orderSaga, tradeService)
      .provide([
        [getContext('history'), { push: jest.fn() }],
        [call(waitForFeatureFlagsToBeLoaded), undefined],
        [select(getIsOffchainPublicNFTOrdersEnabled), true],
        [call(assertNoOnChainListing, nft, nft.owner), undefined],
        [matchers.call.fn(createPublicNFTOrderTrade), trade],
        [matchers.call.fn(tradeService.addTrade), undefined]
      ])
      .call.like({ fn: tradeService.addTrade, args: [trade] })
      .put(createOrderSuccess(nft, 4, 5000))
      .dispatch(createOrderRequest(nft, 4, 5000))
      .run({ silenceTimeout: true })
  })

  it('should stop before signing when the previous order is still active', () => {
    return expectSaga(orderSaga, tradeService)
      .provide([
        [call(waitForFeatureFlagsToBeLoaded), undefined],
        [select(getIsOffchainPublicNFTOrdersEnabled), true],
        [call(assertNoOnChainListing, nft, nft.owner), throwError(new Error('active'))]
      ])
      .not.call.fn(createPublicNFTOrderTrade)
      .not.call.fn(tradeService.addTrade)
      .put(createOrderFailure(nft, 4, 5000, 'active'))
      .dispatch(createOrderRequest(nft, 4, 5000))
      .run({ silenceTimeout: true })
  })

  it('should recheck before publishing if the previous order appeared during signing', () => {
    const signer = nft.owner.toUpperCase()
    return expectSaga(orderSaga, tradeService)
      .provide([
        [call(waitForFeatureFlagsToBeLoaded), undefined],
        [select(getIsOffchainPublicNFTOrdersEnabled), true],
        [call(assertNoOnChainListing, nft, nft.owner), undefined],
        [matchers.call.fn(createPublicNFTOrderTrade), { signer }],
        [call(assertNoOnChainListing, nft, signer), throwError(new Error('active'))]
      ])
      .not.call.fn(tradeService.addTrade)
      .put(createOrderFailure(nft, 4, 5000, 'active'))
      .dispatch(createOrderRequest(nft, 4, 5000))
      .run({ silenceTimeout: true })
  })
})

describe('when cancelling an order', () => {
  it.each([{ chainId: ChainId.ETHEREUM_MAINNET }, { contractAddress: 'other' }, { tokenId: 'other' }])(
    'should reject a mismatch in %p',
    async change => {
      const mismatched = { ...order, chainId: nft.chainId, ...change }
      await expectSaga(orderSaga, tradeService)
        .not.call.fn(waitForFeatureFlagsToBeLoaded)
        .put(cancelOrderFailure(mismatched, nft, 'The order does not match the NFT'))
        .dispatch(cancelOrderRequest(mismatched, nft))
        .run({ silenceTimeout: true })
    }
  )
})

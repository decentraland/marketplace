import { History } from 'history'
import { put, call, takeEvery, select, race, take, getContext } from 'redux-saga/effects'
import { ChainId, ListingStatus, NFTCategory, Order, RentalStatus, Trade, TradeAssetType, TradeCreation } from '@dcl/schemas'
import { CreditsService } from 'decentraland-dapps/dist/lib/credits'
import { pollCreditsBalanceRequest } from 'decentraland-dapps/dist/modules/credits/actions'
import { getCredits } from 'decentraland-dapps/dist/modules/credits/selectors'
import { CreditsResponse } from 'decentraland-dapps/dist/modules/credits/types'
import { SetPurchaseAction, SET_PURCHASE } from 'decentraland-dapps/dist/modules/gateway/actions'
import { PurchaseStatus } from 'decentraland-dapps/dist/modules/gateway/types'
import { isNFTPurchase } from 'decentraland-dapps/dist/modules/gateway/utils'
import { TradeService } from 'decentraland-dapps/dist/modules/trades/TradeService'
import { waitForTx } from 'decentraland-dapps/dist/modules/transaction/utils'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { CONNECT_WALLET_SUCCESS, ConnectWalletSuccessAction } from 'decentraland-dapps/dist/modules/wallet/actions'
import { ErrorCode } from 'decentraland-transactions'
import { isErrorWithMessage } from '../../lib/error'
import { isStolenNFT, STOLEN_NFT_BUY_ERROR } from '../../lib/stolenNfts'
import { assertTradeOfOrder } from '../../utils/reviewedTrade'
import { buyAssetWithCard } from '../asset/utils'
import { getIsCreditsEnabled, getIsOffchainPublicNFTOrdersEnabled } from '../features/selectors'
import { waitForFeatureFlagsToBeLoaded } from '../features/utils'
import { FetchNFTFailureAction, fetchNFTRequest, FetchNFTSuccessAction, FETCH_NFT_FAILURE, FETCH_NFT_SUCCESS } from '../nft/actions'
import { getData as getNFTs } from '../nft/selectors'
import { getNFT } from '../nft/utils'
import { getRentalById } from '../rental/selectors'
import { isRentalListingOpen, waitUntilRentalChangesStatus } from '../rental/utils'
import { locations } from '../routing/locations'
import { resolveCheckoutPriceInMana } from '../trade/checkoutPrice'
import SubgraphService from '../vendor/decentraland/SubgraphService'
import { VendorFactory } from '../vendor/VendorFactory'
import { getWallet } from '../wallet/selectors'
import {
  CREATE_ORDER_REQUEST,
  CreateOrderRequestAction,
  createOrderFailure,
  createOrderSuccess,
  EXECUTE_ORDER_REQUEST,
  executeOrderSuccess,
  executeOrderFailure,
  ExecuteOrderRequestAction,
  CANCEL_ORDER_REQUEST,
  CancelOrderRequestAction,
  cancelOrderSuccess,
  cancelOrderFailure,
  executeOrderTransactionSubmitted,
  ExecuteOrderWithCardRequestAction,
  EXECUTE_ORDER_WITH_CARD_REQUEST,
  executeOrderWithCardFailure,
  executeOrderWithCardSuccess,
  FETCH_LEGACY_ORDERS_REQUEST,
  FetchLegacyOrdersRequestAction,
  fetchOrdersSuccess,
  fetchOrdersRequest,
  fetchOrdersFailure,
  cancelOrderSuccessTx
} from './actions'
import { canListingContractTransfer, LISTING_UNAVAILABLE_ERROR } from './listingApproval'
import { assertNoOnChainListing } from './onChainListing'
import { LegacyOrderFragment } from './types'
import * as orderUtils from './utils'

export function* orderSaga(tradeService: TradeService) {
  yield takeEvery(CREATE_ORDER_REQUEST, handleCreateOrderRequest)
  yield takeEvery(EXECUTE_ORDER_REQUEST, handleExecuteOrderRequest)
  yield takeEvery(EXECUTE_ORDER_WITH_CARD_REQUEST, handleExecuteOrderWithCardRequest)
  yield takeEvery(SET_PURCHASE, handleSetNftPurchaseWithCard)
  yield takeEvery(CANCEL_ORDER_REQUEST, handleCancelOrderRequest)
  yield takeEvery(FETCH_LEGACY_ORDERS_REQUEST, handleFetchLegacyOrdersRequest)
  yield takeEvery(CONNECT_WALLET_SUCCESS, handleConnectWalletSuccess)

  function* handleConnectWalletSuccess(action: ConnectWalletSuccessAction) {
    const { address } = action.payload.wallet
    yield put(fetchOrdersRequest(address, { status: ListingStatus.OPEN }))
  }

  function* handleFetchLegacyOrdersRequest(action: FetchLegacyOrdersRequestAction) {
    const { address, filters } = action.payload

    try {
      const query = orderUtils.getSubgraphOrdersQuery({ ...filters, owner: address })

      const response = (yield call(
        [SubgraphService, 'fetch'],
        'marketplace-legacy', // @TODO: put this nicer
        query
      )) as { data: { orders: LegacyOrderFragment[] } }
      yield put(fetchOrdersSuccess(response.data.orders))
    } catch (error) {
      const errorMessage = isErrorWithMessage(error) ? error.message : t('global.unknown_error')
      const errorCode =
        error !== undefined && error !== null && typeof error === 'object' && 'code' in error
          ? (error as { code: ErrorCode }).code
          : undefined

      yield put(fetchOrdersFailure(address, errorMessage, errorCode))
    }
  }

  function* handleCreateOrderRequest(action: CreateOrderRequestAction) {
    const { nft, price, expiresAt, fingerprint } = action.payload
    try {
      yield call(waitForFeatureFlagsToBeLoaded)
      const isOffchainPublicNFTOrdersEnabled: boolean = yield select(getIsOffchainPublicNFTOrdersEnabled)
      if (isOffchainPublicNFTOrdersEnabled) {
        const history: History = yield getContext('history')
        yield call(assertNoOnChainListing, nft, nft.owner)
        const trade: TradeCreation = yield call([orderUtils, 'createPublicNFTOrderTrade'], nft, price, expiresAt, fingerprint)
        if (trade.signer.toLowerCase() !== nft.owner.toLowerCase()) throw new Error(t('previous_listing.wrong_signer'))
        yield call(assertNoOnChainListing, nft, trade.signer)
        yield call([tradeService, 'addTrade'], trade)
        yield put(createOrderSuccess(nft, price, expiresAt))
        yield put(fetchNFTRequest(nft.contractAddress, nft.tokenId)) // fetch the NFT again to get the new order with the tradeId
        history.push(locations.nft(nft.contractAddress, nft.tokenId))
      } else {
        // Polygon creates orders on V2. Its updates cannot replace an order on V1.
        if (nft.chainId === ChainId.MATIC_MAINNET) {
          yield call(assertNoOnChainListing, nft, nft.owner, ['Polygon V1'])
        }
        const { orderService } = VendorFactory.build(nft.vendor, undefined)

        const wallet = (yield select(getWallet)) as ReturnType<typeof getWallet>
        const txHash = (yield call([orderService, 'create'], wallet, nft, price, expiresAt)) as Awaited<
          ReturnType<typeof orderService.create>
        >
        yield put(createOrderSuccess(nft, price, expiresAt, txHash))
      }
    } catch (error) {
      const errorMessage = isErrorWithMessage(error) ? error.message : t('global.unknown_error')
      const errorCode =
        error !== undefined && error !== null && typeof error === 'object' && 'code' in error
          ? (error as { code: ErrorCode }).code
          : undefined

      yield put(createOrderFailure(nft, price, expiresAt, errorMessage, errorCode))
    }
  }

  /**
   * Poll the credits balance down to what it should be after a purchase.
   *
   * The amount spent is in MANA; `order.price` only is on most listings, since on a USD-pegged one it is USD
   * wei, so it is resolved first. That resolution reads the trade and the oracle, and this runs AFTER the
   * transaction has been submitted — so it swallows its own failures. Letting one escape would reach the
   * caller's catch and report a purchase that is already on its way to the chain as failed. Without a figure
   * there is simply no poll, and the balance refreshes on its next ordinary fetch.
   */
  function* pollCreditsAfterPurchase(address: string, order: Order, totalCredits: CreditsResponse['totalCredits']) {
    try {
      const { manaWei } = (yield call(resolveCheckoutPriceInMana, order.price, order.chainId, order.tradeId)) as Awaited<
        ReturnType<typeof resolveCheckoutPriceInMana>
      >

      if (manaWei === null) {
        return
      }

      // Clamped like the Transak saga does: credits smaller than the price would otherwise make the poll
      // wait on a negative balance.
      const expected = BigInt(totalCredits) - BigInt(manaWei)
      yield put(pollCreditsBalanceRequest(address, expected > 0n ? expected : 0n))
    } catch (error) {
      // Best effort by design: see above.
    }
  }

  function* handleExecuteOrderRequest(action: ExecuteOrderRequestAction) {
    const { order, nft, fingerprint, silent, useCredits, isUSDPegged } = action.payload

    try {
      if (isStolenNFT(nft)) {
        throw new Error(STOLEN_NFT_BUY_ERROR)
      }
      if (nft.contractAddress !== order.contractAddress || nft.tokenId !== order.tokenId) {
        throw new Error('The order does not match the NFT')
      }
      yield call(waitForFeatureFlagsToBeLoaded)
      const isOffchainPublicNFTOrdersEnabled: boolean = yield select(getIsOffchainPublicNFTOrdersEnabled)
      const wallet = (yield select(getWallet)) as ReturnType<typeof getWallet>

      if (!wallet) {
        throw new Error('Can not accept an order without a wallet')
      }

      let credits: CreditsResponse | null = null
      if (useCredits) {
        const isCreditsEnabled: boolean = yield select(getIsCreditsEnabled)
        if (!isCreditsEnabled) {
          throw new Error('Credits are not enabled')
        }
        credits = yield select(getCredits, wallet?.address || '')
        if (!credits || credits.totalCredits <= 0) {
          throw new Error('No credits available')
        }
      }

      let txHash: string
      if (order.tradeId) {
        if (!isOffchainPublicNFTOrdersEnabled) {
          throw new Error('not able to accept offchain orders')
        }

        const trade: Trade = yield call([tradeService, 'fetchTrade'], order.tradeId)

        // The trade is read by id, after the buyer reviewed the order. Accept it only if it is the trade
        // behind that order: the same token, from the same owner, for the same price in the unit the
        // checkout showed, on a marketplace of the order's chain.
        assertTradeOfOrder(trade, order, isUSDPegged)

        // An Estate's transfer is bound to a fingerprint the seller signed into the trade, and the
        // registry verifies it at settlement. Accepting that trade means receiving whatever composition
        // the seller signed for — which can differ from the one the buyer reviewed. `fingerprint` is the
        // buyer's frozen review snapshot; reject if the trade does not bind that exact composition so a
        // buyer cannot be settled onto a different LAND set than the one they saw.
        if (nft.category === NFTCategory.ESTATE) {
          const estateAsset = trade.sent.find(
            asset =>
              asset.assetType === TradeAssetType.ERC721 &&
              asset.contractAddress.toLowerCase() === nft.contractAddress.toLowerCase() &&
              asset.tokenId === nft.tokenId
          )
          const tradeFingerprint = estateAsset?.extra
          if (!fingerprint || !tradeFingerprint || tradeFingerprint.toLowerCase() !== fingerprint.toLowerCase()) {
            throw new Error('The Estate composition changed since it was reviewed')
          }
        }

        if (trade.contract) {
          const deliverable: boolean = yield call(
            canListingContractTransfer,
            nft.chainId,
            nft.contractAddress,
            nft.tokenId,
            trade.signer,
            trade.contract
          )
          if (!deliverable) {
            throw new Error(LISTING_UNAVAILABLE_ERROR)
          }
        }

        if (useCredits && credits) {
          txHash = yield call([new CreditsService(), 'useCreditsMarketplace'], trade, wallet.address, credits.credits)
          yield call(pollCreditsAfterPurchase, wallet.address, order, credits.totalCredits)
        } else {
          txHash = yield call([tradeService, 'accept'], trade, wallet.address)
        }
      } else {
        const { orderService } = (yield call([VendorFactory, 'build'], nft.vendor, undefined)) as ReturnType<typeof VendorFactory.build>

        const deliverable: boolean = yield call(
          canListingContractTransfer,
          nft.chainId,
          nft.contractAddress,
          nft.tokenId,
          order.owner,
          order.marketplaceAddress
        )
        if (!deliverable) {
          throw new Error(LISTING_UNAVAILABLE_ERROR)
        }

        if (useCredits && credits) {
          // The legacy credits path settles through `executeOrder`, which carries no fingerprint, so it
          // cannot bind the composition an Estate buyer reviewed. Refuse it rather than settle unbound —
          // the fingerprint-carrying `safeExecuteOrder` path below is the only Estate-safe legacy route.
          if (nft.category === NFTCategory.ESTATE) {
            throw new Error('Credits cannot be used to buy an Estate on this listing')
          }
          txHash = yield call([new CreditsService(), 'useCreditsLegacyMarketplace'], nft, order, credits.credits)
          yield call(pollCreditsAfterPurchase, wallet.address, order, credits.totalCredits)
        } else {
          txHash = (yield call([orderService, 'execute'], wallet, nft, order, fingerprint)) as Awaited<
            ReturnType<typeof orderService.execute>
          >
        }
      }

      yield put(executeOrderTransactionSubmitted(order, nft, txHash))
      if (nft.openRentalId) {
        yield call(waitForTx, txHash)
        const rental = (yield select(getRentalById, nft.openRentalId)) as ReturnType<typeof getRentalById>
        if (isRentalListingOpen(rental)) {
          yield call(waitUntilRentalChangesStatus, nft, RentalStatus.CANCELLED)
        }
      }

      yield put(executeOrderSuccess(txHash, nft))
    } catch (error) {
      const errorMessage = isErrorWithMessage(error) ? error.message : t('global.unknown_error')
      const errorCode =
        error !== undefined && error !== null && typeof error === 'object' && 'code' in error
          ? (error as { code: ErrorCode }).code
          : undefined

      yield put(executeOrderFailure(order, nft, errorMessage, errorCode, silent))
    }
  }

  function* handleExecuteOrderWithCardRequest(action: ExecuteOrderWithCardRequestAction) {
    const { nft, order, useCredits } = action.payload

    try {
      if (isStolenNFT(nft)) {
        throw new Error(STOLEN_NFT_BUY_ERROR)
      }
      // Forwarded, as the item saga does: dropping it sent a buyer who chose credits down the direct
      // marketplace route, which charges the full amount and has no Transak registration for V3.
      yield call(buyAssetWithCard, nft, order, useCredits)
    } catch (error) {
      yield put(executeOrderWithCardFailure(isErrorWithMessage(error) ? error.message : t('global.unknown_error')))
    }
  }

  function* handleSetNftPurchaseWithCard(action: SetPurchaseAction) {
    try {
      const { purchase } = action.payload
      const { status, txHash } = purchase

      if (isNFTPurchase(purchase) && purchase.nft.tokenId && status === PurchaseStatus.COMPLETE && txHash) {
        const {
          nft: { contractAddress, tokenId }
        } = purchase

        const nfts = (yield select(getNFTs)) as ReturnType<typeof getNFTs>
        let nft = (yield call(getNFT, contractAddress, tokenId, nfts)) as ReturnType<typeof getNFT>

        if (!nft) {
          yield put(fetchNFTRequest(contractAddress, tokenId))

          const { success, failure } = (yield race({
            success: take(FETCH_NFT_SUCCESS),
            failure: take(FETCH_NFT_FAILURE)
          })) as {
            success: FetchNFTSuccessAction
            failure: FetchNFTFailureAction
          }

          if (failure) throw new Error(failure.payload.error)

          nft = success.payload.nft
        }

        yield put(executeOrderWithCardSuccess(purchase, nft, txHash))
      }
    } catch (error) {
      yield put(executeOrderWithCardFailure(isErrorWithMessage(error) ? error.message : t('global.unknown_error')))
    }
  }

  function* handleCancelOrderRequest(action: CancelOrderRequestAction) {
    const { order, nft, skipRedirection } = action.payload
    try {
      if (
        nft.contractAddress.toLowerCase() !== order.contractAddress.toLowerCase() ||
        nft.tokenId !== order.tokenId ||
        nft.chainId !== order.chainId
      ) {
        throw new Error('The order does not match the NFT')
      }
      yield call(waitForFeatureFlagsToBeLoaded)
      const isOffchainPublicNFTOrdersEnabled: boolean = yield select(getIsOffchainPublicNFTOrdersEnabled)
      const wallet = (yield select(getWallet)) as ReturnType<typeof getWallet>
      let txHash = ''

      if (order.tradeId) {
        if (!isOffchainPublicNFTOrdersEnabled) {
          throw new Error('Offchain orders are not supported yet')
        }

        if (!wallet) {
          throw new Error('Can not cancel an order without a wallet')
        }

        const trade: Trade = yield call([tradeService, 'fetchTrade'], order.tradeId)
        txHash = yield call([tradeService, 'cancel'], trade, wallet.address)
      } else {
        const { orderService } = VendorFactory.build(nft.vendor, undefined)
        txHash = (yield call([orderService, 'cancel'], wallet, order)) as Awaited<ReturnType<typeof orderService.cancel>>
      }
      yield put(cancelOrderSuccessTx(order, nft, txHash))
      yield waitForTx(txHash)
      yield put(cancelOrderSuccess(order, nft, txHash, skipRedirection))
    } catch (error) {
      const errorMessage = isErrorWithMessage(error) ? error.message : t('global.unknown_error')
      const errorCode =
        error !== undefined && error !== null && typeof error === 'object' && 'code' in error
          ? (error as { code: ErrorCode }).code
          : undefined

      yield put(cancelOrderFailure(order, nft, errorMessage, errorCode))
    }
  }
}

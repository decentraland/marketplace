import { all, takeEvery, put, select } from 'redux-saga/effects'
import { showToast, hideAllToasts } from 'decentraland-dapps/dist/modules/toast/actions'
import { toastSaga as baseToastSaga } from 'decentraland-dapps/dist/modules/toast/sagas'
import { TRANSACTION_ACTION_FLAG, getTransactionHref } from 'decentraland-dapps/dist/modules/transaction'
import { ITEM_CHANGED_ERROR, LISTING_CHANGED_ERROR } from '../../utils/reviewedTrade'
import { PLACE_BID_SUCCESS, PlaceBidSuccessAction } from '../bid/actions'
import { CLAIM_NAME_SUCCESS } from '../ens/actions'
import {
  DeleteListSuccessAction,
  DELETE_LIST_SUCCESS,
  DELETE_LIST_FAILURE,
  DeleteListFailureAction,
  BULK_PICK_SUCCESS,
  BulkPickUnpickSuccessAction,
  BulkPickUnpickFailureAction,
  BULK_PICK_FAILURE,
  UpdateListSuccessAction,
  UPDATE_LIST_SUCCESS
} from '../favorites/actions'
import { getIsBidsOffChainEnabled, getIsOffchainPublicNFTOrdersEnabled } from '../features/selectors'
import {
  BUY_ITEM_CROSS_CHAIN_SUCCESS,
  BUY_ITEM_FAILURE,
  BUY_ITEM_WITH_CARD_FAILURE,
  BuyItemCrossChainSuccessAction,
  BuyItemFailureAction,
  FETCH_ITEMS_CANCELLED_ERROR_MESSAGE,
  FETCH_ITEMS_FAILURE,
  FetchItemsFailureAction
} from '../item/actions'
import { FETCH_NFTS_FAILURE, FetchNFTsFailureAction } from '../nft/actions'
import {
  EXECUTE_ORDER_WITH_CARD_FAILURE,
  EXECUTE_ORDER_FAILURE,
  ExecuteOrderFailureAction,
  CREATE_ORDER_SUCCESS,
  CreateOrderSuccessAction
} from '../order/actions'
import { LISTING_UNAVAILABLE_ERROR } from '../order/listingApproval'
import { CLAIM_ASSET_SUCCESS, REMOVE_RENTAL_SUCCESS, UpsertRentalSuccessAction, UPSERT_RENTAL_SUCCESS } from '../rental/actions'
import { UPDATE_STORE_SUCCESS } from '../store/actions'
import {
  getBulkPickItemFailureToast,
  getBulkPickItemSuccessToast,
  getBuyNFTWithCardErrorToast,
  getDeleteListFailureToast,
  getDeleteListSuccessToast,
  getNameClaimSuccessToast,
  getExecuteOrderFailureToast,
  getListingUnavailableToast,
  getListingChangedToast,
  getItemChangedToast,
  getFetchAssetsFailureToast,
  getLandClaimedBackSuccessToast,
  getListingRemoveSuccessToast,
  getStoreUpdateSuccessToast,
  getUpdateListSuccessToast,
  getUpsertRentalSuccessToast,
  getCrossChainTransactionSuccessToast,
  getBidPlacedSuccessToast,
  getCreateOrderSuccessToast
} from './toasts'
import { DispatchableFromToastActions } from './types'
import { toastDispatchableActionsChannel } from './utils'

export function* toastSaga() {
  yield all([baseToastSaga(), customToastSaga()])
}

function* customToastSaga() {
  yield all([successToastSagas()])
}

function* successToastSagas() {
  yield takeEvery(CLAIM_NAME_SUCCESS, handleClaimNameSuccess)
  yield takeEvery(UPDATE_STORE_SUCCESS, handleStoreUpdateSuccess)
  yield takeEvery(REMOVE_RENTAL_SUCCESS, handleRemoveRentalSuccess)
  yield takeEvery(CLAIM_ASSET_SUCCESS, handleClaimLandBackSuccess)
  yield takeEvery(UPSERT_RENTAL_SUCCESS, handleUpsertRentalSuccess)
  yield takeEvery(UPDATE_LIST_SUCCESS, handleUpdateListSuccess)
  yield takeEvery(DELETE_LIST_SUCCESS, handleDeleteListSuccess)
  yield takeEvery(DELETE_LIST_FAILURE, handleDeleteListFailure)
  yield takeEvery(BUY_ITEM_WITH_CARD_FAILURE, handleBuyNFTWithCardFailure)
  yield takeEvery(EXECUTE_ORDER_WITH_CARD_FAILURE, handleBuyNFTWithCardFailure)
  yield takeEvery(EXECUTE_ORDER_FAILURE, handleExecuteOrderFailure)
  yield takeEvery(BUY_ITEM_FAILURE, handleBuyItemFailure)
  yield takeEvery(FETCH_ITEMS_FAILURE, handleFetchAssetsFailure)
  yield takeEvery(FETCH_NFTS_FAILURE, handleFetchAssetsFailure)
  yield takeEvery(toastDispatchableActionsChannel, handleToastTryAgainActionChannel)
  yield takeEvery(BULK_PICK_SUCCESS, handleBulkPickUnpickSuccess)
  yield takeEvery(BULK_PICK_FAILURE, handleBulkPickUnpickFailure)
  yield takeEvery(BUY_ITEM_CROSS_CHAIN_SUCCESS, handleBuyItemCrossChainSuccess)
  yield takeEvery(PLACE_BID_SUCCESS, handlePlaceBidSuccess)
  yield takeEvery(CREATE_ORDER_SUCCESS, handleCreateOrderSuccess)

  function* handleToastTryAgainActionChannel(action: DispatchableFromToastActions) {
    yield put(action)
    yield put(hideAllToasts())
  }
}

function* handleClaimNameSuccess() {
  yield put(showToast(getNameClaimSuccessToast()))
}

function* handleStoreUpdateSuccess() {
  yield put(showToast(getStoreUpdateSuccessToast()))
}

function* handleRemoveRentalSuccess() {
  yield put(showToast(getListingRemoveSuccessToast()))
}

function* handleClaimLandBackSuccess() {
  yield put(showToast(getLandClaimedBackSuccessToast()))
}

function* handleUpsertRentalSuccess(action: UpsertRentalSuccessAction) {
  yield put(showToast(getUpsertRentalSuccessToast(action.payload.nft, action.payload.operationType)))
}

function* handleUpdateListSuccess(action: UpdateListSuccessAction) {
  yield put(showToast(getUpdateListSuccessToast(action.payload.list), 'bottom center'))
}

function* handleDeleteListSuccess(action: DeleteListSuccessAction) {
  yield put(showToast(getDeleteListSuccessToast(action.payload.list), 'bottom center'))
}

function* handleDeleteListFailure(action: DeleteListFailureAction) {
  yield put(showToast(getDeleteListFailureToast(action.payload.list), 'bottom center'))
}

function* handleBuyNFTWithCardFailure() {
  yield put(showToast(getBuyNFTWithCardErrorToast(), 'bottom center'))
}

function* handleExecuteOrderFailure(action: ExecuteOrderFailureAction) {
  const { silent, error } = action.payload
  if (!silent) {
    const toast =
      error === LISTING_UNAVAILABLE_ERROR
        ? getListingUnavailableToast()
        : error === LISTING_CHANGED_ERROR
          ? getListingChangedToast()
          : getExecuteOrderFailureToast()
    yield put(showToast(toast, 'bottom center'))
  }
}

// Only this failure has a toast: buying an item had none, and every other failure keeps that behaviour.
function* handleBuyItemFailure(action: BuyItemFailureAction) {
  if (action.payload.error === ITEM_CHANGED_ERROR) {
    yield put(showToast(getItemChangedToast(), 'bottom center'))
  }
}

function* handleFetchAssetsFailure(action: FetchItemsFailureAction | FetchNFTsFailureAction) {
  const { error } = action.payload
  if (error !== FETCH_ITEMS_CANCELLED_ERROR_MESSAGE) {
    yield put(showToast(getFetchAssetsFailureToast(error), 'bottom right'))
  }
}

function* handleBulkPickUnpickSuccess(action: BulkPickUnpickSuccessAction) {
  const { item, pickedFor, unpickedFrom } = action.payload
  yield put(hideAllToasts())
  yield put(showToast(getBulkPickItemSuccessToast(item, pickedFor, unpickedFrom), 'bottom center'))
}

function* handleBulkPickUnpickFailure(action: BulkPickUnpickFailureAction) {
  const { item, pickedFor, unpickedFrom } = action.payload
  yield put(hideAllToasts())
  yield put(showToast(getBulkPickItemFailureToast(item, pickedFor, unpickedFrom), 'bottom center'))
}

function* handleBuyItemCrossChainSuccess(action: BuyItemCrossChainSuccessAction) {
  yield put(
    showToast(
      getCrossChainTransactionSuccessToast(
        getTransactionHref({
          txHash: action.payload[TRANSACTION_ACTION_FLAG].hash,
          crossChainProviderType: action.payload[TRANSACTION_ACTION_FLAG].crossChainProviderType
        })
      )
    )
  )
}

function* handlePlaceBidSuccess(action: PlaceBidSuccessAction) {
  const { asset } = action.payload
  const isBidsOffchainEnabled: boolean = yield select(getIsBidsOffChainEnabled)
  if (isBidsOffchainEnabled) {
    yield put(showToast(getBidPlacedSuccessToast(asset), 'bottom right'))
  }
}

function* handleCreateOrderSuccess(action: CreateOrderSuccessAction) {
  const { nft } = action.payload
  const isOffchainPublicNFTOrdersEnabled: boolean = yield select(getIsOffchainPublicNFTOrdersEnabled)
  if (isOffchainPublicNFTOrdersEnabled) {
    yield put(showToast(getCreateOrderSuccessToast(nft), 'bottom right'))
  }
}

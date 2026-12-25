import { useCallback } from 'react'
import { useDispatch, useSelector } from 'react-redux'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { BID_CHANGED_ERROR } from '../../utils/reviewedTrade'
import { clearBidError } from './actions'
import { getError } from './selectors'

/**
 * Why a bid could not be accepted, for the modal that confirms the acceptance.
 *
 * When the marketplace is already authorized there is no authorization step to show the failure, so the
 * confirmation modal shows it. The error is shared by every bid action, so the modal clears it when it
 * opens and only shows what failed while it was open.
 */
export function useAcceptBidError(): { acceptBidError: string | null; clearAcceptBidError: () => void } {
  const dispatch = useDispatch()
  const error = useSelector(getError)
  const clearAcceptBidError = useCallback(() => {
    dispatch(clearBidError())
  }, [dispatch])

  return {
    acceptBidError: error === BID_CHANGED_ERROR ? t('bid.changed_since_reviewed') : error,
    clearAcceptBidError
  }
}

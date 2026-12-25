import { ReactNode } from 'react'
import { Provider } from 'react-redux'
import { act, renderHook } from '@testing-library/react'
import { Store } from 'redux'
import { Bid } from '@dcl/schemas'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { BID_CHANGED_ERROR } from '../../utils/reviewedTrade'
import { initTestStore } from '../store'
import { acceptBidFailure } from './actions'
import { useAcceptBidError } from './hooks'

describe('when using the accept bid error hook', () => {
  let store: Store
  let bid: Bid

  function renderAcceptBidError() {
    return renderHook(() => useAcceptBidError(), {
      wrapper: ({ children }: { children: ReactNode }) => <Provider store={store}>{children}</Provider>
    })
  }

  beforeEach(() => {
    store = initTestStore({})
    bid = { id: 'a-bid-id' } as Bid
  })

  describe('and no bid action has failed', () => {
    it('should have no error', () => {
      const { result } = renderAcceptBidError()
      expect(result.current.acceptBidError).toBeNull()
    })
  })

  describe('and the bid was refused because its trade is not the one behind it', () => {
    it('should have the translated explanation as the error', () => {
      const { result } = renderAcceptBidError()
      act(() => {
        store.dispatch(acceptBidFailure(bid, BID_CHANGED_ERROR))
      })
      expect(result.current.acceptBidError).toBe(t('bid.changed_since_reviewed'))
      expect(result.current.acceptBidError).not.toBe(BID_CHANGED_ERROR)
    })
  })

  describe('and accepting the bid failed for another reason', () => {
    it('should have the message of the failure as the error', () => {
      const { result } = renderAcceptBidError()
      act(() => {
        store.dispatch(acceptBidFailure(bid, 'anError'))
      })
      expect(result.current.acceptBidError).toBe('anError')
    })
  })

  describe('and the error is cleared', () => {
    it('should have no error', () => {
      const { result } = renderAcceptBidError()
      act(() => {
        store.dispatch(acceptBidFailure(bid, 'anError'))
      })
      act(() => {
        result.current.clearAcceptBidError()
      })
      expect(result.current.acceptBidError).toBeNull()
    })
  })
})

import { getDefaultState } from '../../tests/defaultStore'
import { campaignThemeEvent, ThemeEvent } from '../features/campaignEvent'
import { getCampaignThemeEvent } from '../features/selectors'
import { RootState } from '../reducer'
import { INITIAL_STATE } from './reducer'
import { getData, getError, getLoading, getState, getThemeEventItems, isThemeEventSettled } from './selectors'

jest.mock('../features/selectors', () => ({ getCampaignThemeEvent: jest.fn() }))

const eventTag = 'MVMF22'
const eventContracts = ['0x1', '0x2']

let state: RootState

beforeEach(() => {
  const defaultState = getDefaultState()
  state = {
    ...defaultState,
    event: {
      ...INITIAL_STATE,
      data: {
        [eventTag]: eventContracts
      },
      error: 'anError',
      loading: []
    }
  }
})

describe("when getting the events's state", () => {
  it('should return the state', () => {
    expect(getState(state)).toEqual(state.event)
  })
})

describe('when getting the data of the state', () => {
  it('should return the data', () => {
    expect(getData(state)).toEqual(state.event.data)
  })
})

describe('when getting the error of the state', () => {
  it('should return the error message', () => {
    expect(getError(state)).toEqual(state.event.error)
  })
})

describe('when getting the loading state of the state', () => {
  it('should return the loading state', () => {
    expect(getLoading(state)).toEqual(state.event.loading)
  })
})

describe('when getting the items of the running theme event', () => {
  let event: ThemeEvent

  beforeEach(() => {
    event = { ...(campaignThemeEvent('holidays') as ThemeEvent), items: ['0xabc-0', '0xabc-1'] }
    ;(getCampaignThemeEvent as unknown as jest.Mock).mockReturnValue(event)
  })

  describe('and its tagged collections have been looked up', () => {
    beforeEach(() => {
      state = { ...state, event: { ...state.event, taggedItems: { jollydays: ['0xdef-0', '0xabc-1'] } } }
    })

    it('should list the items it names, then the tagged ones, each once', () => {
      expect(getThemeEventItems(state)).toEqual(['0xabc-0', '0xabc-1', '0xdef-0'])
    })

    it('should report the event as settled', () => {
      expect(isThemeEventSettled(state)).toBe(true)
    })
  })

  describe('and its tagged collections have not been looked up yet', () => {
    it('should list only the items it names', () => {
      expect(getThemeEventItems(state)).toEqual(['0xabc-0', '0xabc-1'])
    })

    it('should report the event as not settled', () => {
      expect(isThemeEventSettled(state)).toBe(false)
    })
  })

  describe('and no theme event is running', () => {
    beforeEach(() => {
      ;(getCampaignThemeEvent as unknown as jest.Mock).mockReturnValue(null)
    })

    it('should list no items and report nothing to wait for', () => {
      expect(getThemeEventItems(state)).toEqual([])
      expect(isThemeEventSettled(state)).toBe(true)
    })
  })
})

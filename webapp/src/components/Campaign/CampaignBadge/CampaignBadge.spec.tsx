import { screen } from '@testing-library/react'
import { campaignThemeEvent, ThemeEvent } from '../../../modules/features/campaignEvent'
import { builderAPI } from '../../../modules/vendor/decentraland/builder/api'
import { renderWithProviders } from '../../../utils/test'
import CampaignBadge from './CampaignBadge'
import { Props } from './CampaignBadge.types'

jest.mock('../../../modules/vendor/decentraland/builder/api', () => ({
  builderAPI: { fetchAddressesByTag: jest.fn() }
}))

const CONTRACT = '0xabc0000000000000000000000000000000000001'

let props: Props

const renderBadge = () => renderWithProviders(<CampaignBadge {...props} />)

afterEach(() => {
  jest.resetAllMocks()
})

describe('when the running theme ships its own event', () => {
  let event: ThemeEvent

  beforeEach(() => {
    event = { ...(campaignThemeEvent('holidays') as ThemeEvent), items: [`${CONTRACT}-2`] }
    props = { isCampaignBrowserEnabled: true, campaignTag: 'halloween', themeEvent: event, contract: CONTRACT, itemId: '2' }
  })

  describe('and the item is one the event names', () => {
    it('should show the event badge, linking to the whole event rather than to one collection', () => {
      renderBadge()
      expect(screen.getByRole('link', { name: /JollyDays/ }).getAttribute('href')).not.toContain('contracts')
    })

    it('should not ask the builder which collections a CMS tag covers', () => {
      renderBadge()
      expect(builderAPI.fetchAddressesByTag).not.toHaveBeenCalled()
    })
  })

  describe('and the item is another one from the same collection', () => {
    beforeEach(() => {
      props = { ...props, itemId: '3' }
    })

    it('should show no badge', () => {
      renderBadge()
      expect(screen.queryByRole('link')).not.toBeInTheDocument()
    })
  })

  describe('and the asset has no item id', () => {
    beforeEach(() => {
      props = { ...props, itemId: null }
    })

    it('should show no badge', () => {
      renderBadge()
      expect(screen.queryByRole('link')).not.toBeInTheDocument()
    })
  })
})

describe('when the CMS campaign decides the event', () => {
  beforeEach(() => {
    props = { isCampaignBrowserEnabled: true, campaignTag: 'halloween', themeEvent: null, contract: CONTRACT, itemId: '2' }
    ;(builderAPI.fetchAddressesByTag as jest.Mock).mockResolvedValueOnce([CONTRACT])
  })

  it('should show the campaign tag as the badge once the builder lists the collection under it', async () => {
    renderBadge()
    expect(await screen.findByRole('link', { name: /halloween/ })).toBeInTheDocument()
  })
})

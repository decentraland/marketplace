import { Network } from '@dcl/schemas'
import { Asset } from '../../../../../modules/asset/types'
import { renderWithProviders } from '../../../../../utils/test'
import { BuyWithCryptoButton } from './BuyWithCryptoButton'

jest.mock(
  '../../../../../modules/asset/utils',
  () =>
    ({
      ...jest.requireActual('../../../../../modules/asset/utils'),
      isNFT: jest.fn().mockReturnValue(false)
    }) as unknown
)

const asset = { category: 'ens' } as Asset

const renderButton = (props: Partial<React.ComponentProps<typeof BuyWithCryptoButton>> = {}) =>
  renderWithProviders(<BuyWithCryptoButton asset={asset} onClick={jest.fn()} {...props} />)

describe('BuyWithCryptoButton', () => {
  describe('when the MANA network is not specified', () => {
    it('should keep showing the Polygon MANA icon', () => {
      const { container } = renderButton()

      expect(container.querySelector('.mana .matic')).not.toBeNull()
      expect(container.querySelector('.mana .ethereum')).toBeNull()
    })
  })

  describe('when the MANA spent is on Ethereum', () => {
    it('should show the Ethereum MANA icon instead of the Polygon one', () => {
      const { container } = renderButton({ network: Network.ETHEREUM })

      expect(container.querySelector('.mana .ethereum')).not.toBeNull()
      expect(container.querySelector('.mana .matic')).toBeNull()
    })
  })
})

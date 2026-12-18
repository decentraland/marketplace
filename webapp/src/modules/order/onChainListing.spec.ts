import { ethers } from 'ethers'
import { ChainId, Network } from '@dcl/schemas'
import { getNetworkProvider } from 'decentraland-dapps/dist/lib/eth'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { sendTransaction } from 'decentraland-dapps/dist/modules/wallet/utils'
import { ContractName, getContract } from 'decentraland-transactions'
import { assertNoOnChainListing, cancelOnChainListing, readOnChainListing } from './onChainListing'

jest.mock('decentraland-dapps/dist/lib/eth')
jest.mock('decentraland-dapps/dist/modules/wallet/utils', () => ({ sendTransaction: jest.fn() }))

const owner = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'
const nft = {
  chainId: ChainId.MATIC_MAINNET,
  network: Network.MATIC as const,
  contractAddress: '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb',
  tokenId: '123456789012345678901234567890123456789012345678901234567890'
}
const order = {
  id: ethers.utils.id('previous'),
  seller: owner.toUpperCase(),
  nftAddress: nft.contractAddress.toUpperCase(),
  price: ethers.utils.parseEther('5.25'),
  expiresAt: ethers.BigNumber.from(5000)
}
const reviewed = { market: 'Polygon V2' as const, id: order.id, price: order.price.toString() }
const orderByAssetId = jest.fn()
const waitForTransaction = jest.fn()

beforeEach(() => {
  jest.clearAllMocks()
  orderByAssetId.mockResolvedValue(order)
  waitForTransaction.mockResolvedValue({ status: 1 })
  ;(getNetworkProvider as jest.Mock).mockResolvedValue({})
  ;(sendTransaction as jest.Mock).mockResolvedValue('hash')
  jest.spyOn(ethers.providers, 'Web3Provider').mockImplementation(
    () =>
      ({
        getBlock: jest.fn().mockResolvedValue({ timestamp: 4000 }),
        waitForTransaction
      }) as unknown as ethers.providers.Web3Provider
  )
  jest.spyOn(ethers, 'Contract').mockImplementation(() => ({ orderByAssetId }) as unknown as ethers.Contract)
})

afterEach(() => {
  jest.restoreAllMocks()
})

describe('when the owner has a previous listing', () => {
  it.each([
    [ChainId.ETHEREUM_MAINNET, Network.ETHEREUM, ContractName.Marketplace, 'Ethereum'],
    [ChainId.MATIC_MAINNET, Network.MATIC, ContractName.Marketplace, 'Polygon V1'],
    [ChainId.MATIC_MAINNET, Network.MATIC, ContractName.MarketplaceV2, 'Polygon V2']
  ] as const)('should use the marketplace on chain %s and retain the exact token ID', async (chainId, network, name, version) => {
    const asset = { ...nft, chainId, network }
    const market = getContract(name, chainId)
    const selected = { ...reviewed, market: version }
    await expect(readOnChainListing(asset, owner, version)).resolves.toEqual(selected)
    expect(ethers.Contract).toHaveBeenCalledWith(market.address, market.abi, expect.anything())
    await expect(cancelOnChainListing(asset, owner, selected)).resolves.toBe(true)
    expect(orderByAssetId).toHaveBeenCalledWith(nft.contractAddress, nft.tokenId)
    expect(orderByAssetId).toHaveBeenCalledTimes(2)
    expect(sendTransaction).toHaveBeenCalledTimes(1)
    expect(sendTransaction).toHaveBeenCalledWith(market, 'cancelOrder', nft.contractAddress, nft.tokenId)
    expect(waitForTransaction).toHaveBeenCalledWith('hash', 1, 120000)
  })

  it.each([
    { id: ethers.constants.HashZero },
    { seller: nft.contractAddress },
    { nftAddress: owner },
    { expiresAt: ethers.BigNumber.from(4000) }
  ])('should ignore an absent, mismatched or expired order %p', async change => {
    orderByAssetId.mockResolvedValue({ ...order, ...change })
    await expect(readOnChainListing(nft, owner, 'Polygon V2')).resolves.toBeNull()
    await expect(assertNoOnChainListing(nft, owner)).resolves.toBeUndefined()
    await expect(cancelOnChainListing(nft, owner, reviewed)).resolves.toBe(false)
    expect(sendTransaction).not.toHaveBeenCalled()
  })

  it.each([{ id: ethers.utils.id('replacement') }, { price: ethers.utils.parseEther('9') }])(
    'should abort when the order changed %p',
    async change => {
      orderByAssetId.mockResolvedValue({ ...order, ...change })
      await expect(cancelOnChainListing(nft, owner, reviewed)).resolves.toBe(false)
      expect(sendTransaction).not.toHaveBeenCalled()
    }
  )

  it('should block a new trade even when the only previous order is on Polygon V1', async () => {
    const v1 = getContract(ContractName.Marketplace, nft.chainId)
    jest.spyOn(ethers, 'Contract').mockImplementation(
      address =>
        ({
          orderByAssetId: jest.fn().mockResolvedValue(address === v1.address ? order : { ...order, id: ethers.constants.HashZero })
        }) as unknown as ethers.Contract
    )
    await expect(assertNoOnChainListing(nft, owner)).rejects.toThrow(t('previous_listing.active'))
  })

  it('should reject a cancellation for a marketplace on another chain', async () => {
    await expect(cancelOnChainListing(nft, owner, { ...reviewed, market: 'Ethereum' })).rejects.toThrow()
    expect(sendTransaction).not.toHaveBeenCalled()
  })

  it('should block a new trade while the previous order exists', async () => {
    await expect(assertNoOnChainListing(nft, owner)).rejects.toThrow(t('previous_listing.active'))
  })

  it('should block a new trade if the RPC fails', async () => {
    orderByAssetId.mockRejectedValueOnce(new Error('offline'))
    await expect(assertNoOnChainListing(nft, owner)).rejects.toThrow(t('previous_listing.check_failed'))
  })

  it('should reject a reverted cancellation', async () => {
    waitForTransaction.mockResolvedValueOnce({ status: 0 })
    await expect(cancelOnChainListing(nft, owner, reviewed)).rejects.toThrow()
  })
})

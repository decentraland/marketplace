import { ChainId } from '@dcl/schemas'
import { Item } from '../modules/item/types'
import { NFT } from '../modules/nft/types'
import { hasStolenParcel, isStolenNFT, isStolenToken, STOLEN_NFT_KEYS } from './stolenNfts'

const [chainId, contractAddress, tokenId] = STOLEN_NFT_KEYS.find(key => key.startsWith('1:'))!.split(':')

function makeNFT(overrides: Partial<NFT> = {}): NFT {
  return { chainId: Number(chainId), contractAddress, tokenId, ...overrides } as NFT
}

describe('isStolenNFT', () => {
  describe('when the NFT is in the stolen list', () => {
    it('should return true', () => {
      expect(isStolenNFT(makeNFT())).toBe(true)
    })
  })

  describe('when the contract address is in uppercase', () => {
    it('should return true', () => {
      expect(isStolenNFT(makeNFT({ contractAddress: contractAddress.toUpperCase().replace('0X', '0x') }))).toBe(true)
    })
  })

  describe('when the same token is on another chain', () => {
    it('should return false', () => {
      expect(isStolenNFT(makeNFT({ chainId: ChainId.MATIC_MAINNET }))).toBe(false)
    })
  })

  describe('when the token id is not in the stolen list', () => {
    it('should return false', () => {
      expect(isStolenNFT(makeNFT({ tokenId: '0' }))).toBe(false)
    })
  })

  describe('when the NFT is an Estate', () => {
    const estateContract = '0x959e104e1a4db6317fa58f8295f586e1a978c297'

    function makeEstate(parcels: { x: number; y: number }[], estateChainId = ChainId.ETHEREUM_MAINNET): NFT {
      return {
        chainId: estateChainId,
        contractAddress: estateContract,
        tokenId: '6528',
        data: { estate: { size: parcels.length, parcels, description: null } }
      } as unknown as NFT
    }

    describe('and it wraps a stolen LAND', () => {
      it('should return true', () => {
        expect(
          isStolenNFT(
            makeEstate([
              { x: 1, y: 1 },
              { x: -149, y: 22 }
            ])
          )
        ).toBe(true)
      })
    })

    describe('and it wraps a LAND from the Estate #4302 or #5608 thefts', () => {
      it('should return true even if the Estate token id is not in the stolen list', () => {
        expect(isStolenNFT({ ...makeEstate([{ x: -139, y: -42 }]), tokenId: '1' } as NFT)).toBe(true)
        expect(isStolenNFT({ ...makeEstate([{ x: 93, y: 56 }]), tokenId: '1' } as NFT)).toBe(true)
      })
    })

    describe('and none of its LANDs were stolen', () => {
      it('should return false', () => {
        expect(
          isStolenNFT(
            makeEstate([
              { x: -149, y: 23 },
              { x: 22, y: -149 }
            ])
          )
        ).toBe(false)
      })
    })

    describe('and it was dissolved', () => {
      it('should return false', () => {
        expect(isStolenNFT(makeEstate([]))).toBe(false)
      })
    })

    describe('and it is on another chain', () => {
      it('should return false', () => {
        expect(isStolenNFT(makeEstate([{ x: -149, y: 22 }], ChainId.ETHEREUM_SEPOLIA))).toBe(false)
      })
    })
  })

  describe('when the asset is an item', () => {
    it('should return false', () => {
      expect(isStolenNFT({ chainId: Number(chainId), contractAddress, itemId: tokenId } as unknown as Item)).toBe(false)
    })
  })

  describe('when the asset is null or undefined', () => {
    it('should return false', () => {
      expect(isStolenNFT(null)).toBe(false)
      expect(isStolenNFT(undefined)).toBe(false)
    })
  })
})

describe('isStolenToken', () => {
  describe('when the chain, contract and token id match a stolen NFT', () => {
    it('should return true', () => {
      expect(isStolenToken(chainId, contractAddress, tokenId)).toBe(true)
    })
  })

  describe('when the token is not in the stolen list', () => {
    it('should return false', () => {
      expect(isStolenToken(chainId, contractAddress, '0')).toBe(false)
    })
  })
})

describe('hasStolenParcel', () => {
  describe('when one of the coordinates is a stolen LAND', () => {
    it('should return true for every stolen LAND, also with string coordinates', () => {
      const stolenParcels: [number, number][] = [
        [-149, 22],
        [-142, 109],
        [-127, -76],
        [-69, -83],
        [-58, -113],
        [-32, 118],
        [39, 70],
        [40, -6],
        [64, -23],
        [137, 45],
        [23, -69],
        [-140, -43],
        [-139, -43],
        [-138, -43],
        [-140, -42],
        [-139, -42],
        [-138, -42],
        [93, 55],
        [93, 56]
      ]
      stolenParcels.forEach(([x, y]) => {
        expect(hasStolenParcel(ChainId.ETHEREUM_MAINNET, [{ x, y }])).toBe(true)
        expect(hasStolenParcel(String(ChainId.ETHEREUM_MAINNET), [{ x: String(x), y: String(y) }])).toBe(true)
      })
    })
  })

  describe('when none of the coordinates is a stolen LAND', () => {
    it('should return false', () => {
      expect(hasStolenParcel(ChainId.ETHEREUM_MAINNET, [{ x: 0, y: 0 }])).toBe(false)
    })
  })
})

describe('STOLEN_NFT_KEYS', () => {
  it('should contain the 1520 reported tokens as chainId:contract:tokenId keys', () => {
    expect(STOLEN_NFT_KEYS).toHaveLength(1520)
    STOLEN_NFT_KEYS.forEach(key => {
      const parts = key.split(':')
      expect(parts).toHaveLength(3)
      expect(parts[1]).toMatch(/^0x[0-9a-f]{40}$/)
    })
  })
})

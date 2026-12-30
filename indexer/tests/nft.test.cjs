'use strict'

// Regression tests for the NFT Transfer handler (src/handlers/nft.ts).
//
// The indexer is an AssemblyScript subgraph with no test framework of its own,
// so these tests run the real handler source under Node: the TypeScript type
// annotations are stripped and the file is loaded as an ES module whose
// imports (Graph bindings, generated entities and helper modules) are replaced
// with small in-memory fakes.
//
// Run from the repository root:
//   node --experimental-vm-modules --test indexer/tests/nft.test.cjs

const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { stripTypeScriptTypes } = require('node:module')

const HANDLER_PATH = path.join(__dirname, '..', 'src', 'handlers', 'nft.ts')

const NULL_ADDRESS = '0x0000000000000000000000000000000000000000'
const LAND_REGISTRY = '0x00000000000000000000000000000000000000a1'
const ESTATE_REGISTRY = '0x00000000000000000000000000000000000000a2'
const DCL_REGISTRAR = '0x00000000000000000000000000000000000000a3'
const WEARABLE_COLLECTION = '0x00000000000000000000000000000000000000a4'

const SELLER = '0x0000000000000000000000000000000000000b01'
const BUYER = '0x0000000000000000000000000000000000000b02'
const FRIEND = '0x0000000000000000000000000000000000000b03'
const OTHER_FRIEND = '0x0000000000000000000000000000000000000b04'

// ---------------------------------------------------------------------------
// Fake @graphprotocol/graph-ts values
// ---------------------------------------------------------------------------

class BigInt {
  constructor(value) {
    this.value = globalThis.BigInt(value)
  }
  static fromI32(value) {
    return new BigInt(value)
  }
  plus(other) {
    return new BigInt(this.value + other.value)
  }
  toString() {
    return this.value.toString()
  }
  toI32() {
    return Number(this.value)
  }
}

class Address {
  constructor(hex) {
    this.hex = hex.toLowerCase()
  }
  toHexString() {
    return this.hex
  }
  toHex() {
    return this.hex
  }
}

function big(value) {
  return BigInt.fromI32(value)
}

// Compares fake BigInts (and plain values) by content.
function plain(value) {
  return value instanceof BigInt ? value.toString() : value
}

// ---------------------------------------------------------------------------
// Fake Graph store with the same partial-update semantics as graph-node:
// `new Entity(id)` starts empty, `save()` writes only the fields that were set
// on that instance (an explicit null overwrites, an unset field is kept) and
// `load()` returns a copy of everything stored.
// ---------------------------------------------------------------------------

function createStore() {
  const tables = new Map()

  function table(type) {
    if (!tables.has(type)) tables.set(type, new Map())
    return tables.get(type)
  }

  function entityClass(type) {
    class Entity {
      constructor(id) {
        const fields = { id }
        return new Proxy(this, {
          get(target, key) {
            if (key === 'save') return () => save(type, fields)
            if (key === '__fields') return fields
            if (typeof key === 'symbol' || key in target) return target[key]
            return Object.prototype.hasOwnProperty.call(fields, key)
              ? fields[key]
              : null
          },
          set(_target, key, value) {
            fields[key] = value
            return true
          }
        })
      }
      static load(id) {
        const stored = table(type).get(id)
        if (!stored) return null
        const entity = new Entity(id)
        Object.assign(entity.__fields, stored)
        return entity
      }
    }
    Object.defineProperty(Entity, 'name', { value: type })
    return Entity
  }

  function save(type, fields) {
    const rows = table(type)
    const stored = rows.get(fields.id) || {}
    rows.set(fields.id, Object.assign({}, stored, fields))
  }

  return {
    entityClass,
    get(type, id) {
      return table(type).get(id)
    },
    seed(type, id, fields) {
      table(type).set(id, Object.assign({ id }, fields))
    }
  }
}

// ---------------------------------------------------------------------------
// Load the real handler with faked imports
// ---------------------------------------------------------------------------

const handlerSource = stripTypeScriptTypes(
  fs.readFileSync(HANDLER_PATH, 'utf8'),
  { mode: 'strip' }
)

function buildFakes(store) {
  const entities = {
    NFT: store.entityClass('NFT'),
    Parcel: store.entityClass('Parcel'),
    Estate: store.entityClass('Estate'),
    Order: store.entityClass('Order'),
    ENS: store.entityClass('ENS'),
    Wearable: store.entityClass('Wearable'),
    Count: store.entityClass('Count'),
    Account: store.entityClass('Account')
  }

  const categories = {
    PARCEL: 'parcel',
    ESTATE: 'estate',
    WEARABLE: 'wearable',
    ENS: 'ens'
  }

  const addresses = {
    Null: NULL_ADDRESS,
    LANDRegistry: LAND_REGISTRY,
    EstateRegistry: ESTATE_REGISTRY,
    DCLRegistrar: DCL_REGISTRAR
  }

  const calls = { transferOrder: [] }

  return {
    calls,
    modules: {
      '@graphprotocol/graph-ts': { BigInt },
      '../entities/templates/ERC721/ERC721': { Transfer: class Transfer {} },
      '../entities/schema': entities,
      '../modules/nft': {
        isMint: event => event.params.from.toHexString() == addresses.Null,
        getNFTId: (category, contractAddress, tokenId) =>
          category + '-' + contractAddress + '-' + tokenId,
        getTokenURI: event =>
          'https://example.com/token/' + event.params.tokenId.toString(),
        cancelActiveOrder: () => false,
        clearNFTOrderProperties: nft => nft,
        handleTransferOrder: (oldNFT, to) => {
          calls.transferOrder.push({ oldNFT, to })
        }
      },
      '../modules/category': {
        getCategory: contractAddress => {
          if (contractAddress == addresses.LANDRegistry)
            return categories.PARCEL
          if (contractAddress == addresses.EstateRegistry)
            return categories.ESTATE
          if (contractAddress == addresses.DCLRegistrar) return categories.ENS
          return categories.WEARABLE
        }
      },
      '../modules/estate': {
        buildEstateFromNFT: nft => {
          const estate = new entities.Estate(nft.id)
          estate.owner = nft.owner
          estate.size = 0
          return estate
        },
        getEstateImage: estate => 'estate-image-' + estate.id
      },
      '../modules/count': {
        buildCountFromNFT: () => new entities.Count('all')
      },
      '../modules/parcel': {
        buildParcelFromNFT: nft => {
          const parcel = new entities.Parcel(nft.id)
          parcel.owner = nft.owner
          parcel.x = big(1)
          parcel.y = big(2)
          return parcel
        },
        getAdjacentToRoad: () => false,
        getDistanceToPlaza: () => 10,
        getParcelImage: parcel => 'parcel-image-' + parcel.id,
        getParcelText: () => '1,2',
        isInBounds: () => true
      },
      '../modules/wearable': {
        buildWearableFromNFT: nft => {
          const wearable = new entities.Wearable(nft.id)
          wearable.owner = nft.owner
          wearable.name = 'Hat'
          wearable.category = 'hat'
          wearable.bodyShapes = []
          wearable.rarity = 'common'
          return wearable
        },
        getWearableImage: wearable => 'wearable-image-' + wearable.id,
        isWearableHead: () => true,
        isWearableAccessory: () => false
      },
      '../modules/ens': {
        buildENSFromNFT: nft => {
          const ens = new entities.ENS(nft.id)
          ens.owner = nft.owner
          return ens
        }
      },
      '../modules/utils': {
        toLowerCase: value => value.toLowerCase()
      },
      '../modules/category/categories': categories,
      '../data/addresses': addresses,
      '../modules/account': {
        createOrLoadAccount: address => {
          const account = new entities.Account(address.toHexString())
          account.address = address
          account.save()
          return account
        }
      }
    }
  }
}

async function loadHandler(store) {
  const fakes = buildFakes(store)
  const context = vm.createContext({})
  const handlerModule = new vm.SourceTextModule(handlerSource, {
    identifier: HANDLER_PATH,
    context
  })

  await handlerModule.link(specifier => {
    const exports = fakes.modules[specifier]
    if (!exports) {
      throw new Error('No fake for import "' + specifier + '"')
    }
    const names = Object.keys(exports)
    return new vm.SyntheticModule(
      names,
      function() {
        for (const name of names) this.setExport(name, exports[name])
      },
      { identifier: specifier, context }
    )
  })
  await handlerModule.evaluate()

  return {
    handleTransfer: handlerModule.namespace.handleTransfer,
    calls: fakes.calls
  }
}

async function setup() {
  const store = createStore()
  const { handleTransfer, calls } = await loadHandler(store)
  return { store, handleTransfer, calls }
}

function transfer({ contract, tokenId, from, to, timestamp }) {
  return {
    address: new Address(contract),
    params: {
      from: new Address(from),
      to: new Address(to),
      tokenId: big(tokenId)
    },
    block: { timestamp: big(timestamp) }
  }
}

// ---------------------------------------------------------------------------
// Fixtures
// ---------------------------------------------------------------------------

const CASES = [
  { category: 'parcel', entity: 'Parcel', contract: LAND_REGISTRY },
  { category: 'estate', entity: 'Estate', contract: ESTATE_REGISTRY },
  { category: 'wearable', entity: 'Wearable', contract: WEARABLE_COLLECTION },
  { category: 'ens', entity: 'ENS', contract: DCL_REGISTRAR }
]

const MINTED_AT = 1000
const SOLD_AT = 2000
const TRANSFERRED_AT = 3000
const SALES = 2
const VOLUME = 123

function nftIdFor({ category, contract }, tokenId) {
  return category + '-' + contract + '-' + tokenId
}

// Stores an NFT that was minted and later sold twice, as the mint handler and
// the sale analytics (src/modules/analytics) would have left it.
function seedSoldNFT(store, testCase, tokenId) {
  const id = nftIdFor(testCase, tokenId)
  store.seed('NFT', id, {
    tokenId: big(tokenId),
    owner: BUYER,
    contractAddress: new Address(testCase.contract),
    category: testCase.category,
    createdAt: big(MINTED_AT),
    updatedAt: big(SOLD_AT),
    transferredAt: big(SOLD_AT),
    soldAt: big(SOLD_AT),
    sales: SALES,
    volume: big(VOLUME),
    searchText: 'kept'
  })
  store.seed(testCase.entity, id, { owner: BUYER, kept: 'metadata' })
  return id
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

test('preserves sale metrics across a plain transfer', async t => {
  for (const testCase of CASES) {
    await t.test(testCase.category, async () => {
      const { store, handleTransfer } = await setup()
      const id = seedSoldNFT(store, testCase, 7)

      handleTransfer(
        transfer({
          contract: testCase.contract,
          tokenId: 7,
          from: BUYER,
          to: FRIEND,
          timestamp: TRANSFERRED_AT
        })
      )

      const nft = store.get('NFT', id)
      assert.equal(nft.sales, SALES, 'sales count was reset by the transfer')
      assert.equal(
        plain(nft.volume),
        String(VOLUME),
        'sale volume was reset by the transfer'
      )
      assert.equal(
        plain(nft.soldAt),
        String(SOLD_AT),
        'last sale time was cleared by the transfer'
      )

      assert.equal(nft.owner, FRIEND)
      assert.equal(plain(nft.transferredAt), String(TRANSFERRED_AT))
      assert.equal(plain(nft.updatedAt), String(TRANSFERRED_AT))
      assert.equal(plain(nft.createdAt), String(MINTED_AT))
      assert.equal(nft.searchText, 'kept')

      const categoryEntity = store.get(testCase.entity, id)
      assert.equal(categoryEntity.owner, FRIEND)
      assert.equal(categoryEntity.kept, 'metadata')
    })
  }
})

test('preserves sale metrics across consecutive transfers', async () => {
  const testCase = CASES[2]
  const { store, handleTransfer } = await setup()
  const id = seedSoldNFT(store, testCase, 8)

  handleTransfer(
    transfer({
      contract: testCase.contract,
      tokenId: 8,
      from: BUYER,
      to: FRIEND,
      timestamp: TRANSFERRED_AT
    })
  )
  handleTransfer(
    transfer({
      contract: testCase.contract,
      tokenId: 8,
      from: FRIEND,
      to: OTHER_FRIEND,
      timestamp: TRANSFERRED_AT + 1
    })
  )

  const nft = store.get('NFT', id)
  assert.equal(nft.sales, SALES)
  assert.equal(plain(nft.volume), String(VOLUME))
  assert.equal(plain(nft.soldAt), String(SOLD_AT))
  assert.equal(nft.owner, OTHER_FRIEND)
  assert.equal(plain(nft.transferredAt), String(TRANSFERRED_AT + 1))
})

test('keeps an unsold NFT unsold after a plain transfer', async () => {
  const testCase = CASES[0]
  const { store, handleTransfer } = await setup()
  const id = nftIdFor(testCase, 9)
  store.seed('NFT', id, {
    tokenId: big(9),
    owner: SELLER,
    category: testCase.category,
    createdAt: big(MINTED_AT),
    soldAt: null,
    sales: 0,
    volume: big(0)
  })

  handleTransfer(
    transfer({
      contract: testCase.contract,
      tokenId: 9,
      from: SELLER,
      to: FRIEND,
      timestamp: TRANSFERRED_AT
    })
  )

  const nft = store.get('NFT', id)
  assert.equal(nft.sales, 0)
  assert.equal(plain(nft.volume), '0')
  assert.equal(nft.soldAt, null)
  assert.equal(nft.owner, FRIEND)
})

test('passes the stored NFT to the order transfer logic', async () => {
  const testCase = CASES[1]
  const { store, handleTransfer, calls } = await setup()
  const id = seedSoldNFT(store, testCase, 10)

  handleTransfer(
    transfer({
      contract: testCase.contract,
      tokenId: 10,
      from: BUYER,
      to: FRIEND,
      timestamp: TRANSFERRED_AT
    })
  )

  assert.equal(calls.transferOrder.length, 1)
  assert.equal(calls.transferOrder[0].oldNFT.id, id)
  assert.equal(calls.transferOrder[0].to.toHexString(), FRIEND)
})

test('initialises sale metrics when an NFT is minted', async t => {
  for (const testCase of CASES) {
    await t.test(testCase.category, async () => {
      const { store, handleTransfer, calls } = await setup()
      const id = nftIdFor(testCase, 11)

      handleTransfer(
        transfer({
          contract: testCase.contract,
          tokenId: 11,
          from: NULL_ADDRESS,
          to: SELLER,
          timestamp: MINTED_AT
        })
      )

      const nft = store.get('NFT', id)
      assert.ok(nft, 'minted NFT was not saved')
      assert.ok(
        Object.prototype.hasOwnProperty.call(nft, 'soldAt'),
        'soldAt was not initialised'
      )
      assert.equal(nft.soldAt, null)
      assert.equal(nft.sales, 0)
      assert.equal(plain(nft.volume), '0')
      assert.equal(nft.owner, SELLER)
      assert.equal(plain(nft.createdAt), String(MINTED_AT))
      assert.equal(plain(nft.transferredAt), String(MINTED_AT))
      assert.equal(plain(nft.updatedAt), String(MINTED_AT))
      assert.equal(calls.transferOrder.length, 0)

      assert.equal(store.get(testCase.entity, id).owner, SELLER)
    })
  }
})

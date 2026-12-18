import { useEffect, useState } from 'react'
import { ChainButton } from 'decentraland-dapps/dist/containers'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Button, Table } from 'decentraland-ui'
import {
  ListedNFT,
  ListingMarket,
  OnChainListing,
  listingMarkets,
  cancelOnChainListing,
  readOnChainListing
} from '../../../modules/order/onChainListing'
import { ListingPrice } from '../../ListingPrice'

type Props = { nft: ListedNFT; owner: string }
type Status = 'checking' | 'ready' | 'confirm' | 'pending' | 'unavailable' | 'failed' | 'changed' | 'cancelled'

export function PreviousListing({ nft, owner }: Props) {
  return (
    <>
      {listingMarkets(nft).map(market => (
        <PreviousListingRow key={market} nft={nft} owner={owner} market={market} />
      ))}
    </>
  )
}

function PreviousListingRow({ nft, owner, market }: Props & { market: ListingMarket }) {
  const { chainId, network, contractAddress, tokenId } = nft
  const [listing, setListing] = useState<OnChainListing | null>(null)
  const [status, setStatus] = useState<Status>('checking')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    setStatus('checking')
    void readOnChainListing({ chainId, network, contractAddress, tokenId }, owner, market).then(
      result => {
        if (active) {
          setListing(result)
          setStatus('ready')
        }
      },
      () => active && setStatus('unavailable')
    )
    return () => {
      active = false
    }
  }, [chainId, network, contractAddress, tokenId, owner, market, attempt])

  const cancel = async () => {
    if (!listing || status !== 'confirm') return
    setStatus('pending')
    try {
      const confirmed = await cancelOnChainListing(nft, owner, listing)
      setStatus(confirmed ? 'cancelled' : 'changed')
    } catch {
      setStatus('failed')
    }
  }

  if (status === 'checking' || (status === 'ready' && !listing)) return null

  return (
    <Table.Row>
      <Table.Cell colSpan={5}>
        <div className="previousListing" role="status">
          <div>
            <div className="previousListingPrice">
              <strong>
                {t('previous_listing.title')} · {market}
              </strong>
              {listing && status !== 'changed' && status !== 'cancelled' && status !== 'unavailable' && (
                <ListingPrice price={listing.price} network={network} inline showTooltip />
              )}
            </div>
            {t(`previous_listing.${status}`)}
          </div>
          {status === 'ready' && (
            <Button size="small" inverted onClick={() => setStatus('confirm')}>
              {t('previous_listing.remove')}
            </Button>
          )}
          {status === 'confirm' && (
            <div className="previousListingActions">
              <Button size="small" basic onClick={() => setStatus('ready')}>
                {t('previous_listing.keep')}
              </Button>
              <ChainButton size="small" primary chainId={chainId} onClick={cancel}>
                {t('previous_listing.remove')}
              </ChainButton>
            </div>
          )}
          {(status === 'unavailable' || status === 'failed' || status === 'changed') && (
            <Button size="small" inverted onClick={() => setAttempt(n => n + 1)}>
              {t('previous_listing.check')}
            </Button>
          )}
        </div>
      </Table.Cell>
    </Table.Row>
  )
}

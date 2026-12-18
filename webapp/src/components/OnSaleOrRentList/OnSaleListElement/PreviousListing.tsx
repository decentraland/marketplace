import { useEffect, useState } from 'react'
import { Order } from '@dcl/schemas'
import { ChainButton } from 'decentraland-dapps/dist/containers'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Button, Mobile, NotMobile, Table } from 'decentraland-ui'
import {
  ListedNFT,
  ListingMarket,
  OnChainListing,
  otherListingMarkets,
  cancelOnChainListing,
  readOnChainListing
} from '../../../modules/order/onChainListing'
import { ListingPrice } from '../../ListingPrice'
import './OnSaleListElement.css'

type Props = { nft: ListedNFT; owner: string; current?: Order | null; inline?: boolean }
type Status = 'checking' | 'ready' | 'confirm' | 'pending' | 'unavailable' | 'failed' | 'delayed' | 'changed' | 'cancelled'

export function PreviousListing({ nft, owner, current, inline }: Props) {
  return (
    <>
      {otherListingMarkets(nft, current).map(market => (
        <PreviousListingRow
          key={`${nft.chainId}:${nft.contractAddress}:${nft.tokenId}:${owner}:${market}`}
          inline={inline}
          nft={nft}
          owner={owner}
          market={market}
        />
      ))}
    </>
  )
}

function PreviousListingRow({ nft, owner, market, inline }: Props & { market: ListingMarket }) {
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
    } catch (error) {
      const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined
      if (code === 4001 || code === 'ACTION_REJECTED') {
        setStatus('ready')
      } else {
        setStatus(code === 'TIMEOUT' ? 'delayed' : 'failed')
      }
    }
  }

  if (status === 'checking' || (status === 'ready' && !listing)) return null

  const panel = (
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
        {inline && status === 'confirm' ? t('previous_listing.confirm_inline') : t(`previous_listing.${status}`)}
      </div>
      {status === 'ready' && (
        <Button type="button" size="small" inverted onClick={() => setStatus('confirm')}>
          {t('previous_listing.remove')}
        </Button>
      )}
      {status === 'confirm' && (
        <div className="previousListingActions">
          <Button type="button" size="small" basic onClick={() => setStatus('ready')}>
            {t('previous_listing.keep')}
          </Button>
          <ChainButton type="button" size="small" primary chainId={chainId} onClick={cancel}>
            {t('previous_listing.remove')}
          </ChainButton>
        </div>
      )}
      {(status === 'unavailable' || status === 'failed' || status === 'delayed' || status === 'changed') && (
        <Button type="button" size="small" inverted onClick={() => setAttempt(n => n + 1)}>
          {t('previous_listing.check')}
        </Button>
      )}
    </div>
  )
  if (inline) return panel
  return (
    <>
      <Mobile>{panel}</Mobile>
      <NotMobile>
        <Table.Row>
          <Table.Cell colSpan={5}>{panel}</Table.Cell>
        </Table.Row>
      </NotMobile>
    </>
  )
}

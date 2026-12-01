import React from 'react'
import { useSelector } from 'react-redux'
import { Link, matchPath, useLocation } from 'react-router-dom'
import classNames from 'classnames'
import { getAnalytics } from 'decentraland-dapps/dist/modules/analytics/utils'
import { getLocale } from 'decentraland-dapps/dist/modules/translation/selectors'
import { t } from 'decentraland-dapps/dist/modules/translation/utils'
import { Button } from 'decentraland-ui'
import { AssetType } from '../../../modules/asset/types'
import { themeEventImages } from '../../../modules/features/campaignEvent'
import { useIsIAP } from '../../../modules/iap/useIAP'
import { locations } from '../../../modules/routing/locations'
import { SortBy } from '../../../modules/routing/types'
import { VendorName } from '../../../modules/vendor'
import { Section } from '../../../modules/vendor/decentraland'
import { Props } from './CampaignArtBanner.types'
import styles from './CampaignArtBanner.module.css'

// The same landing the event's tab opens.
const EVENT_LOCATION = locations.campaign({
  section: Section.WEARABLES,
  vendor: VendorName.DECENTRALAND,
  page: 1,
  sortBy: SortBy.RECENTLY_LISTED,
  onlyOnSale: true,
  assetType: AssetType.ITEM
})

/**
 * The banner a bundled event ships, in place of the CMS one for the same slot. Its headline is lettering
 * inside the artwork, so the heading here is for assistive technology only.
 */
const CampaignArtBanner = ({ slot, theme, event }: Props) => {
  const locale = useSelector(getLocale)
  const { pathname } = useLocation()
  const isIAP = useIsIAP()
  const images = themeEventImages(event, locale)
  // No button on the event's own page, where it would lead, nor inside the iOS app, which hides the event's
  // tab as well.
  const showsCta = !isIAP && !matchPath(pathname, { path: locations.campaign() })

  // The event the CMS banner sends, with `target` added so presses on the button stay apart from clicks on
  // the art.
  const trackClick = (target: 'cta' | 'art') => {
    getAnalytics()?.track('CLICK_BANNER', { id: `theme-${theme}`, location: slot, target })
  }

  return (
    <section
      // The plain class is what the theme reads to tell a page that opens with a banner from one that does not.
      className={classNames('CampaignBanner', styles.banner)}
      data-testid="campaign-art-banner"
      style={{ '--banner-art': `url(${images.desktop})` } as React.CSSProperties}
    >
      <picture>
        <source media="(max-width: 767px)" srcSet={images.mobile} />
        <img className={styles.art} src={images.desktop} alt="" />
      </picture>
      {showsCta ? (
        // For pointer and touch only: the button stays the one link a keyboard or a screen reader meets, so
        // the destination is not announced twice.
        <Link
          className={styles.artLink}
          to={EVENT_LOCATION}
          aria-hidden
          tabIndex={-1}
          data-testid="campaign-art-banner-link"
          onClick={() => trackClick('art')}
        />
      ) : null}
      <div className={styles.inner} data-over-link={showsCta ? '' : undefined}>
        <h2 className={styles.headline}>{t(event.banner.headlineKey)}</h2>
        {showsCta ? (
          <Button
            as={Link}
            to={EVENT_LOCATION}
            // It navigates, so it is announced as a link; the library would call it a button.
            role="link"
            primary
            className={styles.cta}
            data-testid="campaign-art-banner-cta"
            onClick={() => trackClick('cta')}
          >
            {t(event.banner.ctaKey)}
          </Button>
        ) : null}
      </div>
    </section>
  )
}

export default React.memo(CampaignArtBanner)

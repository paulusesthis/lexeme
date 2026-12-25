import { appPages, type AppRoute } from '../../../types/routes'

export type LandingShowcaseRoute = Exclude<AppRoute, '/app/portfolio'>

/** The pages with a preview on the landing page. */
export const landingPages = appPages.filter(
  (page): page is { route: LandingShowcaseRoute; label: string } => page.route !== '/app/portfolio'
)

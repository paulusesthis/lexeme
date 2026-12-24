import { appPages, type AppRoute } from '../../../types/routes'

export type LandingShowcaseRoute = Exclude<AppRoute, '/app/portfolio'>

/** The five showcase pages as the landing names them: "Jobs & Logs" is just "Jobs" here. */
export const landingPages: { route: LandingShowcaseRoute; label: string }[] = appPages
  .filter((page): page is { route: LandingShowcaseRoute; label: string } => page.route !== '/app/portfolio')
  .map((page) => (page.route === '/app/jobs' ? { ...page, label: 'Jobs' } : page))

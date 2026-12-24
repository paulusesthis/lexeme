import { appPages } from '../../../types/routes'

/** The app pages as the landing names them: "Jobs & Logs" is just "Jobs" here. */
export const landingPages = appPages.map((page) => (page.route === '/app/jobs' ? { ...page, label: 'Jobs' } : page))

import { shortDate } from './dates'

export const dormantTip = (c: { wakes_on: string | null }) => (c.wakes_on ? `dormant until ${shortDate(c.wakes_on)}` : 'dormant')

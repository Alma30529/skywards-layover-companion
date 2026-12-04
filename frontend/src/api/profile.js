import { request } from './auth'

// US-12: points balance and ledger lines for the logged-in passenger
export const fetchLedger = () => request('GET', '/points/ledger')

// FR1.4: change the password of the logged-in user
export const changePassword = (currentPassword, newPassword) =>
  request('POST', '/auth/change-password', { currentPassword, newPassword })

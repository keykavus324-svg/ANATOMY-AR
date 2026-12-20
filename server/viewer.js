import { createHash } from 'node:crypto'

// A private browser capability: never store the raw identifier or any camera data.
export function viewer(req) {
  const match = /^Bearer ([a-f0-9-]{36,80})$/i.exec(req.headers.authorization || '')
  return match ? createHash('sha256').update(match[1]).digest('hex') : null
}

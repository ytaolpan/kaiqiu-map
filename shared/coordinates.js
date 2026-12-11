const DECIMAL_NUMBER = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i

function parseCoordinate(value, limit) {
  if (typeof value !== 'string' && typeof value !== 'number') return null
  const text = String(value).trim()
  if (!DECIMAL_NUMBER.test(text)) return null
  const number = Number(text)
  return Number.isFinite(number) && Math.abs(number) <= limit ? number : null
}

/** @returns {{lat: number, lng: number} | null} */
export function parseCoordinates(lat, lng) {
  const latitude = parseCoordinate(lat, 90)
  const longitude = parseCoordinate(lng, 180)
  return latitude === null || longitude === null ? null : { lat: latitude, lng: longitude }
}

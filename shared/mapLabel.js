/** @param {unknown} title @returns {string} */
export function mapLabelContent(title) {
  const value = String(title || '')
  const shortened = value.length > 12 ? value.slice(0, 12) + '…' : value
  return shortened.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character])
}

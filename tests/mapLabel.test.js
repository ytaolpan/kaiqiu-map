import { describe, expect, it } from 'vitest'
import { mapLabelContent } from '../shared/mapLabel.js'

describe('mapLabelContent', () => {
  it('escapes HTML special characters in a title', () => {
    expect(mapLabelContent(`<img & "' >`)).toBe('&lt;img &amp; &quot;&#39; &gt;')
  })

  it('truncates the raw title before escaping it', () => {
    expect(mapLabelContent('12345678901<more')).toBe('12345678901&lt;…')
  })

  it('preserves ordinary and empty titles', () => {
    expect(mapLabelContent('乒乓比赛')).toBe('乒乓比赛')
    expect(mapLabelContent('123456789012')).toBe('123456789012')
    expect(mapLabelContent(null)).toBe('')
  })

  it('escapes entity-looking input rather than interpreting it', () => {
    expect(mapLabelContent('&lt;script>')).toBe('&amp;lt;script&gt;')
  })
})

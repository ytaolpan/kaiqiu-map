import { describe, it, expect } from 'vitest'
import { predictRatingChange, isSinglesMatch, canPredictPlayerMatch } from '../shared/ratingPrediction.js'

describe('isSinglesMatch', () => {
  it('仅单打组适用普通单打预测', () => {
    expect(isSinglesMatch('单打')).toBe(true)
    expect(isSinglesMatch('双打')).toBe(false)
    expect(isSinglesMatch('团体')).toBe(false)
    expect(isSinglesMatch('')).toBe(false)
  })
})

describe('canPredictPlayerMatch', () => {
  it('团体赛仅对有个人 UID 的队员做个人单打理论预测', () => {
    expect(canPredictPlayerMatch('团体', { uid: '123' })).toBe(true)
    expect(canPredictPlayerMatch('团体', { uid: '0', rowType: 'team' })).toBe(false)
    expect(canPredictPlayerMatch('团体', { uid: '' })).toBe(false)
    expect(canPredictPlayerMatch('双打', { uid: '123' })).toBe(false)
  })
})

describe('predictRatingChange', () => {
  const bands = [[0, 8, 8], [12, 8, 8], [13, 7, 10], [37, 7, 10], [38, 6, 13], [62, 6, 13], [63, 5, 16], [87, 5, 16], [88, 4, 20], [112, 4, 20], [113, 3, 25], [137, 3, 25], [138, 2, 30], [162, 2, 30], [163, 2, 35], [187, 2, 35], [188, 1, 40], [212, 1, 40], [213, 1, 45], [237, 1, 45], [238, 0, 50], [400, 0, 50]]
  it.each(bands)('正确计算分差 %i 的胜负积分', (diff, expectedWin, expectedLose) => {
    expect(predictRatingChange(1600, 1600 - diff)).toEqual({ win: expectedWin, lose: -expectedLose })
    if (diff) expect(predictRatingChange(1600 - diff, 1600)).toEqual({ win: expectedLose, lose: -expectedWin || 0 })
  })
  it('未知、零分、新人或非整数积分不预测', () => {
    for (const value of [null, undefined, 0, -1, NaN, 1500.5, '1500']) {
      expect(predictRatingChange(value, 1500)).toBeNull()
      expect(predictRatingChange(1500, value)).toBeNull()
    }
  })
})

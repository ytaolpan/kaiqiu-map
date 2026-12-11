// shared/types.js
/**
 * @typedef {Object} MatchListItem 归一化后的赛事列表项
 * @property {string} eventid
 * @property {string} title
 * @property {string} province
 * @property {string} city
 * @property {string} starttime  "YYYY-MM-DD HH:mm" 原样
 * @property {string} deadline
 * @property {number} membernum
 * @property {number|null} juli  距离 km（上游随坐标计算）
 * @property {string} status     如 "报名中"/"报名已结束"
 * @property {string} arenaName
 * @property {number|null} lng
 * @property {number|null} lat
 * @property {string} poster
 */
/**
 * @typedef {Object} MatchGroup 归一化后的分组
 * @property {string} id
 * @property {string} name
 * @property {string} matchType  "单打"/"团体"/""（空=附加项如订餐酒店）
 * @property {number} point1     积分下限（0=无下限）
 * @property {number} point2     积分上限（0=无上限）
 * @property {string} condition  上游现成描述文本
 * @property {number} count      名额
 * @property {number} currCount  已报名
 * @property {number} cost
 * @property {number} age1
 * @property {number} age2
 * @property {number} sex
 */
/**
 * @typedef {Object} FilterState
 * @property {string} keyword
 * @property {string} status      'all' 或上游状态原文
 * @property {{preset:'next7'|'next30'|'custom'|'none', from:string|null, to:string|null}} time
 * @property {number|null} radiusKm  null=不限
 * @property {{type:'none'|'mine'|'range', myRating:number|null, min:number|null, max:number|null}} rating
 * @property {'starttime'|'juli'|'deadline'} sortKey
 * @property {'asc'|'desc'} sortDir
 */

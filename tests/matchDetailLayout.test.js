import { readFileSync } from 'node:fs'
import { parse } from '@vue/compiler-dom'
import { describe, expect, it } from 'vitest'

const source = readFileSync(new URL('../app/components/MatchDetailModal.vue', import.meta.url), 'utf8')
const template = source.match(/<template>\s*<Teleport[\s\S]*?<\/Teleport>\s*<\/template>/)?.[0]
const tree = parse(template)

function elements(node, ancestors = []) {
  const found = node.type === 1 ? [{ node, ancestors }] : []
  return found.concat((node.children || []).flatMap((child) => elements(child, [...ancestors, node])))
}
const all = elements(tree)
const hasClass = (node, name) => node.props?.some((prop) => prop.type === 6 && prop.name === 'class' && prop.value?.content.split(/\s+/).includes(name))

describe('赛事名单布局', () => {
  it('关闭按钮相对弹窗滚动区域保持可见', () => {
    expect(source).toMatch(/\.x\s*\{[^}]*position:\s*sticky/)
  })
  it('名单是独立区域，不嵌套在组别表格中', () => {
    const sections = all.filter(({ node }) => hasClass(node, 'members-panel'))
    expect(sections).toHaveLength(1)
    expect(sections[0].ancestors.some((node) => node.tag === 'table')).toBe(false)
    expect(sections[0].node.props.some((prop) => prop.type === 7 && prop.name === 'if' && prop.exp.content.includes('isMembersOpen(group.id)'))).toBe(true)
  })

  it('保留积分、参赛信息、预测及重试操作', () => {
    for (const text of ['member.number', 'member.name', 'member.score', 'member.initialScore', "scoreText(member.uid, 'currentScore')", 'sexLabel(member.sex)', 'member.paid', "predictionText(member, group, 'win')", "predictionText(member, group, 'lose')", 'loadPlayerScore(member.uid)', 'refreshGroupScores(group)', 'manualScore']) {
      expect(template).toContain(text)
    }
  })
})

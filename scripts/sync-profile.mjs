import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, writeFile, rename } from 'node:fs/promises'
import { dirname } from 'node:path'
import { loginKaiqiu, buildAuthHeaders } from '../server/utils/kaiqiuAuth.js'
import { fetchKaiqiu } from '../server/utils/upstream.js'
import { snapshotFile, snapshotFromLines, readProfileSnapshot } from '../server/utils/profileSnapshot.js'
import { readProfileWindow } from './read-profile.mjs'

async function main() {
  let lines
  try {
    const { stdout } = await promisify(execFile)('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', readProfileWindow], {
        windowsHide: true, timeout: 20000, env: Object.fromEntries(
          Object.entries(process.env).filter(([name]) => !/^(KAIQIU_|NUXT_|AMAP_)/i.test(name)))
      })
    lines = JSON.parse(stdout)
    if (!Array.isArray(lines)) throw new Error()
  } catch {
    throw new Error('请在 Windows 上打开一个开球网小程序窗口，进入“我的 → 我的积分”，将个人主页滚到顶部。需要 Windows 中文 OCR。')
  }
  let user, auth
  try {
    auth = await loginKaiqiu({ account: process.env.KAIQIU_ACCOUNT, password: process.env.KAIQIU_PASSWORD, openId: process.env.KAIQIU_OPEN_ID })
    user = await fetchKaiqiu('/user/get_userinfo', { method: 'POST', form: {}, headers: buildAuthHeaders(auth) })
  } catch {
    throw new Error('无法读取本人资料，请检查网络和登录配置。')
  }
  const result = snapshotFromLines(lines, user, auth.userId)
  const old = await readProfileSnapshot(auth.userId)
  if (old && old.date > result.date) throw new Error('小程序数据比本地记录旧，本次未保存。')
  await mkdir(dirname(snapshotFile), { recursive: true })
  const temp = snapshotFile + '.' + process.pid + '.tmp'
  await writeFile(temp, JSON.stringify(result), { mode: 0o600 })
  await rename(temp, snapshotFile)
  console.log('已同步小程序年度积分、历史最高和全国排名，数据日期 ' + result.date)
}

main().catch(error => { console.error(error.message); process.exitCode = 1 })

import { requireLocalAccountAccess } from '../../utils/localAccount.js'
import { getKaiqiuAuthProvider } from '../../utils/sharedKaiqiuAuth.js'
import { fetchOwnProfile, profileAvatar } from '../../utils/ownProfile.js'

let pending

export default defineEventHandler(async (event) => {
  requireLocalAccountAccess(event)

  try {
    const provider = getKaiqiuAuthProvider(useRuntimeConfig())
    pending ??= fetchOwnProfile(provider).then(async data => {
      if (data.details?.avatar) data.details.avatar = await profileAvatar(data.details.avatar)
      return data
    }).finally(() => { pending = null })
    return { ok: true, data: await pending }
  } catch (error) {
    return { ok: false, error: error?.name === 'MissingAuthConfigError'
      ? '请在项目 .env 中配置 KAIQIU_ACCOUNT 和 KAIQIU_PASSWORD，重启服务后再试。'
      : '无法读取个人信息，请检查开球网账号和网络后重试。' }
  }
})

import { createAuthProvider, loginKaiqiu } from './kaiqiuAuth.js'

let provider

export function getKaiqiuAuthProvider(config) {
  if (!provider) {
    provider = createAuthProvider({
      login: () => loginKaiqiu({
        account: config.kqAccount,
        password: config.kqPassword,
        openId: config.kqOpenId
      })
    })
  }
  return provider
}

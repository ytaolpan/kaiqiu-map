export default defineNuxtConfig({
  compatibilityDate: '2025-07-01',
  devtools: { enabled: false },
  // 本工具含个人账号积分接口，开发服务器默认只允许本机访问。
  devServer: { host: '127.0.0.1' },
  css: ['~/assets/css/main.css'],
  runtimeConfig: {
    kqAccount: process.env.KAIQIU_ACCOUNT || '',
    kqPassword: process.env.KAIQIU_PASSWORD || '',
    kqOpenId: process.env.KAIQIU_OPEN_ID || '',
    public: {
      amapKey: process.env.AMAP_KEY || '',
      amapSecret: process.env.AMAP_SECRET || ''
    }
  }
})

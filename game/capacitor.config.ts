import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.skillmahjong.game',
  appName: '技能麻将将',
  webDir: 'dist',
  // 电视系统 WebView 常偏旧：最低放到 55（网页侧另有兼容包），并把 App 标识带进 UA 方便识别
  android: { backgroundColor: '#04140f', minWebViewVersion: 55, appendUserAgent: 'SkillMahjongApp' },
};

export default config;

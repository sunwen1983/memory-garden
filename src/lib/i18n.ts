import type { GardenZone, GrowthStage, LocaleMode, MemoryKind, Season } from '../types';

export interface BilingualPair {
  en: string;
  zh: string;
}

export function pickText(pair: BilingualPair, locale: LocaleMode, sep = ' · '): string {
  if (locale === 'en') return pair.en;
  if (locale === 'zh') return pair.zh;
  if (!pair.zh) return pair.en;
  if (!pair.en) return pair.zh;
  if (pair.en === pair.zh) return pair.en;
  return `${pair.zh}${sep}${pair.en}`;
}

export const SEASON_LABELS: Record<Season, BilingualPair> = {
  spring: { en: 'Spring', zh: '春' },
  summer: { en: 'Summer', zh: '夏' },
  autumn: { en: 'Autumn', zh: '秋' },
  winter: { en: 'Winter', zh: '冬' },
};

export const STAGE_LABELS: Record<GrowthStage, BilingualPair> = {
  0: { en: 'Sprout', zh: '新芽' },
  1: { en: 'Seedling', zh: '幼苗' },
  2: { en: 'Blooming', zh: '绽放' },
  3: { en: 'Mature', zh: '繁茂' },
  4: { en: 'Evergreen', zh: '常青' },
};

export const KIND_LABELS: Record<MemoryKind, BilingualPair> = {
  photo: { en: 'Photo · Shrub', zh: '照片 · 花灌木' },
  voice: { en: 'Voice · Reeds', zh: '语音 · 风铃草' },
  note: { en: 'Note · Herb', zh: '手记 · 香草牌' },
  milestone: { en: 'Milestone · Tree', zh: '里程碑 · 大树' },
};

export const ZONE_LABELS: Record<GardenZone, BilingualPair> = {
  path: { en: 'Stone Path', zh: '石径' },
  bed: { en: 'Garden Bed', zh: '花床' },
  grove: { en: 'Milestone Grove', zh: '纪念林' },
  pond: { en: 'Pond Edge', zh: '池畔' },
};

export const UI_COPY = {
  appTitle: { en: 'Memory Garden', zh: '记忆花园' },
  tagline: {
    en: 'Photos sit in a camera roll. Memories should grow somewhere.',
    zh: '照片静躺在相册里，而记忆应当在某处生长。',
  },
  plantMemory: { en: 'Plant a Memory', zh: '种下记忆' },
  plantHere: { en: 'Plant here', zh: '种在这里' },
  today: { en: 'Today', zh: '今日' },
  dusk: { en: 'Dusk', zh: '暮色' },
  daylight: { en: 'Daylight', zh: '日光' },
  anniversaryBloom: { en: 'Anniversary Bloom', zh: '周年盛放' },
  plantedOn: { en: 'Planted', zh: '种于' },
  growthStage: { en: 'Growth', zh: '生长阶段' },
  location: { en: 'Place', zh: '位置' },
  wateringsCount: { en: 'Waterings', zh: '浇水记录' },
  waterPlaceholder: {
    en: 'Add a note to nurture this memory…',
    zh: '添一句新感悟，为这段记忆浇水……',
  },
  waterSubmit: { en: 'Water', zh: '浇水' },
  wateredToast: { en: 'Watered — growth nurtured', zh: '已浇水，记忆更茁壮' },
  fullyGrown: { en: 'Fully grown', zh: '已完全成长' },
  demoVoiceBadge: {
    en: 'Demo voice transcript (synthetic — record your own when planting)',
    zh: '示例语音文字稿（虚构示例——种下新记忆时可真实录音）',
  },
  transcriptOnlyBadge: {
    en: 'Voice note transcript (no audio clip attached)',
    zh: '语音文字稿（未附音频）',
  },
  plantedBy: { en: 'Planted by', zh: '记录人' },
  occupiedSpot: { en: '(occupied)', zh: '（已有植物）' },
  micUnavailable: {
    en: 'Microphone recording is unavailable in this browser; upload an audio file instead.',
    zh: '当前浏览器不支持录音，可改为上传音频文件。',
  },
  micDenied: {
    en: 'Microphone permission denied; you can still upload audio or add a transcript.',
    zh: '未获得麦克风权限，仍可上传音频或填写文字稿。',
  },
  demoFooter: {
    en: 'Synthetic Demo Garden · Maple Creek Fictional Family (local-only, no real people or cloud uploads)',
    zh: '虚构示例花园 · 枫溪示范家庭（仅本地运行，不含真实人物或云端上传）',
  },
  resetDemo: { en: 'Reset Demo', zh: '重置示例' },
  tapHint: {
    en: 'Tap any plant to revisit · Click an empty stone ring to plant there',
    zh: '点击植物重温记忆 · 点击空石环直接栽种',
  },
  firstVisitHintTitle: {
    en: 'Plant anywhere in the garden',
    zh: '在花园里随处种下记忆',
  },
  firstVisitHintBody: {
    en: 'Tap any stone ring or garden bed to plant a memory, or tap an existing plant to revisit it.',
    zh: '点击空石环或任意草地花床即可种下记忆，点击已有植物重温故事。',
  },
  firstVisitHintDismiss: { en: 'Got it', zh: '知道了' },
  close: { en: 'Close', zh: '关闭' },
  plantSubmit: { en: 'Plant Sprout', zh: '种下新芽' },
  cancel: { en: 'Cancel', zh: '取消' },
  kindLabel: { en: 'Memory Kind', zh: '记忆类型' },
  titleEnLabel: { en: 'Title (English)', zh: '英文标题' },
  titleCnLabel: { en: 'Title (Chinese)', zh: '中文标题' },
  bodyEnLabel: { en: 'Story / Note (English)', zh: '英文记忆正文' },
  bodyCnLabel: { en: 'Story / Note (Chinese)', zh: '中文记忆正文' },
  anchorLabel: { en: 'Choose a Spot in the Garden', zh: '选择花园里的位置' },
  photoUploadLabel: { en: 'Photo (stored locally)', zh: '上传照片（仅存本地）' },
  voiceRecordLabel: { en: 'Voice Memo (record or upload)', zh: '语音备忘（录音或上传）' },
  startRecording: { en: 'Record Voice', zh: '开始录音' },
  stopRecording: { en: 'Stop Recording', zh: '停止录音' },
  recordingNow: { en: 'Recording…', zh: '录音中……' },
  voiceReady: { en: 'Voice memo attached', zh: '已附上语音' },
  transcriptLabel: { en: 'Transcript / Summary (optional)', zh: '语音文字稿（可选）' },
  authorLabel: { en: 'Who planted this? (optional)', zh: '种植人（可选）' },
  signIn: { en: 'Sign in', zh: '登录' },
  signUp: { en: 'Create account', zh: '创建账号' },
  signOut: { en: 'Sign out', zh: '退出登录' },
  authEmailLabel: { en: 'Email', zh: '邮箱' },
  authPasswordLabel: { en: 'Password', zh: '密码' },
  authNameLabel: { en: 'Display name (optional)', zh: '显示名称（可选）' },
  authSigningIn: { en: 'Signing in…', zh: '正在登录……' },
  authSigningUp: { en: 'Creating account…', zh: '正在创建账号……' },
  authSwitchToSignUp: { en: 'New here? Create an account', zh: '还没有账号？创建一个' },
  authSwitchToSignIn: { en: 'Already have an account? Sign in', zh: '已有账号？去登录' },
  authSubtitle: {
    en: 'Sign in to keep your own private garden synced to AWS Amplify.',
    zh: '登录后即可将你的私人花园同步至 AWS Amplify。',
  },
  authFailed: {
    en: 'Authentication failed. Please check your details and try again.',
    zh: '认证失败，请检查输入信息后重试。',
  },
  cloudGardenFooter: {
    en: 'Personal Cloud Garden · Synced via AWS Amplify (photos & voice clips stay local in this preview)',
    zh: '个人云端花园 · 已通过 AWS Amplify 同步（当前预览版照片与语音仅保存在本地）',
  },
  emptyGardenHint: {
    en: 'Your garden is ready — tap + Plant a Memory or click any stone ring to begin.',
    zh: '你的花园已准备好——点击「种下记忆」或任意空石环开始栽种。',
  },
  cloudLoadFallback: {
    en: 'Could not reach the cloud backend; showing the demo garden for now.',
    zh: '暂时无法连接云端花园，先为你展示示例花园。',
  },
  eastGardenTitle: { en: 'East Garden', zh: '东园扩展' },
  eastGardenComingSoon: { en: 'Coming Soon', zh: '即将开放' },
  eastGardenBeaconLabel: {
    en: 'East Garden — Expansion coming soon',
    zh: '东园扩展 — 即将开放',
  },
  eastGardenTeaserBody: {
    en: 'When all 16 spots in this garden are filled, the gate beyond the arbor unlocks the East Garden with new family plots — coming soon.',
    zh: '当这座花园的 16 处位置全部种满后，花拱门外的小门将开启东园，带来全新家族花圃——即将开放。',
  },
  eastGardenFullBody: {
    en: 'All 16 spots are full! The East Garden expansion unlocks beyond the arbor soon — stay tuned for new family plots.',
    zh: '16 处位置已全部种满！花拱门外的东园扩展即将开放，敬请期待全新的家族花圃。',
  },
  eastGardenPlantedLabel: { en: 'Garden spots planted', zh: '当前花园已种位置' },
} as const;

export function formatDaysGrown(
  effectiveDays: number,
  wateringBonusDays: number,
  locale: LocaleMode,
): string {
  return pickText(
    {
      en: `${effectiveDays} ${effectiveDays === 1 ? 'day' : 'days'} grown${
        wateringBonusDays > 0 ? ` (+${wateringBonusDays}d watered)` : ''
      }`,
      zh: `已生长 ${effectiveDays} 天${
        wateringBonusDays > 0 ? `（含浇水 +${wateringBonusDays} 天）` : ''
      }`,
    },
    locale,
  );
}

export function formatDaysToNextStage(
  daysToNextStage: number,
  nextStage: GrowthStage | null,
  locale: LocaleMode,
): string {
  if (nextStage === null) {
    return pickText(UI_COPY.fullyGrown, locale);
  }
  return pickText(
    {
      en: `${daysToNextStage} ${daysToNextStage === 1 ? 'day' : 'days'} to ${STAGE_LABELS[nextStage].en}`,
      zh: `距${STAGE_LABELS[nextStage].zh}还差 ${daysToNextStage} 天`,
    },
    locale,
  );
}

export function formatWateringBonusHint(daysPerWatering: number, locale: LocaleMode): string {
  return pickText(
    {
      en: `Each watering adds +${daysPerWatering} days of growth`,
      zh: `每次浇水可加速生长 +${daysPerWatering} 天`,
    },
    locale,
  );
}

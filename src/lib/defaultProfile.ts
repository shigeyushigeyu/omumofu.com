// src/lib/defaultProfile.ts
// 初回ログイン時や仮名再生成用のランダム仮名・初期アイコン定義（Google等の実名は一切使用しない）

export interface DefaultAvatarPreset {
  id: string;
  animalLabel: string;
  url: string;
}

export const DEFAULT_AVATAR_PRESETS: DefaultAvatarPreset[] = [
  { id: 'penguin', animalLabel: 'ペンギン', url: '/assets/avatars/penguin.svg' },
  { id: 'bear', animalLabel: 'くまさん', url: '/assets/avatars/bear.svg' },
  { id: 'bunny', animalLabel: 'うさぎ', url: '/assets/avatars/bunny.svg' },
  { id: 'chick', animalLabel: 'ひよこ', url: '/assets/avatars/chick.svg' },
  { id: 'kitten', animalLabel: 'こねこ', url: '/assets/avatars/kitten.svg' },
  { id: 'sheep', animalLabel: 'ひつじ', url: '/assets/avatars/sheep.svg' },
];

const CUTE_PREFIXES = [
  'ふわふわ',
  'もふもふ',
  'すやすや',
  'ぽかぽか',
  'ぷにぷに',
  'ころころ',
  'ぬくぬく',
  'よちよち',
  'もちもち',
  'きらきら',
];

function hashUid(uid: string): number {
  let hash = 2166136261;
  for (let i = 0; i < uid.length; i++) {
    hash ^= uid.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/**
 * UIDから決定論的（同じUIDなら同時呼び出しでもブレない）な初期仮名と初期アイコンを生成
 * 例: "ふわふわペンギン#104" + "/assets/avatars/penguin.svg"
 */
export function generateInitialIdentityFromUid(uid: string): {
  displayName: string;
  profileImageUrl: string;
} {
  const h = hashUid(uid || String(Date.now()));
  const prefix = CUTE_PREFIXES[h % CUTE_PREFIXES.length];
  const preset = DEFAULT_AVATAR_PRESETS[(h >>> 4) % DEFAULT_AVATAR_PRESETS.length];
  const num = 100 + ((h >>> 8) % 900); // 100..999
  return {
    displayName: `${prefix}${preset.animalLabel}#${num}`,
    profileImageUrl: preset.url,
  };
}

/**
 * ユーザーがマイページ上で「別の仮名をランダム生成」ボタンを押したとき用
 */
export function generateRandomIdentity(): {
  displayName: string;
  profileImageUrl: string;
} {
  const prefix = CUTE_PREFIXES[Math.floor(Math.random() * CUTE_PREFIXES.length)];
  const preset = DEFAULT_AVATAR_PRESETS[Math.floor(Math.random() * DEFAULT_AVATAR_PRESETS.length)];
  const num = Math.floor(100 + Math.random() * 900);
  return {
    displayName: `${prefix}${preset.animalLabel}#${num}`,
    profileImageUrl: preset.url,
  };
}

// src/data/literatureThemes.ts

export const LITERATURE_THEME_ID = "literature";

export interface LiteratureIllustration {
  chapterIndex: number;
  chapterTitle: string;
  imagePath: string;
}

export interface LiteratureStory {
  id: string; // Firestore用ID（英数字のみ: galleryImages/literature_<id>）
  shelfId: string;
  title: string;
  shelfTitle: string;
  shelfEmoji: string;
  desc: string;
  url: string;
  coverImage: string;
  chapterCount: number;
  tags: string[];
  publishedAt: string;
  illustrations: LiteratureIllustration[];
}

export interface LiteratureShelf {
  id: string;
  title: string;
  desc: string;
  emoji: string;
  coverImage?: string;
  accentColor: string;
  stories: LiteratureStory[];
  comingSoonLabel?: string;
}

export const BUSINESSWOMAN_STORY: LiteratureStory = {
  id: "businesswoman",
  shelfId: "hitokuchi",
  title: "おむつ後輩さんの物語",
  shelfTitle: "おむもふひとくち物語",
  shelfEmoji: "🧸",
  desc: "職場で真面目に働く後輩さんの、誰にも言えない密かなおむつの秘密。日中の緊張がほどけ、安心感に包まれて解放されていく全12章の挿絵つき短編小説だよ。",
  url: "/literature/businesswoman",
  coverImage: "/assets/images/literature/businesswoman/1.webp",
  chapterCount: 12,
  tags: ["社会人ABDL", "オフィス勤務", "仕事と癒し", "安心感", "挿絵つき"],
  publishedAt: "2026-12-18",
  illustrations: [
    { chapterIndex: 0, chapterTitle: "第1章：緊張の朝", imagePath: "/assets/images/literature/businesswoman/1.webp" },
    { chapterIndex: 1, chapterTitle: "第2章：顧客対応の緊張", imagePath: "/assets/images/literature/businesswoman/2.webp" },
    { chapterIndex: 2, chapterTitle: "第3章：静かな癒し", imagePath: "/assets/images/literature/businesswoman/3.webp" },
    { chapterIndex: 3, chapterTitle: "第4章：再び仕事モード", imagePath: "/assets/images/literature/businesswoman/4.webp" },
    { chapterIndex: 4, chapterTitle: "第5章：束の間の解放", imagePath: "/assets/images/literature/businesswoman/5.webp" },
    { chapterIndex: 5, chapterTitle: "第6章：静かな開放", imagePath: "/assets/images/literature/businesswoman/6.webp" },
    { chapterIndex: 6, chapterTitle: "第7章：全てを脱ぎ捨てて", imagePath: "/assets/images/literature/businesswoman/7.webp" },
    { chapterIndex: 7, chapterTitle: "第8章：首輪と信頼", imagePath: "/assets/images/literature/businesswoman/8.webp" },
    { chapterIndex: 8, chapterTitle: "第9章：縛られる緊張と解放の予感", imagePath: "/assets/images/literature/businesswoman/9.webp" },
    { chapterIndex: 9, chapterTitle: "第10章：我慢の解放", imagePath: "/assets/images/literature/businesswoman/10.webp" },
    { chapterIndex: 10, chapterTitle: "第11章：解放と新たな安心", imagePath: "/assets/images/literature/businesswoman/11.webp" },
    { chapterIndex: 11, chapterTitle: "第12章：朝までの安らぎ", imagePath: "/assets/images/literature/businesswoman/12.webp" },
  ],
};

export const OFFICELADY_STORY: LiteratureStory = {
  id: "officelady",
  shelfId: "yumetsuzuri",
  title: "デスクの下のひみつ",
  shelfTitle: "おむもふ夢綴り",
  shelfEmoji: "🌙",
  desc: "今日もまた、この感覚と一緒に出勤してきた——。デスクで資料を開くフリをしながら、スカートの下に抱える大人用おむつのひみつと、落ち着かないのにやめられない午後の気持ちを綴る連載物語。",
  url: "/literature/officelady",
  coverImage: "/assets/images/literature/officelady/001.webp",
  chapterCount: 2,
  tags: ["社会人ABDL", "オフィス勤務", "OL", "ひみつ", "挿絵つき"],
  publishedAt: "2026-12-29",
  illustrations: [
    { chapterIndex: 0, chapterTitle: "第1章：出勤とひみつの感触（挿絵1）", imagePath: "/assets/images/literature/officelady/001.webp" },
    { chapterIndex: 0, chapterTitle: "第1章：出勤とひみつの感触（挿絵2）", imagePath: "/assets/images/literature/officelady/002.webp" },
    { chapterIndex: 1, chapterTitle: "第2章：午後三時のアクシデント（挿絵1）", imagePath: "/assets/images/literature/officelady/003.webp" },
    { chapterIndex: 1, chapterTitle: "第2章：午後三時のアクシデント（挿絵2）", imagePath: "/assets/images/literature/officelady/004.webp" },
  ],
};

export const LITERATURE_STORIES: LiteratureStory[] = [BUSINESSWOMAN_STORY, OFFICELADY_STORY];

export const LITERATURE_STORIES_MAP: Record<string, LiteratureStory> = Object.fromEntries(
  LITERATURE_STORIES.map((story) => [story.id, story])
);

export const LITERATURE_SHELVES: LiteratureShelf[] = [
  {
    id: "hitokuchi",
    title: "おむもふひとくち物語",
    desc: "ちいさくて可愛い短編小説の宝箱。読み切りで気軽に楽しめる、夢と優しさが詰まった物語たち。",
    emoji: "🧸",
    coverImage: BUSINESSWOMAN_STORY.coverImage,
    accentColor: "#ffe4ec",
    stories: [BUSINESSWOMAN_STORY],
  },
  {
    id: "yumetsuzuri",
    title: "おむもふ夢綴り",
    desc: "長く続く連載作品のページ。ゆらゆら揺れる夢のような物語が、少しずつ綴られていくよ。",
    emoji: "🌙",
    coverImage: OFFICELADY_STORY.coverImage,
    accentColor: "#e4f0ff",
    stories: [OFFICELADY_STORY],
  },
  {
    id: "shishu",
    title: "おむもふ詩集",
    desc: "ふわふわと舞う言葉たちの庭。リズムと感情が織りなす、やさしい詩とポエムの世界。",
    emoji: "🕊️",
    accentColor: "#e6faee",
    stories: [],
    comingSoonLabel: "詩集を準備中です",
  },
  {
    id: "omoidetsuzuri",
    title: "おむもふ思い出綴",
    desc: "あたたかくてほっこりする実話体験の記録。読者と作家の心がつながる、やわらかな記憶のページ。",
    emoji: "💌",
    accentColor: "#fff7d6",
    stories: [],
    comingSoonLabel: "体験談を準備中です",
  },
  {
    id: "yumekusou",
    title: "おむもふ夢空想",
    desc: "とろけるような妄想やファンタジーが広がる場所。自由に空想の翼を広げて、あなただけの夢を描いてね。",
    emoji: "☁️",
    accentColor: "#f2e8ff",
    stories: [],
    comingSoonLabel: "新作ファンタジーを準備中です",
  },
];

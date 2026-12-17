// src/lib/firestoreRest.ts
// Cloudflare Workers / SSR 環境で安全・高速に動作する標準 fetch ベースの Firestore REST 読み取りヘルパー

export interface SSRThread {
  id: string;
  title: string;
  authorId?: string;
  authorName?: string;
  createdAt?: string;
  latestPostAt?: string;
}

export interface SSRThreadPost {
  id: string;
  authorId?: string;
  authorName?: string;
  body: string;
  createdAt?: string;
}

export interface SSREvent {
  id: string;
  organizerId?: string;
  organizerName?: string;
  organizerAvatar?: string;
  title: string;
  description?: string;
  startDate?: string;
  endDate?: string;
  location?: string;
  coverImageUrl?: string;
  contents?: Array<{ id: string; type: 'text' | 'image'; value: string }>;
  maxAttendees?: number;
  currentAttendees?: number;
  status?: 'open' | 'full' | 'closed';
  likeCount?: number;
  commentCount?: number;
  createdAt?: string;
  updatedAt?: string;
}

export interface SSRPublicUser {
  uid: string;
  displayName: string;
  bio?: string;
  profileImageUrl?: string;
  kokoro?: string;
  tokimeki?: string[];
  tags?: string[];
  searchable: boolean;
}

function getBaseUrl(): string {
  const projectId = import.meta.env.PUBLIC_FIREBASE_PROJECT_ID || 'omumofu-app';
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
}

function parseFirestoreValue(val: any): any {
  if (!val || typeof val !== 'object') return undefined;
  if ('stringValue' in val) return val.stringValue;
  if ('integerValue' in val) return Number(val.integerValue);
  if ('doubleValue' in val) return Number(val.doubleValue);
  if ('booleanValue' in val) return Boolean(val.booleanValue);
  if ('timestampValue' in val) return val.timestampValue; // ISO 8601 string
  if ('nullValue' in val) return null;
  if ('arrayValue' in val) {
    const values = val.arrayValue?.values;
    return Array.isArray(values) ? values.map(parseFirestoreValue) : [];
  }
  if ('mapValue' in val) {
    return parseFirestoreFields(val.mapValue?.fields);
  }
  return undefined;
}

function parseFirestoreFields(fields: Record<string, any> | undefined): Record<string, any> {
  if (!fields) return {};
  const result: Record<string, any> = {};
  for (const [key, value] of Object.entries(fields)) {
    result[key] = parseFirestoreValue(value);
  }
  return result;
}

function extractDocId(name?: string): string {
  if (!name) return '';
  const parts = name.split('/');
  return parts[parts.length - 1] || '';
}

async function fetchJsonWithTimeout(url: string, init?: RequestInit, timeoutMs = 4000): Promise<any | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, signal: controller.signal });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * 掲示板の最新スレッド一覧をSSR取得（1サブリクエストのみ）
 */
export async function fetchRecentThreadsSSR(limitCount = 50): Promise<SSRThread[]> {
  const baseUrl = getBaseUrl();
  const rows = await fetchJsonWithTimeout(`${baseUrl}:runQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'threads' }],
        orderBy: [{ field: { fieldPath: 'latestPostAt' }, direction: 'DESCENDING' }],
        limit: limitCount,
      },
    }),
  });

  if (!Array.isArray(rows)) return [];

  const threads: SSRThread[] = [];
  for (const row of rows) {
    if (!row?.document) continue;
    const id = extractDocId(row.document.name);
    const data = parseFirestoreFields(row.document.fields);
    if (id && data.title) {
      threads.push({
        id,
        title: String(data.title),
        authorId: data.authorId ? String(data.authorId) : undefined,
        authorName: data.authorName ? String(data.authorName) : undefined,
        createdAt: data.createdAt ? String(data.createdAt) : undefined,
        latestPostAt: data.latestPostAt ? String(data.latestPostAt) : undefined,
      });
    }
  }
  return threads;
}

/**
 * スレッド詳細と直近の投稿一覧をSSR取得
 */
export async function fetchThreadWithPostsSSR(
  threadId: string,
  postLimit = 100
): Promise<{ thread: SSRThread; posts: SSRThreadPost[] } | null> {
  if (!threadId) return null;
  const baseUrl = getBaseUrl();
  const encodedId = encodeURIComponent(threadId);

  const [threadDoc, postRows] = await Promise.all([
    fetchJsonWithTimeout(`${baseUrl}/threads/${encodedId}`),
    fetchJsonWithTimeout(`${baseUrl}/threads/${encodedId}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'posts' }],
          orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
          limit: postLimit,
        },
      }),
    }),
  ]);

  if (!threadDoc?.fields) return null;
  const tData = parseFirestoreFields(threadDoc.fields);
  if (!tData.title) return null;

  const thread: SSRThread = {
    id: extractDocId(threadDoc.name) || threadId,
    title: String(tData.title),
    authorId: tData.authorId ? String(tData.authorId) : undefined,
    authorName: tData.authorName ? String(tData.authorName) : undefined,
    createdAt: tData.createdAt ? String(tData.createdAt) : undefined,
    latestPostAt: tData.latestPostAt ? String(tData.latestPostAt) : undefined,
  };

  const posts: SSRThreadPost[] = [];
  if (Array.isArray(postRows)) {
    for (const row of postRows) {
      if (!row?.document) continue;
      const pid = extractDocId(row.document.name);
      const pData = parseFirestoreFields(row.document.fields);
      if (pid && typeof pData.body === 'string') {
        posts.push({
          id: pid,
          authorId: pData.authorId ? String(pData.authorId) : undefined,
          authorName: pData.authorName ? String(pData.authorName) : undefined,
          body: pData.body,
          createdAt: pData.createdAt ? String(pData.createdAt) : undefined,
        });
      }
    }
  }
  // DESCENDING で直近 postLimit 件を取得したため昇順に戻す（クライアントの limitToLast と一致）
  posts.reverse();

  return { thread, posts };
}

/**
 * イベント詳細をSSR取得
 */
export async function fetchEventSSR(eventId: string): Promise<SSREvent | null> {
  if (!eventId) return null;
  const baseUrl = getBaseUrl();
  const doc = await fetchJsonWithTimeout(`${baseUrl}/events/${encodeURIComponent(eventId)}`);
  if (!doc?.fields) return null;

  const data = parseFirestoreFields(doc.fields);
  if (!data.title) return null;

  let organizerName: string | undefined;
  let organizerAvatar: string | undefined;
  if (data.organizerId) {
    const orgDoc = await fetchJsonWithTimeout(`${baseUrl}/users/${encodeURIComponent(String(data.organizerId))}`);
    if (orgDoc?.fields) {
      const orgData = parseFirestoreFields(orgDoc.fields);
      if (orgData.privacySettings?.searchable === true) {
        if (orgData.displayName) organizerName = String(orgData.displayName);
        if (orgData.profileImageUrl) organizerAvatar = String(orgData.profileImageUrl);
      }
    }
  }

  const contents = Array.isArray(data.contents)
    ? data.contents
        .filter((b: any) => b && (b.type === 'text' || b.type === 'image') && typeof b.value === 'string')
        .map((b: any, idx: number) => ({
          id: b.id ? String(b.id) : `block-${idx}`,
          type: b.type as 'text' | 'image',
          value: String(b.value),
        }))
    : [];

  return {
    id: extractDocId(doc.name) || eventId,
    organizerId: data.organizerId ? String(data.organizerId) : undefined,
    organizerName,
    organizerAvatar,
    title: String(data.title),
    description: data.description ? String(data.description) : undefined,
    startDate: data.startDate ? String(data.startDate) : undefined,
    endDate: data.endDate ? String(data.endDate) : undefined,
    location: data.location ? String(data.location) : undefined,
    coverImageUrl: data.coverImageUrl ? String(data.coverImageUrl) : undefined,
    contents,
    maxAttendees: typeof data.maxAttendees === 'number' ? data.maxAttendees : undefined,
    currentAttendees: typeof data.currentAttendees === 'number' ? data.currentAttendees : undefined,
    status: data.status,
    likeCount: typeof data.likeCount === 'number' ? data.likeCount : 0,
    commentCount: typeof data.commentCount === 'number' ? data.commentCount : 0,
    createdAt: data.createdAt ? String(data.createdAt) : undefined,
    updatedAt: data.updatedAt ? String(data.updatedAt) : undefined,
  };
}

/**
 * サイトマップ用：公開イベント一覧をSSR取得
 */
export async function fetchRecentEventsSSR(limitCount = 100): Promise<SSREvent[]> {
  const baseUrl = getBaseUrl();
  const rows = await fetchJsonWithTimeout(`${baseUrl}:runQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'events' }],
        orderBy: [{ field: { fieldPath: 'createdAt' }, direction: 'DESCENDING' }],
        limit: limitCount,
      },
    }),
  });

  if (!Array.isArray(rows)) return [];
  const events: SSREvent[] = [];
  for (const row of rows) {
    if (!row?.document) continue;
    const id = extractDocId(row.document.name);
    const data = parseFirestoreFields(row.document.fields);
    if (id && data.title) {
      events.push({
        id,
        organizerId: data.organizerId ? String(data.organizerId) : undefined,
        title: String(data.title),
        description: data.description ? String(data.description) : undefined,
        startDate: data.startDate ? String(data.startDate) : undefined,
        endDate: data.endDate ? String(data.endDate) : undefined,
        location: data.location ? String(data.location) : undefined,
        coverImageUrl: data.coverImageUrl ? String(data.coverImageUrl) : undefined,
        maxAttendees: typeof data.maxAttendees === 'number' ? data.maxAttendees : undefined,
        currentAttendees: typeof data.currentAttendees === 'number' ? data.currentAttendees : undefined,
        status: data.status,
        likeCount: typeof data.likeCount === 'number' ? data.likeCount : 0,
        commentCount: typeof data.commentCount === 'number' ? data.commentCount : 0,
        updatedAt: data.updatedAt ? String(data.updatedAt) : (data.createdAt ? String(data.createdAt) : undefined),
        createdAt: data.createdAt ? String(data.createdAt) : undefined,
      });
    }
  }
  return events;
}

/**
 * 公開ユーザープロフィールをSSR取得
 */
export async function fetchPublicUserSSR(userId: string): Promise<SSRPublicUser | null> {
  if (!userId) return null;
  const baseUrl = getBaseUrl();
  const doc = await fetchJsonWithTimeout(`${baseUrl}/users/${encodeURIComponent(userId)}`);
  if (!doc?.fields) return null;
  const data = parseFirestoreFields(doc.fields);
  const searchable = data.privacySettings?.searchable === true;
  if (!searchable) {
    return {
      uid: extractDocId(doc.name) || userId,
      displayName: 'おともだち',
      searchable: false,
    };
  }
  return {
    uid: extractDocId(doc.name) || userId,
    displayName: data.displayName ? String(data.displayName) : 'おともだち',
    bio: data.bio ? String(data.bio) : undefined,
    profileImageUrl: data.profileImageUrl ? String(data.profileImageUrl) : undefined,
    kokoro: data.kokoro ? String(data.kokoro) : undefined,
    tokimeki: Array.isArray(data.tokimeki) ? data.tokimeki.map(String) : undefined,
    tags: Array.isArray(data.tags) ? data.tags.map(String) : undefined,
    searchable: true,
  };
}

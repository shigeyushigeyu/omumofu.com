import { db } from './firebase';
import { auth } from './firebaseAuth';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  limitToLast,
  onSnapshot,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import type { GalleryImageStats, GalleryComment } from '../types/schema';

const GUEST_SECRET_STORAGE_KEY = 'omumofu_gallery_guest_secret_v1';
const GUEST_LIKES_STORAGE_KEY = 'omumofu_gallery_guest_likes_v1';

const toDate = (timestamp: any): Date => {
  if (timestamp && typeof timestamp.toDate === 'function') {
    return timestamp.toDate();
  }
  return new Date();
};

export function makeGalleryImageId(themeId: string, imageId: string): string {
  return `${themeId}_${imageId}`;
}

/**
 * Pure-JS SHA-256 fallback in case crypto.subtle is unavailable (e.g. non-localhost HTTP)
 */
function sha256HexPureJs(ascii: string): string {
  const rightRotate = (value: number, amount: number) => (value >>> amount) | (value << (32 - amount));
  const mathPow = Math.pow;
  const maxWord = mathPow(2, 32);
  let result = '';

  const words: number[] = [];
  const utf8 = unescape(encodeURIComponent(ascii));
  const asciiBitLength = utf8.length * 8;

  let hash: number[] = [];
  const k: number[] = [];
  let primeCounter = 0;

  const isComposite: Record<number, number> = {};
  for (let candidate = 2; primeCounter < 64; candidate++) {
    if (!isComposite[candidate]) {
      for (let i = 0; i < 313; i += candidate) {
        isComposite[i] = candidate;
      }
      hash[primeCounter] = (mathPow(candidate, 0.5) * maxWord) | 0;
      k[primeCounter++] = (mathPow(candidate, 1 / 3) * maxWord) | 0;
    }
  }

  let padded = utf8 + '\x80';
  while ((padded.length % 64) - 56) padded += '\x00';
  for (let i = 0; i < padded.length; i++) {
    const j = padded.charCodeAt(i);
    words[i >> 2] |= j << (((3 - i) % 4) * 8);
  }
  words[words.length] = (asciiBitLength / maxWord) | 0;
  words[words.length] = asciiBitLength;

  for (let j = 0; j < words.length; ) {
    const w = words.slice(j, (j += 16));
    const oldHash = hash.slice(0);

    for (let i = 0; i < 64; i++) {
      const w15 = w[i - 15];
      const w2 = w[i - 2];

      const a = hash[0];
      const e = hash[4];
      const temp1 =
        hash[7] +
        (rightRotate(e, 6) ^ rightRotate(e, 11) ^ rightRotate(e, 25)) +
        ((e & hash[5]) ^ (~e & hash[6])) +
        k[i] +
        (w[i] =
          i < 16
            ? w[i]
            : (w[i - 16] +
                (rightRotate(w15, 7) ^ rightRotate(w15, 18) ^ (w15 >>> 3)) +
                w[i - 7] +
                (rightRotate(w2, 17) ^ rightRotate(w2, 19) ^ (w2 >>> 10))) |
              0);
      const temp2 =
        (rightRotate(a, 2) ^ rightRotate(a, 13) ^ rightRotate(a, 22)) +
        ((a & hash[1]) ^ (a & hash[2]) ^ (hash[1] & hash[2]));

      hash = [(temp1 + temp2) | 0].concat(hash);
      hash[4] = (hash[4] + temp1) | 0;
      hash.pop();
    }

    for (let i = 0; i < 8; i++) {
      hash[i] = (hash[i] + oldHash[i]) | 0;
    }
  }

  for (let i = 0; i < 8; i++) {
    for (let j = 3; j + 1; j--) {
      const b = (hash[i] >> (j * 8)) & 255;
      result += (b < 16 ? '0' : '') + b.toString(16);
    }
  }
  return result.toLowerCase();
}

export async function sha256Hex(input: string): Promise<string> {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.subtle) {
    const bytes = new TextEncoder().encode(input);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('')
      .toLowerCase();
  }
  return sha256HexPureJs(input);
}

/**
 * ブラウザ単位の秘密ゲストトークン（32文字以上・暗号学的乱数）を取得または生成
 */
export function getOrCreateGuestSecret(): string {
  if (typeof window === 'undefined') return '';
  try {
    const existing = window.localStorage.getItem(GUEST_SECRET_STORAGE_KEY);
    if (existing && existing.length >= 32 && existing.length <= 128) {
      return existing;
    }
    const bytes = new Uint8Array(24); // 48 hex chars
    if (window.crypto?.getRandomValues) {
      window.crypto.getRandomValues(bytes);
    } else {
      for (let i = 0; i < bytes.length; i++) {
        bytes[i] = Math.floor(Math.random() * 256);
      }
    }
    const secret = Array.from(bytes)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
    window.localStorage.setItem(GUEST_SECRET_STORAGE_KEY, secret);
    return secret;
  } catch {
    // Private browsing fallback (session memory)
    if (!(window as any).__omumofuGuestSecret) {
      (window as any).__omumofuGuestSecret =
        Math.random().toString(36).slice(2) +
        Math.random().toString(36).slice(2) +
        Date.now().toString(36) +
        '0000000000000000';
    }
    return String((window as any).__omumofuGuestSecret).slice(0, 48);
  }
}

export function getGuestLikedMap(): Record<string, boolean> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(GUEST_LIKES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

export function setGuestLikedLocal(galleryImageId: string, liked: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    const map = getGuestLikedMap();
    if (liked) {
      map[galleryImageId] = true;
    } else {
      delete map[galleryImageId];
    }
    window.localStorage.setItem(GUEST_LIKES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage errors
  }
}

/**
 * テーマ（アルバム）内の全画像のいいね数・コメント数を1回のクエリで一括取得
 */
export async function fetchThemeGalleryStats(
  themeId: string
): Promise<Record<string, GalleryImageStats>> {
  const result: Record<string, GalleryImageStats> = {};
  if (!themeId) return result;
  try {
    const q = query(collection(db, 'galleryImages'), where('themeId', '==', themeId));
    const snap = await getDocs(q);
    snap.forEach((d) => {
      const data = d.data();
      result[d.id] = {
        id: d.id,
        themeId: String(data.themeId || themeId),
        imageId: String(data.imageId || ''),
        likeCount: typeof data.likeCount === 'number' ? data.likeCount : 0,
        commentCount: typeof data.commentCount === 'number' ? data.commentCount : 0,
        updatedAt: toDate(data.updatedAt),
      };
    });
  } catch (error) {
    console.warn('Error fetching theme gallery stats:', error);
  }
  return result;
}

/**
 * 単一画像の統計情報（いいね数・コメント数）を取得
 */
export async function fetchSingleGalleryImageStats(
  themeId: string,
  imageId: string
): Promise<GalleryImageStats> {
  const id = makeGalleryImageId(themeId, imageId);
  try {
    const snap = await getDoc(doc(db, 'galleryImages', id));
    if (snap.exists()) {
      const data = snap.data();
      return {
        id,
        themeId,
        imageId,
        likeCount: typeof data.likeCount === 'number' ? data.likeCount : 0,
        commentCount: typeof data.commentCount === 'number' ? data.commentCount : 0,
        updatedAt: toDate(data.updatedAt),
      };
    }
  } catch (error) {
    console.warn('Error fetching gallery image stats:', error);
  }
  return {
    id,
    themeId,
    imageId,
    likeCount: 0,
    commentCount: 0,
    updatedAt: new Date(),
  };
}

/**
 * 現在のユーザー（ログイン中または未ログインゲスト）がいいね済みか判定
 */
export async function checkGalleryImageHasLiked(
  themeId: string,
  imageId: string,
  uid?: string | null
): Promise<boolean> {
  const galleryImageId = makeGalleryImageId(themeId, imageId);
  if (uid) {
    try {
      const likeSnap = await getDoc(doc(db, 'galleryImages', galleryImageId, 'likes', `u_${uid}`));
      return likeSnap.exists() && likeSnap.data()?.liked === true;
    } catch (error) {
      console.warn('Error checking user gallery like:', error);
      return false;
    }
  }
  const map = getGuestLikedMap();
  return Boolean(map[galleryImageId]);
}

/**
 * ログインユーザー複数画像のいいね状態を必要分まとめて確認（いいね数が1以上の画像のみチェックして課金を節約）
 */
export async function checkUserLikedForImages(
  galleryImageIdsWithLikes: string[],
  uid: string
): Promise<Record<string, boolean>> {
  const likedMap: Record<string, boolean> = {};
  if (!uid || galleryImageIdsWithLikes.length === 0) return likedMap;

  await Promise.all(
    galleryImageIdsWithLikes.map(async (galleryImageId) => {
      try {
        const snap = await getDoc(doc(db, 'galleryImages', galleryImageId, 'likes', `u_${uid}`));
        if (snap.exists() && snap.data()?.liked === true) {
          likedMap[galleryImageId] = true;
        }
      } catch {
        // ignore single check failure
      }
    })
  );
  return likedMap;
}

async function resolveEffectiveUid(explicitUid?: string | null): Promise<string | null> {
  if (explicitUid) return explicitUid;
  if (auth.currentUser?.uid) return auth.currentUser.uid;
  if (typeof window !== 'undefined' && typeof auth.authStateReady === 'function') {
    try {
      await Promise.race([
        auth.authStateReady(),
        new Promise((resolve) => setTimeout(resolve, 1200)),
      ]);
    } catch {
      // ignore auth readiness errors and fall back to guest mode
    }
  }
  return auth.currentUser?.uid ?? null;
}

/**
 * 画像への「いいね」トグル（ログイン済み・未ログイン両方対応、アトミックバッチ書き込み）
 */
export async function toggleGalleryImageLike(
  themeId: string,
  imageId: string,
  targetLiked: boolean,
  uid?: string | null
): Promise<{ likeCount: number; liked: boolean }> {
  const effectiveUid = await resolveEffectiveUid(uid);
  const galleryImageId = makeGalleryImageId(themeId, imageId);
  const imageRef = doc(db, 'galleryImages', galleryImageId);

  let actorId: string;
  let likePayload: Record<string, any>;

  if (effectiveUid) {
    actorId = `u_${effectiveUid}`;
    likePayload = {
      actorType: 'user',
      userId: effectiveUid,
      liked: targetLiked,
      updatedAt: serverTimestamp(),
    };
  } else {
    const secret = getOrCreateGuestSecret();
    const hash = await sha256Hex(secret);
    actorId = `g_${hash}`;
    likePayload = {
      actorType: 'guest',
      secret,
      stateProof: `${targetLiked ? 'like' : 'unlike'}:${secret}`,
      liked: targetLiked,
      updatedAt: serverTimestamp(),
    };
  }

  const likeRef = doc(db, 'galleryImages', galleryImageId, 'likes', actorId);
  const imageSnap = await getDoc(imageRef);

  const batch = writeBatch(db);
  batch.set(likeRef, likePayload);

  let nextLikeCount = 0;

  if (!imageSnap.exists()) {
    if (!targetLiked) {
      if (!effectiveUid) setGuestLikedLocal(galleryImageId, false);
      return { likeCount: 0, liked: false };
    }
    nextLikeCount = 1;
    batch.set(imageRef, {
      themeId,
      imageId,
      likeCount: 1,
      commentCount: 0,
      lastActorId: actorId,
      updatedAt: serverTimestamp(),
    });
  } else {
    const data = imageSnap.data();
    const curLikes = typeof data.likeCount === 'number' ? data.likeCount : 0;
    nextLikeCount = targetLiked ? curLikes + 1 : Math.max(0, curLikes - 1);
    batch.update(imageRef, {
      likeCount: nextLikeCount,
      lastActorId: actorId,
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (err: any) {
    // 別タブ操作や localStorage 不一致で既に同じ liked 状態だった場合は最新状態へ自己修復する
    if (err?.code === 'permission-denied') {
      const freshStats = await fetchSingleGalleryImageStats(themeId, imageId);
      if (effectiveUid) {
        const actualLiked = await checkGalleryImageHasLiked(themeId, imageId, effectiveUid);
        return { likeCount: freshStats.likeCount, liked: actualLiked };
      } else {
        const syncedLiked = freshStats.likeCount > 0 ? targetLiked : false;
        setGuestLikedLocal(galleryImageId, syncedLiked);
        return { likeCount: freshStats.likeCount, liked: syncedLiked };
      }
    }
    throw err;
  }

  if (!effectiveUid) {
    setGuestLikedLocal(galleryImageId, targetLiked);
  }

  return { likeCount: nextLikeCount, liked: targetLiked };
}

/**
 * 画像へのコメント投稿（ログイン済みユーザーのみ）
 */
export async function createGalleryComment(
  themeId: string,
  imageId: string,
  authorId: string,
  content: string
): Promise<{ commentId: string; commentCount: number }> {
  const trimmed = content.trim();
  if (!trimmed) {
    throw new Error('コメントを入力してください');
  }
  if (trimmed.length > 1000) {
    throw new Error('コメントは1000文字以内で入力してください');
  }

  const galleryImageId = makeGalleryImageId(themeId, imageId);
  const imageRef = doc(db, 'galleryImages', galleryImageId);
  const commentRef = doc(collection(db, 'galleryImages', galleryImageId, 'comments'));

  const imageSnap = await getDoc(imageRef);
  const batch = writeBatch(db);

  batch.set(commentRef, {
    galleryImageId,
    authorId,
    content: trimmed,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  let nextCommentCount = 1;
  if (!imageSnap.exists()) {
    batch.set(imageRef, {
      themeId,
      imageId,
      likeCount: 0,
      commentCount: 1,
      lastCommentId: commentRef.id,
      updatedAt: serverTimestamp(),
    });
  } else {
    const data = imageSnap.data();
    const curComments = typeof data.commentCount === 'number' ? data.commentCount : 0;
    nextCommentCount = curComments + 1;
    batch.update(imageRef, {
      commentCount: nextCommentCount,
      lastCommentId: commentRef.id,
      updatedAt: serverTimestamp(),
    });
  }

  await batch.commit();
  return { commentId: commentRef.id, commentCount: nextCommentCount };
}

/**
 * 自分のコメントを削除（ログイン済み本人のみ）
 */
export async function deleteGalleryComment(
  themeId: string,
  imageId: string,
  commentId: string
): Promise<{ commentCount: number }> {
  const galleryImageId = makeGalleryImageId(themeId, imageId);
  const imageRef = doc(db, 'galleryImages', galleryImageId);
  const commentRef = doc(db, 'galleryImages', galleryImageId, 'comments', commentId);

  const imageSnap = await getDoc(imageRef);
  if (!imageSnap.exists()) {
    return { commentCount: 0 };
  }

  const data = imageSnap.data();
  const curComments = typeof data.commentCount === 'number' ? data.commentCount : 0;
  const nextCommentCount = Math.max(0, curComments - 1);

  const batch = writeBatch(db);
  batch.delete(commentRef);
  batch.update(imageRef, {
    commentCount: nextCommentCount,
    lastCommentId: commentId,
    updatedAt: serverTimestamp(),
  });

  await batch.commit();
  return { commentCount: nextCommentCount };
}

/**
 * 画像のコメント一覧をリアルタイム購読（直近50件）
 */
export function subscribeToGalleryComments(
  themeId: string,
  imageId: string,
  callback: (comments: GalleryComment[]) => void,
  maxCount: number = 50
): () => void {
  const galleryImageId = makeGalleryImageId(themeId, imageId);
  const q = query(
    collection(db, 'galleryImages', galleryImageId, 'comments'),
    orderBy('createdAt', 'asc'),
    limitToLast(maxCount)
  );

  return onSnapshot(
    q,
    (snapshot) => {
      const comments = snapshot.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          galleryImageId: String(data.galleryImageId || galleryImageId),
          authorId: String(data.authorId || ''),
          content: String(data.content || ''),
          createdAt: toDate(data.createdAt),
          updatedAt: toDate(data.updatedAt),
        } as GalleryComment;
      });
      callback(comments);
    },
    (error) => {
      console.warn('Error in gallery comments subscription:', error);
      callback([]);
    }
  );
}

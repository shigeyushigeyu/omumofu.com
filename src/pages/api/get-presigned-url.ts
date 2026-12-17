import type { APIRoute } from 'astro';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { v4 as uuidv4 } from 'uuid';

// 許可する画像MIMEタイプのホワイトリスト
const ALLOWED_MIME_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

// アップロード許容サイズ（1バイト〜2MBまで。S3署名にContentLengthを含めてR2側でもサイズ不一致PUTを拒否）
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

// 許可するアップロード先トップレベルカテゴリ（必ず `<category>/<uid>` または `<category>/<uid>/<subpath>` 形式のみ許可）
const ALLOWED_CATEGORIES = new Set(['avatars', 'posts', 'events', 'uploads']);

// ユーザーUIDおよびIP単位のレートリミット（1分間に最大10回まで）
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 10;
const requestLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(key: string): boolean {
  const now = Date.now();
  // メモリ肥大化防止のため古いエントリを適宜掃除
  if (requestLimitMap.size > 500) {
    for (const [k, v] of requestLimitMap.entries()) {
      if (now > v.resetAt) requestLimitMap.delete(k);
    }
  }
  const entry = requestLimitMap.get(key);
  if (!entry || now > entry.resetAt) {
    requestLimitMap.set(key, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return true;
  }
  if (entry.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  entry.count += 1;
  return true;
}

/**
 * Firebase Auth REST API (`accounts:lookup`) を用いてクライアントのIDトークンを検証し、
 * 認証済みかつ無効化されていないユーザーの UID を返す（Cloudflare Workers互換）
 */
async function verifyFirebaseIdToken(idToken: string, firebaseApiKey: string): Promise<string | null> {
  if (!idToken || idToken.length > 4096) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: controller.signal,
      }
    );
    if (!res.ok) return null;

    const data = (await res.json()) as {
      users?: Array<{ localId?: string; disabled?: boolean }>;
    };
    const user = data?.users?.[0];
    if (!user || !user.localId || user.disabled) {
      return null;
    }
    return user.localId;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * アップロード先フォルダが `<category>/<authenticatedUid>(/<safeSubpath>)?` に厳密一致するか検証
 */
function isAuthorizedUserFolder(folder: string, uid: string): boolean {
  if (!folder || folder.length > 180 || folder.includes('..')) return false;
  const segments = folder.split('/');
  if (segments.length < 2 || segments.length > 3) return false;

  const [category, targetUid, subSegment] = segments;
  if (!ALLOWED_CATEGORIES.has(category)) return false;
  if (targetUid !== uid) return false;
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(targetUid)) return false;
  if (subSegment !== undefined && !/^[a-zA-Z0-9_-]{1,64}$/.test(subSegment)) return false;

  return true;
}

export const POST: APIRoute = async ({ request, clientAddress, locals }) => {
  try {
    // 1. 同一オリジン検証（CSRF / 外部サイトからの直叩き抑止）
    const originHeader = request.headers.get('origin');
    const requestOrigin = new URL(request.url).origin;
    if (originHeader && originHeader !== requestOrigin) {
      return new Response(
        JSON.stringify({ error: '不正なオリジンからのリクエストです' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 2. IPベースの一次レートリミット（未認証DoS軽減）
    const ip =
      request.headers.get('cf-connecting-ip') ||
      request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
      clientAddress ||
      'unknown';

    if (!checkRateLimit(`ip:${ip}`)) {
      return new Response(
        JSON.stringify({ error: 'アップロード回数の上限に達しました。少し待ってから再度お試しください。' }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 3. Authorization ヘッダーから Firebase IDトークンを取り出して検証
    const authHeader = request.headers.get('authorization') || '';
    const match = authHeader.match(/^Bearer\s+([A-Za-z0-9._-]+)$/);
    if (!match) {
      return new Response(
        JSON.stringify({ error: '認証が必要です。再度ログインしてください。' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const runtimeEnv = (locals as { runtime?: { env?: Record<string, string | undefined> } })?.runtime?.env;
    const firebaseApiKey =
      runtimeEnv?.PUBLIC_FIREBASE_API_KEY || import.meta.env.PUBLIC_FIREBASE_API_KEY;

    if (!firebaseApiKey) {
      console.error('Missing PUBLIC_FIREBASE_API_KEY for token verification');
      return new Response(
        JSON.stringify({ error: 'Server configuration error' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const verifiedUid = await verifyFirebaseIdToken(match[1], firebaseApiKey);
    if (!verifiedUid) {
      return new Response(
        JSON.stringify({ error: '認証トークンが無効または期限切れです。再度ログインしてください。' }),
        { status: 401, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 4. UID単位のレートリミット
    if (!checkRateLimit(`uid:${verifiedUid}`)) {
      return new Response(
        JSON.stringify({ error: 'アップロード回数の上限に達しました。少し待ってから再度お試しください。' }),
        { status: 429, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // 5. リクエストボディの検証（MIMEタイプ・サイズ上限・自分のUID配下フォルダ強制）
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return new Response(
        JSON.stringify({ error: '不正なリクエスト形式です' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const { fileType, fileSize, folder = `uploads/${verifiedUid}` } = body as {
      fileType?: unknown;
      fileSize?: unknown;
      folder?: unknown;
    };

    if (!fileType || typeof fileType !== 'string' || !(fileType in ALLOWED_MIME_TYPES)) {
      return new Response(
        JSON.stringify({ error: '許可されていないファイル形式です（JPEG, PNG, WebP, GIFのみ対応）' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (
      typeof fileSize !== 'number' ||
      !Number.isInteger(fileSize) ||
      fileSize <= 0 ||
      fileSize > MAX_UPLOAD_BYTES
    ) {
      return new Response(
        JSON.stringify({ error: 'ファイルサイズが不正、または上限（2MB）を超えています' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    if (typeof folder !== 'string' || !isAuthorizedUserFolder(folder, verifiedUid)) {
      return new Response(
        JSON.stringify({ error: '自分のユーザー領域以外のフォルダにはアップロードできません' }),
        { status: 403, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const accountId = runtimeEnv?.R2_ACCOUNT_ID || import.meta.env.R2_ACCOUNT_ID;
    const accessKeyId = runtimeEnv?.R2_ACCESS_KEY_ID || import.meta.env.R2_ACCESS_KEY_ID;
    const secretAccessKey = runtimeEnv?.R2_SECRET_ACCESS_KEY || import.meta.env.R2_SECRET_ACCESS_KEY;
    const bucketName = runtimeEnv?.R2_BUCKET_NAME || import.meta.env.R2_BUCKET_NAME;
    const customDomain = runtimeEnv?.R2_PUBLIC_URL || import.meta.env.R2_PUBLIC_URL;

    if (!accountId || !accessKeyId || !secretAccessKey || !bucketName || !customDomain) {
      console.error('Missing R2 configuration in environment variables', {
        hasAccountId: Boolean(accountId),
        hasAccessKeyId: Boolean(accessKeyId),
        hasSecretAccessKey: Boolean(secretAccessKey),
        hasBucketName: Boolean(bucketName),
        hasPublicUrl: Boolean(customDomain),
      });
      return new Response(
        JSON.stringify({ error: 'Server configuration error' }),
        { status: 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const s3 = new S3Client({
      region: 'auto',
      endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId,
        secretAccessKey,
      },
    });

    const ext = ALLOWED_MIME_TYPES[fileType];
    const fileName = `${folder}/${uuidv4()}.${ext}`;

    const command = new PutObjectCommand({
      Bucket: bucketName,
      Key: fileName,
      ContentType: fileType,
      ContentLength: fileSize,
    });

    // 署名付きURLを生成 (5分有効・ContentType/ContentLengthを署名対象に含めて大容量PUT悪用を防止)
    const url = await getSignedUrl(s3, command, {
      expiresIn: 300,
      signableHeaders: new Set(['host', 'content-type', 'content-length']),
    });

    const normalizedDomain = customDomain.replace(/\/+$/, '');
    const publicUrl = `${normalizedDomain}/${fileName}`;

    return new Response(
      JSON.stringify({
        url,
        publicUrl,
        fileName,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Cache-Control': 'no-store',
        },
      }
    );
  } catch (error: any) {
    console.error('Error generating presigned URL:', error);
    return new Response(
      JSON.stringify({ error: 'アップロード用URLの生成中にエラーが発生しました' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
};

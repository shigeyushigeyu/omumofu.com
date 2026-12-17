import imageCompression from 'browser-image-compression';
import { auth } from './firebaseAuth';

export interface UploadResult {
  publicUrl: string;
  fileName: string;
}

const MAX_INPUT_FILE_BYTES = 15 * 1024 * 1024; // 圧縮前の最大許容サイズ: 15MB
const MAX_UPLOAD_FILE_BYTES = 2 * 1024 * 1024; // 圧縮後の最大アップロードサイズ: 2MB

/**
 * クライアントサイドで画像を圧縮し、Cloudflare R2に直接アップロードする
 * 
 * @param file アップロードする画像ファイル
 * @param folder R2内の保存先フォルダ（例: `avatars/${uid}`, `posts/${uid}/...`, `events/${uid}/...`）
 * @returns 成功時にパブリックURLとファイル名を含むオブジェクトを返す
 */
export const uploadImageToR2 = async (file: File, folder: string): Promise<UploadResult> => {
  try {
    const currentUser = auth.currentUser;
    if (!currentUser) {
      throw new Error('画像をアップロードするにはログインが必要です。');
    }

    if (file.size > MAX_INPUT_FILE_BYTES) {
      throw new Error('画像ファイルが大きすぎます（15MB以下の画像を選択してください）。');
    }

    const idToken = await currentUser.getIdToken();

    // 1. 画像圧縮オプション
    const options = {
      maxSizeMB: 1, // 1MB以下に圧縮
      maxWidthOrHeight: 1920, // 最大幅・高さ
      useWebWorker: true,
      fileType: file.type // 元のファイル形式を維持 (JPEG, PNG, WebPなど)
    };

    const compressedFile = await imageCompression(file, options);
    if (compressedFile.size > MAX_UPLOAD_FILE_BYTES) {
      throw new Error('圧縮後の画像サイズが上限（2MB）を超えています。別の画像をお試しください。');
    }

    // 2. 署名付きURLをバックエンド(Astro API)から取得（Firebase IDトークン必須）
    const response = await fetch('/api/get-presigned-url', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        fileType: compressedFile.type,
        fileSize: compressedFile.size,
        folder,
      })
    });

    if (!response.ok) {
      const errBody = await response.json().catch(() => null);
      throw new Error(errBody?.error || 'Failed to fetch presigned URL');
    }

    const { url, publicUrl, fileName } = await response.json();

    // 3. R2へPUTリクエストで直接アップロード
    const uploadResponse = await fetch(url, {
      method: 'PUT',
      headers: {
        'Content-Type': compressedFile.type,
      },
      body: compressedFile, // 圧縮したファイルを送信
    });

    if (!uploadResponse.ok) {
      throw new Error('Failed to upload file to R2');
    }

    return { publicUrl, fileName };

  } catch (error) {
    console.error('Error during image upload:', error);
    throw error;
  }
};

import React, { useState, useEffect, useRef } from 'react';
import type { User } from 'firebase/auth';
import {
  Heart,
  MessageCircle,
  Send,
  Loader2,
  Trash2,
  Download,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { ja } from 'date-fns/locale';
import type { GalleryComment, UserProfile } from '../../../types/schema';
import { getUserProfile } from '../../../lib/firebaseUtils';
import {
  createGalleryComment,
  deleteGalleryComment,
  subscribeToGalleryComments,
} from '../../../lib/galleryUtils';

export const CINEMA_THEME_ID = 'cinema';

export interface CinemaLightboxModalProps {
  videoIds: string[];
  activeIndex: number;
  currentUser: User | null;
  authLoading: boolean;
  isLiked: boolean;
  likeCount: number;
  commentCount: number;
  likeBusy?: boolean;
  loginReturnUrl: string;
  onClose: () => void;
  onNavigate?: (newIndex: number) => void;
  onToggleLike: () => void;
  onCommentCountChange?: (videoId: string, nextCount: number) => void;
}

export const CinemaLightboxModal: React.FC<CinemaLightboxModalProps> = ({
  videoIds,
  activeIndex,
  currentUser,
  authLoading,
  isLiked,
  likeCount,
  commentCount,
  likeBusy = false,
  loginReturnUrl,
  onClose,
  onNavigate,
  onToggleLike,
  onCommentCountChange,
}) => {
  const activeVideoId = videoIds[activeIndex] || videoIds[0];
  const videoPath = `/assets/videos/cinema/${activeVideoId}.mp4`;
  const hasMultiple = videoIds.length > 1 && Boolean(onNavigate);

  const [comments, setComments] = useState<GalleryComment[]>([]);
  const [profiles, setProfiles] = useState<Record<string, UserProfile>>({});
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [commentInput, setCommentInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [videoLoaded, setVideoLoaded] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Lock background scroll while modal is open
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Reset video fade & error on slide change
  useEffect(() => {
    setVideoLoaded(false);
    setErrorMsg(null);
  }, [activeVideoId]);

  // Keyboard navigation (disabled when typing inside input/textarea or interacting with video controls)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInteractiveTarget =
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.tagName === 'INPUT' ||
          target.tagName === 'VIDEO' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (isInteractiveTarget) return;

      if (hasMultiple && onNavigate) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          onNavigate((activeIndex - 1 + videoIds.length) % videoIds.length);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          onNavigate((activeIndex + 1) % videoIds.length);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, hasMultiple, videoIds.length, onClose, onNavigate]);

  // Subscribe to comments for current video
  useEffect(() => {
    setCommentsLoading(true);
    const unsub = subscribeToGalleryComments(CINEMA_THEME_ID, activeVideoId, (nextComments) => {
      setComments(nextComments);
      setCommentsLoading(false);
      onCommentCountChange?.(activeVideoId, nextComments.length);

      nextComments.forEach((c) => {
        if (c.authorId) {
          getUserProfile(c.authorId)
            .then((p) => {
              if (p) {
                setProfiles((prev) => (prev[c.authorId] ? prev : { ...prev, [c.authorId]: p }));
              }
            })
            .catch(() => {});
        }
      });
    });

    return () => unsub();
  }, [activeVideoId]);

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (hasMultiple && onNavigate) {
      onNavigate((activeIndex - 1 + videoIds.length) % videoIds.length);
    }
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (hasMultiple && onNavigate) {
      onNavigate((activeIndex + 1) % videoIds.length);
    }
  };

  const handleReply = (displayName: string) => {
    setCommentInput((prev) => `${prev}@${displayName} `);
    textareaRef.current?.focus();
  };

  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser || submitting) return;
    const trimmed = commentInput.trim();
    if (!trimmed) return;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await createGalleryComment(
        CINEMA_THEME_ID,
        activeVideoId,
        currentUser.uid,
        trimmed
      );
      setCommentInput('');
      onCommentCountChange?.(activeVideoId, res.commentCount);
    } catch (err: any) {
      console.error('Failed to submit cinema comment:', err);
      setErrorMsg('コメントを送信できませんでした。時間をおいてもう一度お試しください。');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!currentUser || deletingId) return;
    setDeletingId(commentId);
    setErrorMsg(null);
    try {
      const res = await deleteGalleryComment(CINEMA_THEME_ID, activeVideoId, commentId);
      onCommentCountChange?.(activeVideoId, res.commentCount);
    } catch (err) {
      console.error('Failed to delete cinema comment:', err);
      setErrorMsg('コメントの削除に失敗しました。');
    } finally {
      setDeletingId(null);
    }
  };

  const displayedCommentCount = commentsLoading ? commentCount : comments.length;

  return (
    <div
      className="glib-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`おむつシネマ No.${activeVideoId} 拡大再生`}
      onClick={onClose}
    >
      <div className="glib-dialog" onClick={(e) => e.stopPropagation()}>
        {/* 左／上：動画ステージ */}
        <div className="glib-stage">
          <button
            type="button"
            className="glib-close-mobile"
            onClick={onClose}
            aria-label="閉じる"
          >
            <X size={22} />
          </button>

          {hasMultiple && (
            <button
              type="button"
              className="glib-nav-btn glib-nav-prev"
              onClick={handlePrev}
              aria-label="前の動画"
            >
              <ChevronLeft size={28} />
            </button>
          )}

          <div className="glib-video-wrap">
            <video
              key={videoPath}
              ref={(el) => {
                if (el) {
                  el.defaultMuted = true;
                  el.muted = true;
                  if (el.readyState >= 2 && !videoLoaded) {
                    setVideoLoaded(true);
                  }
                }
              }}
              src={videoPath}
              controls
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              className={`glib-video ${videoLoaded ? 'is-loaded' : ''}`}
              onLoadedData={() => setVideoLoaded(true)}
              onCanPlay={() => setVideoLoaded(true)}
              onPlaying={() => setVideoLoaded(true)}
            />
          </div>

          {hasMultiple && (
            <button
              type="button"
              className="glib-nav-btn glib-nav-next"
              onClick={handleNext}
              aria-label="次の動画"
            >
              <ChevronRight size={28} />
            </button>
          )}

          <div className="glib-stage-footer">
            {hasMultiple ? (
              <span className="glib-counter">
                {activeIndex + 1} / {videoIds.length}
              </span>
            ) : (
              <span className="glib-counter">🎬 ピックアップ</span>
            )}
            <a
              href={videoPath}
              download={`omumofu-cinema-${activeVideoId}.mp4`}
              className="glib-download-btn"
            >
              <Download size={15} />
              <span>動画を保存</span>
            </a>
          </div>
        </div>

        {/* 右／下：いいね＆コメントサイドパネル */}
        <aside className="glib-panel" aria-label="いいねとコメント">
          <div className="glib-panel-header">
            <div className="glib-title-group">
              <div className="glib-album-label">
                <span className="glib-album-tag">🎬 おむつシネマ</span>
              </div>
              <h2 className="glib-image-title">おむつシネマ No.{activeVideoId}</h2>
            </div>
            <button
              type="button"
              className="glib-close-desktop"
              onClick={onClose}
              aria-label="閉じる"
            >
              <X size={22} />
            </button>
          </div>

          {/* いいね・コメント数バー */}
          <div className="glib-actions-bar">
            <button
              type="button"
              onClick={onToggleLike}
              disabled={authLoading || likeBusy}
              aria-pressed={isLiked}
              aria-label={isLiked ? 'いいねを取り消す' : 'この動画にいいねする'}
              className={`glib-like-btn ${isLiked ? 'is-liked' : ''}`}
            >
              <Heart
                size={20}
                fill={isLiked ? 'currentColor' : 'none'}
                className={isLiked ? 'glib-heart-pop' : ''}
              />
              <span>いいね</span>
              <span className="glib-count-pill">{likeCount}</span>
            </button>

            <div className="glib-comment-stat" aria-label={`コメント ${displayedCommentCount}件`}>
              <MessageCircle size={19} />
              <span>コメント</span>
              <span className="glib-comment-num">{displayedCommentCount}</span>
            </div>
          </div>

          {!authLoading && !currentUser && (
            <div className="glib-guest-like-hint">
              ♡ ログインしていなくても「いいね」を押せるよ
            </div>
          )}

          {/* コメント一覧 */}
          <div className="glib-comments-scroll">
            {commentsLoading ? (
              <div className="glib-comments-empty">
                <Loader2 className="animate-spin" size={22} />
              </div>
            ) : comments.length === 0 ? (
              <div className="glib-comments-empty">
                <p>まだコメントはありません🧸</p>
                <small>かわいいポイントや感想を気軽に書いてみてね！</small>
              </div>
            ) : (
              comments.map((c) => {
                const profile = profiles[c.authorId];
                const displayName = profile?.displayName || '名無しのおともだち';
                const isMine = Boolean(currentUser && currentUser.uid === c.authorId);

                return (
                  <div key={c.id} className="glib-comment-item">
                    <a
                      href={`/user/${encodeURIComponent(c.authorId)}`}
                      className="glib-avatar-link"
                      title={`${displayName}のプロフィール`}
                    >
                      {profile?.profileImageUrl ? (
                        <img
                          src={profile.profileImageUrl}
                          alt={displayName}
                          className="glib-avatar-img"
                        />
                      ) : (
                        <span className="glib-avatar-fallback" aria-hidden="true">
                          🧸
                        </span>
                      )}
                    </a>
                    <div className="glib-comment-bubble">
                      <div className="glib-comment-meta">
                        <a
                          href={`/user/${encodeURIComponent(c.authorId)}`}
                          className="glib-author-name"
                        >
                          {displayName}
                        </a>
                        <span className="glib-comment-time">
                          {c.createdAt
                            ? formatDistanceToNow(c.createdAt, { addSuffix: true, locale: ja })
                            : 'たった今'}
                        </span>
                      </div>
                      <p className="glib-comment-text">{c.content}</p>
                      {currentUser && (
                        <div className="glib-comment-tools">
                          <button
                            type="button"
                            className="glib-tool-link"
                            onClick={() => handleReply(displayName)}
                          >
                            おへんじ
                          </button>
                          {isMine && (
                            <button
                              type="button"
                              className="glib-tool-delete"
                              disabled={deletingId === c.id}
                              onClick={() => handleDeleteComment(c.id)}
                              aria-label="自分のコメントを削除"
                            >
                              <Trash2 size={13} />
                              <span>{deletingId === c.id ? '削除中...' : '削除'}</span>
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {errorMsg && (
            <div className="glib-error-msg" role="alert">
              {errorMsg}
            </div>
          )}

          {/* コメント投稿フォーム or ログイン案内 */}
          <div className="glib-composer">
            {authLoading ? (
              <div className="glib-login-prompt">読み込み中…</div>
            ) : currentUser ? (
              <form onSubmit={handleSubmitComment} className="glib-form">
                <textarea
                  ref={textareaRef}
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  placeholder="コメントを入力…（Ctrl+Enterで送信）"
                  maxLength={1000}
                  rows={2}
                  className="glib-textarea"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                      handleSubmitComment(e);
                    }
                  }}
                />
                <button
                  type="submit"
                  disabled={!commentInput.trim() || submitting}
                  className="glib-send-btn"
                  aria-label="コメントを送信"
                >
                  {submitting ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />}
                </button>
              </form>
            ) : (
              <div className="glib-login-prompt">
                <p>コメントするにはログインが必要です🧸</p>
                <a
                  href={`/login?next=${encodeURIComponent(loginReturnUrl)}`}
                  className="glib-login-cta"
                >
                  🔑 ログインしてコメントする
                </a>
              </div>
            )}
          </div>
        </aside>
      </div>

      <style>{`
        .glib-backdrop {
          position: fixed;
          inset: 0;
          z-index: 2100;
          background: rgba(20, 14, 18, 0.88);
          backdrop-filter: blur(10px);
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 16px;
          box-sizing: border-box;
        }
        .glib-dialog {
          width: 100%;
          max-width: 1220px;
          height: min(88vh, 840px);
          background: #fffbfb;
          border-radius: 22px;
          overflow: hidden;
          display: flex;
          flex-direction: row;
          box-shadow: 0 24px 64px rgba(0, 0, 0, 0.45);
          border: 1px solid rgba(255, 224, 234, 0.35);
        }
        .glib-stage {
          flex: 1 1 62%;
          min-width: 0;
          background: #141013;
          position: relative;
          display: flex;
          flex-direction: column;
          justify-content: center;
          align-items: center;
          padding: 20px 20px 58px;
          box-sizing: border-box;
        }
        .glib-video-wrap {
          width: 100%;
          height: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
        }
        .glib-video {
          max-width: 100%;
          max-height: 100%;
          object-fit: contain;
          border-radius: 10px;
          opacity: 0;
          transform: scale(0.98);
          transition: opacity 0.2s ease, transform 0.2s ease;
        }
        .glib-video.is-loaded {
          opacity: 1;
          transform: scale(1);
        }
        .glib-nav-btn {
          position: absolute;
          top: 50%;
          transform: translateY(-50%);
          width: 48px;
          height: 48px;
          border-radius: 50%;
          border: 1px solid rgba(255, 255, 255, 0.18);
          background: rgba(255, 255, 255, 0.12);
          color: #fff;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          z-index: 5;
          backdrop-filter: blur(4px);
          transition: background 0.2s ease, transform 0.2s ease;
        }
        .glib-nav-btn:hover {
          background: rgba(255, 255, 255, 0.26);
          transform: translateY(-50%) scale(1.06);
        }
        .glib-nav-prev { left: 14px; }
        .glib-nav-next { right: 14px; }

        .glib-stage-footer {
          position: absolute;
          left: 16px;
          right: 16px;
          bottom: 12px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          color: #f4eaee;
          font-size: 0.86rem;
        }
        .glib-counter {
          font-weight: 800;
          background: rgba(255, 255, 255, 0.12);
          padding: 4px 12px;
          border-radius: 999px;
        }
        .glib-download-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          color: #d9fff5;
          background: rgba(156, 218, 205, 0.16);
          border: 1px solid rgba(156, 218, 205, 0.35);
          padding: 5px 13px;
          border-radius: 999px;
          text-decoration: none;
          font-weight: 700;
          font-size: 0.84rem;
          transition: background 0.2s ease;
        }
        .glib-download-btn:hover {
          background: rgba(156, 218, 205, 0.28);
        }

        .glib-close-mobile {
          display: none;
          position: absolute;
          top: 12px;
          right: 12px;
          width: 40px;
          height: 40px;
          border-radius: 50%;
          border: none;
          background: rgba(0, 0, 0, 0.55);
          color: #fff;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          z-index: 10;
        }

        .glib-panel {
          width: 390px;
          flex-shrink: 0;
          display: flex;
          flex-direction: column;
          background: #fffbfb;
          border-left: 1px solid #f7dde7;
        }
        .glib-panel-header {
          padding: 16px 18px 12px;
          border-bottom: 1px solid #f7e4ec;
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 10px;
        }
        .glib-title-group {
          min-width: 0;
          text-align: left;
        }
        .glib-album-label {
          margin-bottom: 3px;
        }
        .glib-album-tag {
          font-size: 0.8rem;
          font-weight: 700;
          color: var(--teal, #276c64);
        }
        .glib-image-title {
          margin: 0;
          font-size: 1.12rem;
          font-weight: 800;
          color: #4a3e3d;
          text-align: left;
          line-height: 1.35;
        }
        .glib-close-desktop {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          border: none;
          background: #fdf0f5;
          color: var(--plum, #884563);
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          flex-shrink: 0;
          transition: background 0.2s ease;
        }
        .glib-close-desktop:hover {
          background: #ffe0ec;
        }

        .glib-actions-bar {
          padding: 12px 18px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          border-bottom: 1px solid #f7e4ec;
          background: #fff7fa;
        }
        .glib-like-btn {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 8px 16px;
          border-radius: 999px;
          border: 1.5px solid #f4c2d4;
          background: #ffffff;
          color: #7c5265;
          font-weight: 800;
          font-size: 0.92rem;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .glib-like-btn:hover:not(:disabled) {
          border-color: #e45586;
          color: #d93b72;
          background: #fff0f5;
        }
        .glib-like-btn.is-liked {
          background: #ffe3ee;
          border-color: #e45586;
          color: #d9346c;
        }
        .glib-like-btn:disabled {
          opacity: 0.65;
          cursor: wait;
        }
        .glib-count-pill {
          background: rgba(217, 52, 108, 0.12);
          padding: 1px 8px;
          border-radius: 999px;
          font-size: 0.86rem;
        }
        .glib-comment-stat {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          color: #6f5b64;
          font-weight: 700;
          font-size: 0.88rem;
        }
        .glib-comment-num {
          font-weight: 800;
          color: var(--plum, #884563);
        }

        .glib-guest-like-hint {
          padding: 6px 18px;
          font-size: 0.78rem;
          font-weight: 700;
          color: #985574;
          background: #fff2f7;
          border-bottom: 1px dashed #f5d3e0;
          text-align: center;
        }

        .glib-comments-scroll {
          flex: 1 1 auto;
          overflow-y: auto;
          padding: 14px 16px;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .glib-comments-empty {
          margin: auto 0;
          text-align: center;
          color: #937d87;
          padding: 28px 12px;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
        }
        .glib-comments-empty p {
          margin: 0;
          font-weight: 700;
          font-size: 0.95rem;
        }
        .glib-comments-empty small {
          font-size: 0.82rem;
          color: #aa959e;
        }

        .glib-comment-item {
          display: flex;
          align-items: flex-start;
          gap: 10px;
        }
        .glib-avatar-link {
          width: 34px;
          height: 34px;
          border-radius: 50%;
          background: #ffe6ee;
          overflow: hidden;
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          text-decoration: none;
        }
        .glib-avatar-img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .glib-avatar-fallback {
          font-size: 0.95rem;
        }
        .glib-comment-bubble {
          flex: 1 1 auto;
          min-width: 0;
          background: #ffffff;
          border: 1px solid #f4e2ea;
          border-radius: 14px;
          border-top-left-radius: 4px;
          padding: 9px 12px;
          text-align: left;
        }
        .glib-comment-meta {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 4px;
        }
        .glib-author-name {
          font-weight: 800;
          font-size: 0.84rem;
          color: #4a3e3d;
          text-decoration: none;
          overflow: hidden;
          text-overflow: ellipsis;
          white-space: nowrap;
        }
        .glib-author-name:hover {
          text-decoration: underline;
        }
        .glib-comment-time {
          font-size: 0.73rem;
          color: #a08c95;
          flex-shrink: 0;
        }
        .glib-comment-text {
          margin: 0;
          font-size: 0.9rem;
          line-height: 1.55;
          color: #4c3d44;
          white-space: pre-wrap;
          word-break: break-word;
          text-align: left;
        }
        .glib-comment-tools {
          margin-top: 6px;
          display: flex;
          align-items: center;
          gap: 12px;
        }
        .glib-tool-link {
          background: none;
          border: none;
          padding: 0;
          font-size: 0.76rem;
          font-weight: 700;
          color: var(--teal, #276c64);
          cursor: pointer;
        }
        .glib-tool-link:hover {
          text-decoration: underline;
        }
        .glib-tool-delete {
          background: none;
          border: none;
          padding: 0;
          display: inline-flex;
          align-items: center;
          gap: 3px;
          font-size: 0.75rem;
          color: #b45672;
          cursor: pointer;
        }
        .glib-tool-delete:hover {
          color: #d9265b;
        }

        .glib-error-msg {
          margin: 0 16px 8px;
          padding: 8px 12px;
          border-radius: 10px;
          background: #ffeef2;
          color: #a8244d;
          font-size: 0.8rem;
          font-weight: 700;
        }

        .glib-composer {
          padding: 12px 16px 14px;
          border-top: 1px solid #f5dfe8;
          background: #ffffff;
        }
        .glib-form {
          display: flex;
          align-items: flex-end;
          gap: 8px;
        }
        .glib-textarea {
          flex: 1 1 auto;
          padding: 10px 12px;
          border-radius: 14px;
          border: 1.5px solid #edd3de;
          background: #fffafb;
          font-family: inherit;
          font-size: 0.9rem;
          color: #4a3e3d;
          resize: none;
          outline: none;
          transition: border-color 0.2s ease, background 0.2s ease;
        }
        .glib-textarea:focus {
          border-color: #d85887;
          background: #ffffff;
        }
        .glib-send-btn {
          width: 42px;
          height: 42px;
          border-radius: 14px;
          border: none;
          background: var(--brand, #d85887);
          color: #ffffff;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          flex-shrink: 0;
          transition: background 0.2s ease, opacity 0.2s ease;
        }
        .glib-send-btn:hover:not(:disabled) {
          background: var(--rose, #ae3569);
        }
        .glib-send-btn:disabled {
          background: #e3cfd7;
          cursor: not-allowed;
        }

        .glib-login-prompt {
          text-align: center;
          background: #fff6f9;
          border: 1px solid #f7d9e5;
          border-radius: 14px;
          padding: 10px 12px;
        }
        .glib-login-prompt p {
          margin: 0 0 8px;
          font-size: 0.83rem;
          font-weight: 700;
          color: #7d5b6b;
        }
        .glib-login-cta {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          padding: 7px 16px;
          border-radius: 999px;
          background: var(--blush, #ffe6ee);
          color: var(--plum, #884563);
          font-size: 0.84rem;
          font-weight: 800;
          text-decoration: none;
          transition: background 0.2s ease;
        }
        .glib-login-cta:hover {
          background: #ffd4e3;
        }

        @keyframes glibHeartPop {
          0% { transform: scale(1); }
          50% { transform: scale(1.32); }
          100% { transform: scale(1); }
        }
        .glib-heart-pop {
          animation: glibHeartPop 0.28s ease-out;
        }

        @media (max-width: 860px) {
          .glib-backdrop {
            padding: 0;
          }
          .glib-dialog {
            height: 100dvh;
            max-height: 100dvh;
            border-radius: 0;
            flex-direction: column;
          }
          .glib-stage {
            flex: 0 0 46dvh;
            padding: 12px 12px 46px;
          }
          .glib-close-mobile {
            display: flex;
          }
          .glib-close-desktop {
            display: none;
          }
          .glib-nav-btn {
            width: 40px;
            height: 40px;
          }
          .glib-panel {
            width: 100%;
            flex: 1 1 54dvh;
            min-height: 0;
            border-left: none;
            border-top: 1px solid #f7dde7;
          }
        }
      `}</style>
    </div>
  );
};

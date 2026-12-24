import React, { useState, useEffect, useRef } from 'react';
import type { User } from 'firebase/auth';
import {
  Heart,
  MessageCircle,
  Send,
  Loader2,
  Trash2,
  BookOpen,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { ja } from 'date-fns/locale';
import type { GalleryComment, UserProfile } from '../../../types/schema';
import { LITERATURE_THEME_ID, type LiteratureStory } from '../../../data/literatureThemes';
import { getUserProfile } from '../../../lib/firebaseUtils';
import {
  createGalleryComment,
  deleteGalleryComment,
  subscribeToGalleryComments,
} from '../../../lib/galleryUtils';

export interface LiteratureLightboxModalProps {
  story: LiteratureStory;
  initialSlideIndex?: number;
  currentUser: User | null;
  authLoading: boolean;
  isLiked: boolean;
  likeCount: number;
  commentCount: number;
  likeBusy?: boolean;
  loginReturnUrl: string;
  onClose: () => void;
  onToggleLike: () => void;
  onCommentCountChange?: (storyId: string, nextCount: number) => void;
}

export const LiteratureLightboxModal: React.FC<LiteratureLightboxModalProps> = ({
  story,
  initialSlideIndex = 0,
  currentUser,
  authLoading,
  isLiked,
  likeCount,
  commentCount,
  likeBusy = false,
  loginReturnUrl,
  onClose,
  onToggleLike,
  onCommentCountChange,
}) => {
  const illustrations = story.illustrations;
  const [slideIndex, setSlideIndex] = useState(initialSlideIndex);
  const currentIllust = illustrations[slideIndex] || illustrations[0];
  const hasMultiple = illustrations.length > 1;

  const [comments, setComments] = useState<GalleryComment[]>([]);
  const [profiles, setProfiles] = useState<Record<string, UserProfile>>({});
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [commentInput, setCommentInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imgLoaded, setImgLoaded] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    setImgLoaded(false);
  }, [currentIllust?.imagePath]);

  useEffect(() => {
    setErrorMsg(null);
  }, [story.id]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'TEXTAREA' ||
          target.tagName === 'INPUT' ||
          target.isContentEditable);

      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (isEditable) return;

      if (hasMultiple) {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setSlideIndex((prev) => (prev - 1 + illustrations.length) % illustrations.length);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          setSlideIndex((prev) => (prev + 1) % illustrations.length);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [hasMultiple, illustrations.length, onClose]);

  useEffect(() => {
    setCommentsLoading(true);
    const unsub = subscribeToGalleryComments(LITERATURE_THEME_ID, story.id, (nextComments) => {
      setComments(nextComments);
      setCommentsLoading(false);
      onCommentCountChange?.(story.id, nextComments.length);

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
  }, [story.id]);

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (hasMultiple) {
      setSlideIndex((prev) => (prev - 1 + illustrations.length) % illustrations.length);
    }
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (hasMultiple) {
      setSlideIndex((prev) => (prev + 1) % illustrations.length);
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
        LITERATURE_THEME_ID,
        story.id,
        currentUser.uid,
        trimmed
      );
      setCommentInput('');
      onCommentCountChange?.(story.id, res.commentCount);
    } catch (err: any) {
      console.error('Failed to submit literature comment:', err);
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
      const res = await deleteGalleryComment(LITERATURE_THEME_ID, story.id, commentId);
      onCommentCountChange?.(story.id, res.commentCount);
    } catch (err) {
      console.error('Failed to delete literature comment:', err);
      setErrorMsg('コメントの削除に失敗しました。');
    } finally {
      setDeletingId(null);
    }
  };

  const displayedCommentCount = commentsLoading ? commentCount : comments.length;
  const chapterHref = currentIllust
    ? `${story.url}#chapter-${currentIllust.chapterIndex}`
    : story.url;

  return (
    <div
      className="glib-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`${story.title} 挿絵プレビューと感想コメント`}
      onClick={onClose}
    >
      <div className="glib-dialog" onClick={(e) => e.stopPropagation()}>
        {/* 左／上：挿絵プレビューステージ */}
        <div className="glib-stage">
          <button
            type="button"
            className="glib-close-mobile"
            onClick={onClose}
            aria-label="閉じる"
          >
            <X size={22} />
          </button>

          {currentIllust && (
            <div className="glib-chapter-chip">
              📖 {currentIllust.chapterTitle}
            </div>
          )}

          {hasMultiple && (
            <button
              type="button"
              className="glib-nav-btn glib-nav-prev"
              onClick={handlePrev}
              aria-label="前の章の挿絵"
            >
              <ChevronLeft size={28} />
            </button>
          )}

          <div className="glib-img-wrap">
            {currentIllust && (
              <img
                key={currentIllust.imagePath}
                src={currentIllust.imagePath}
                alt={`${story.title} ${currentIllust.chapterTitle}`}
                className={`glib-img ${imgLoaded ? 'is-loaded' : ''}`}
                onLoad={() => setImgLoaded(true)}
              />
            )}
          </div>

          {hasMultiple && (
            <button
              type="button"
              className="glib-nav-btn glib-nav-next"
              onClick={handleNext}
              aria-label="次の章の挿絵"
            >
              <ChevronRight size={28} />
            </button>
          )}

          <div className="glib-stage-footer">
            <span className="glib-counter">
              挿絵 {slideIndex + 1} / {illustrations.length}
            </span>
            <a href={chapterHref} className="glib-read-chapter-btn">
              <BookOpen size={15} />
              <span>この章から本編を読む →</span>
            </a>
          </div>
        </div>

        {/* 右／下：いいね＆感想コメントサイドパネル */}
        <aside className="glib-panel" aria-label="いいねと感想コメント">
          <div className="glib-panel-header">
            <div className="glib-title-group">
              <div className="glib-album-label">
                <span className="glib-album-tag">
                  {story.shelfEmoji} {story.shelfTitle}
                </span>
              </div>
              <h2 className="glib-image-title">{story.title}</h2>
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
              aria-label={isLiked ? 'いいねを取り消す' : 'この物語にいいねする'}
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

            <a href={story.url} className="glib-panel-read-link">
              📖 第1章から読む
            </a>

            <div className="glib-comment-stat" aria-label={`コメント ${displayedCommentCount}件`}>
              <MessageCircle size={18} />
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
                <p>まだ感想コメントはありません🧸</p>
                <small>好きなシーンや読んだ感想を気軽に書いてみてね！</small>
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
                  placeholder="物語の感想を入力…（Ctrl+Enterで送信）"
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
                  aria-label="感想コメントを送信"
                >
                  {submitting ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />}
                </button>
              </form>
            ) : (
              <div className="glib-login-prompt">
                <p>感想コメントを書くにはログインが必要です🧸</p>
                <a
                  href={`/login?next=${encodeURIComponent(loginReturnUrl)}`}
                  className="glib-login-cta"
                >
                  🔑 ログインして感想を書く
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
          padding: 52px 20px 58px;
          box-sizing: border-box;
        }
        .glib-chapter-chip {
          position: absolute;
          top: 14px;
          left: 16px;
          max-width: calc(100% - 76px);
          background: rgba(255, 255, 255, 0.14);
          backdrop-filter: blur(6px);
          border: 1px solid rgba(255, 255, 255, 0.2);
          color: #fff6fa;
          padding: 5px 14px;
          border-radius: 999px;
          font-size: 0.82rem;
          font-weight: 800;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          z-index: 6;
        }
        .glib-img-wrap {
          width: 100%;
          height: 100%;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
        }
        .glib-img {
          max-width: 100%;
          max-height: 100%;
          object-fit: contain;
          border-radius: 10px;
          user-select: none;
          opacity: 0;
          transform: scale(0.98);
          transition: opacity 0.2s ease, transform 0.2s ease;
        }
        .glib-img.is-loaded {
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
        .glib-read-chapter-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          color: #d9fff5;
          background: rgba(156, 218, 205, 0.2);
          border: 1px solid rgba(156, 218, 205, 0.42);
          padding: 6px 14px;
          border-radius: 999px;
          text-decoration: none;
          font-weight: 800;
          font-size: 0.84rem;
          transition: background 0.2s ease, transform 0.2s ease;
        }
        .glib-read-chapter-btn:hover {
          background: rgba(156, 218, 205, 0.34);
          transform: translateY(-1px);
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
          width: 395px;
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
          padding: 11px 16px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          border-bottom: 1px solid #f7e4ec;
          background: #fff7fa;
        }
        .glib-like-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 7px 14px;
          border-radius: 999px;
          border: 1.5px solid #f4c2d4;
          background: #ffffff;
          color: #7c5265;
          font-weight: 800;
          font-size: 0.88rem;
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
          font-size: 0.84rem;
        }
        .glib-panel-read-link {
          display: inline-flex;
          align-items: center;
          padding: 6px 12px;
          border-radius: 999px;
          background: #e9f9f5;
          border: 1px solid var(--mint-line, #9cdacd);
          color: var(--teal, #276c64);
          font-size: 0.8rem;
          font-weight: 800;
          text-decoration: none;
          transition: background 0.2s ease;
          white-space: nowrap;
        }
        .glib-panel-read-link:hover {
          background: #d5f3eb;
        }
        .glib-comment-stat {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          color: #6f5b64;
          font-weight: 700;
          font-size: 0.86rem;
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
            padding: 46px 12px 46px;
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

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Heart, MessageCircle, Send, Loader2, Trash2 } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { ja } from 'date-fns/locale';
import type { GalleryComment, UserProfile } from '../../../types/schema';
import { LITERATURE_THEME_ID } from '../../../data/literatureThemes';
import { useAuth } from '../../../hooks/useAuth';
import { getUserProfile } from '../../../lib/firebaseUtils';
import {
  fetchSingleGalleryImageStats,
  checkGalleryImageHasLiked,
  toggleGalleryImageLike,
  createGalleryComment,
  deleteGalleryComment,
  subscribeToGalleryComments,
} from '../../../lib/galleryUtils';

interface LiteratureStoryReactionsProps {
  storyId: string;
  storyTitle: string;
  storyUrl: string;
}

export const LiteratureStoryReactions: React.FC<LiteratureStoryReactionsProps> = ({
  storyId,
  storyTitle,
  storyUrl,
}) => {
  const { currentUser, loading: authLoading } = useAuth();

  const [likeCount, setLikeCount] = useState(0);
  const [commentCount, setCommentCount] = useState(0);
  const [isLiked, setIsLiked] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);

  const [comments, setComments] = useState<GalleryComment[]>([]);
  const [profiles, setProfiles] = useState<Record<string, UserProfile>>({});
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [commentInput, setCommentInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    let mounted = true;
    fetchSingleGalleryImageStats(LITERATURE_THEME_ID, storyId).then((st) => {
      if (!mounted) return;
      setLikeCount(st.likeCount);
      setCommentCount(st.commentCount);
    });
    return () => {
      mounted = false;
    };
  }, [storyId]);

  useEffect(() => {
    if (authLoading) return;
    let mounted = true;
    checkGalleryImageHasLiked(LITERATURE_THEME_ID, storyId, currentUser?.uid ?? null).then(
      (liked) => {
        if (mounted) setIsLiked(liked);
      }
    );
    return () => {
      mounted = false;
    };
  }, [storyId, currentUser?.uid, authLoading]);

  useEffect(() => {
    setCommentsLoading(true);
    const unsub = subscribeToGalleryComments(LITERATURE_THEME_ID, storyId, (nextComments) => {
      setComments(nextComments);
      setCommentsLoading(false);
      setCommentCount(nextComments.length);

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
  }, [storyId]);

  const handleToggleLike = useCallback(async () => {
    if (authLoading || likeBusy) return;

    const prevLiked = isLiked;
    const targetLiked = !prevLiked;
    const prevCount = likeCount;
    const optimisticCount = targetLiked ? prevCount + 1 : Math.max(0, prevCount - 1);

    setIsLiked(targetLiked);
    setLikeCount(optimisticCount);
    setLikeBusy(true);

    try {
      const res = await toggleGalleryImageLike(
        LITERATURE_THEME_ID,
        storyId,
        targetLiked,
        currentUser?.uid ?? null
      );
      setIsLiked(res.liked);
      setLikeCount(res.likeCount);
    } catch (err) {
      console.error('Failed to toggle story like:', err);
      setIsLiked(prevLiked);
      setLikeCount(prevCount);
    } finally {
      setLikeBusy(false);
    }
  }, [authLoading, currentUser?.uid, isLiked, likeBusy, likeCount, storyId]);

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
        storyId,
        currentUser.uid,
        trimmed
      );
      setCommentInput('');
      setCommentCount(res.commentCount);
    } catch (err) {
      console.error('Failed to submit story comment:', err);
      setErrorMsg('感想コメントを送信できませんでした。時間をおいてもう一度お試しください。');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!currentUser || deletingId) return;
    setDeletingId(commentId);
    setErrorMsg(null);
    try {
      const res = await deleteGalleryComment(LITERATURE_THEME_ID, storyId, commentId);
      setCommentCount(res.commentCount);
    } catch (err) {
      console.error('Failed to delete story comment:', err);
      setErrorMsg('コメントの削除に失敗しました。');
    } finally {
      setDeletingId(null);
    }
  };

  const displayedCommentCount = commentsLoading ? commentCount : comments.length;

  return (
    <section className="story-reactions-card" id="reader-reactions" aria-labelledby="reactions-heading">
      <div className="story-reactions-header">
        <div>
          <h2 id="reactions-heading" className="story-reactions-title">
            💌 読後のいいね・感想コメント
          </h2>
          <p className="story-reactions-sub">
            「{storyTitle}」を読んでくれてありがとう！ログインなしでも「いいね」を送れるよ🧸
          </p>
        </div>

        <div className="story-reactions-stats">
          <button
            type="button"
            onClick={handleToggleLike}
            disabled={authLoading || likeBusy}
            aria-pressed={isLiked}
            className={`story-like-btn ${isLiked ? 'is-liked' : ''}`}
          >
            <Heart
              size={19}
              fill={isLiked ? 'currentColor' : 'none'}
              className={isLiked ? 'story-heart-pop' : ''}
            />
            <span>いいね</span>
            <span className="story-like-count">{likeCount}</span>
          </button>

          <div className="story-comment-pill">
            <MessageCircle size={18} />
            <span>感想 {displayedCommentCount}</span>
          </div>
        </div>
      </div>

      <div className="story-comments-list">
        {commentsLoading ? (
          <div className="story-comments-empty">
            <Loader2 className="animate-spin" size={22} />
          </div>
        ) : comments.length === 0 ? (
          <div className="story-comments-empty">
            <p>まだ感想コメントはありません🍼</p>
            <small>お気に入りの章やドキドキしたシーンを教えてね！</small>
          </div>
        ) : (
          comments.map((c) => {
            const profile = profiles[c.authorId];
            const displayName = profile?.displayName || '名無しのおともだち';
            const isMine = Boolean(currentUser && currentUser.uid === c.authorId);

            return (
              <div key={c.id} className="story-comment-row">
                <a
                  href={`/user/${encodeURIComponent(c.authorId)}`}
                  className="story-comment-avatar"
                  title={`${displayName}のプロフィール`}
                >
                  {profile?.profileImageUrl ? (
                    <img src={profile.profileImageUrl} alt={displayName} />
                  ) : (
                    <span aria-hidden="true">🧸</span>
                  )}
                </a>
                <div className="story-comment-bubble">
                  <div className="story-comment-meta">
                    <a
                      href={`/user/${encodeURIComponent(c.authorId)}`}
                      className="story-comment-author"
                    >
                      {displayName}
                    </a>
                    <span className="story-comment-time">
                      {c.createdAt
                        ? formatDistanceToNow(c.createdAt, { addSuffix: true, locale: ja })
                        : 'たった今'}
                    </span>
                  </div>
                  <p className="story-comment-body">{c.content}</p>
                  {currentUser && (
                    <div className="story-comment-actions">
                      <button type="button" onClick={() => handleReply(displayName)}>
                        おへんじ
                      </button>
                      {isMine && (
                        <button
                          type="button"
                          className="is-delete"
                          disabled={deletingId === c.id}
                          onClick={() => handleDeleteComment(c.id)}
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
        <div className="story-comment-error" role="alert">
          {errorMsg}
        </div>
      )}

      <div className="story-comment-composer">
        {authLoading ? (
          <div className="story-login-box">読み込み中…</div>
        ) : currentUser ? (
          <form onSubmit={handleSubmitComment} className="story-comment-form">
            <textarea
              ref={textareaRef}
              value={commentInput}
              onChange={(e) => setCommentInput(e.target.value)}
              placeholder="物語の感想を入力…（Ctrl+Enterで送信）"
              maxLength={1000}
              rows={2}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  handleSubmitComment(e);
                }
              }}
            />
            <button type="submit" disabled={!commentInput.trim() || submitting}>
              {submitting ? <Loader2 className="animate-spin" size={18} /> : <Send size={18} />}
            </button>
          </form>
        ) : (
          <div className="story-login-box">
            <p>感想コメントを残すにはログインが必要です🧸</p>
            <a href={`/login?next=${encodeURIComponent(`${storyUrl}#reader-reactions`)}`}>
              🔑 ログインして感想を書く
            </a>
          </div>
        )}
      </div>

      <style>{`
        .story-reactions-card {
          margin-top: 32px;
          background: #ffffff;
          border-radius: 24px;
          padding: 26px 28px;
          box-shadow: 0 10px 30px rgba(0, 0, 0, 0.04);
          border: 1px solid rgba(220, 200, 210, 0.35);
          font-family: 'M PLUS Rounded 1c', sans-serif;
          line-height: 1.6;
        }
        .story-reactions-header {
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          justify-content: space-between;
          gap: 16px;
          padding-bottom: 18px;
          border-bottom: 1px solid #f6e3eb;
        }
        .story-reactions-title {
          margin: 0 0 4px;
          font-size: 1.2rem;
          font-weight: 800;
          color: #4a3e3d;
          text-align: left;
        }
        .story-reactions-sub {
          margin: 0;
          font-size: 0.88rem;
          color: #7d5b6b;
          text-align: left;
          line-height: 1.5;
        }
        .story-reactions-stats {
          display: flex;
          align-items: center;
          flex-wrap: wrap;
          gap: 10px;
        }
        .story-like-btn {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 9px 18px;
          border-radius: 999px;
          border: 1.5px solid #f3bfd2;
          background: #fff8fb;
          color: #7c5265;
          font-family: inherit;
          font-size: 0.92rem;
          font-weight: 800;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .story-like-btn:hover:not(:disabled) {
          border-color: #e45586;
          color: #d9346c;
          background: #ffecf3;
        }
        .story-like-btn.is-liked {
          background: #ffe2ee;
          border-color: #e45586;
          color: #d9346c;
        }
        .story-like-btn:disabled {
          opacity: 0.65;
          cursor: wait;
        }
        .story-like-count {
          background: rgba(217, 52, 108, 0.12);
          padding: 1px 8px;
          border-radius: 999px;
          font-size: 0.85rem;
        }
        .story-comment-pill {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 8px 15px;
          border-radius: 999px;
          background: #f5fcf9;
          border: 1.5px solid var(--mint-line, #9cdacd);
          color: var(--teal, #276c64);
          font-size: 0.88rem;
          font-weight: 800;
        }

        .story-comments-list {
          padding: 18px 0;
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .story-comments-empty {
          text-align: center;
          padding: 20px 12px;
          color: #937d87;
        }
        .story-comments-empty p {
          margin: 0 0 4px;
          font-weight: 700;
          font-size: 0.95rem;
          color: #886c79;
        }
        .story-comments-empty small {
          font-size: 0.82rem;
          color: #a8919b;
        }

        .story-comment-row {
          display: flex;
          align-items: flex-start;
          gap: 10px;
        }
        .story-comment-avatar {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          background: #ffe6ee;
          overflow: hidden;
          flex-shrink: 0;
          display: flex;
          align-items: center;
          justify-content: center;
          text-decoration: none;
        }
        .story-comment-avatar img {
          width: 100%;
          height: 100%;
          object-fit: cover;
        }
        .story-comment-bubble {
          flex: 1 1 auto;
          min-width: 0;
          background: #fffafb;
          border: 1px solid #f4e2ea;
          border-radius: 14px;
          border-top-left-radius: 4px;
          padding: 10px 14px;
          text-align: left;
        }
        .story-comment-meta {
          display: flex;
          align-items: baseline;
          justify-content: space-between;
          gap: 8px;
          margin-bottom: 4px;
        }
        .story-comment-author {
          font-weight: 800;
          font-size: 0.86rem;
          color: #4a3e3d;
          text-decoration: none;
        }
        .story-comment-author:hover {
          text-decoration: underline;
        }
        .story-comment-time {
          font-size: 0.74rem;
          color: #a08c95;
        }
        .story-comment-body {
          margin: 0;
          font-size: 0.92rem;
          line-height: 1.6;
          color: #4c3d44;
          white-space: pre-wrap;
          word-break: break-word;
          text-align: left;
        }
        .story-comment-actions {
          margin-top: 6px;
          display: flex;
          align-items: center;
          gap: 14px;
        }
        .story-comment-actions button {
          background: none;
          border: none;
          padding: 0;
          font-family: inherit;
          font-size: 0.78rem;
          font-weight: 700;
          color: var(--teal, #276c64);
          cursor: pointer;
          display: inline-flex;
          align-items: center;
          gap: 3px;
        }
        .story-comment-actions button.is-delete {
          color: #b45672;
        }

        .story-comment-error {
          margin-bottom: 12px;
          padding: 8px 12px;
          border-radius: 10px;
          background: #ffeef2;
          color: #a8244d;
          font-size: 0.82rem;
          font-weight: 700;
        }

        .story-comment-composer {
          padding-top: 14px;
          border-top: 1px solid #f6e3eb;
        }
        .story-comment-form {
          display: flex;
          align-items: flex-end;
          gap: 10px;
        }
        .story-comment-form textarea {
          flex: 1 1 auto;
          padding: 10px 14px;
          border-radius: 14px;
          border: 1.5px solid #edd3de;
          background: #fffafb;
          font-family: inherit;
          font-size: 0.92rem;
          color: #4a3e3d;
          resize: none;
          outline: none;
        }
        .story-comment-form textarea:focus {
          border-color: #d85887;
          background: #ffffff;
        }
        .story-comment-form button {
          width: 44px;
          height: 44px;
          border-radius: 14px;
          border: none;
          background: var(--brand, #d85887);
          color: #ffffff;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          flex-shrink: 0;
          transition: background 0.2s ease;
        }
        .story-comment-form button:hover:not(:disabled) {
          background: var(--rose, #ae3569);
        }
        .story-comment-form button:disabled {
          background: #e3cfd7;
          cursor: not-allowed;
        }

        .story-login-box {
          text-align: center;
          background: #fff6f9;
          border: 1px solid #f7d9e5;
          border-radius: 14px;
          padding: 12px;
        }
        .story-login-box p {
          margin: 0 0 8px;
          font-size: 0.86rem;
          font-weight: 700;
          color: #7d5b6b;
        }
        .story-login-box a {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 8px 18px;
          border-radius: 999px;
          background: var(--blush, #ffe6ee);
          color: var(--plum, #884563);
          font-size: 0.86rem;
          font-weight: 800;
          text-decoration: none;
        }
        .story-login-box a:hover {
          background: #ffd4e3;
        }

        @keyframes storyHeartPop {
          0% { transform: scale(1); }
          50% { transform: scale(1.3); }
          100% { transform: scale(1); }
        }
        .story-heart-pop {
          animation: storyHeartPop 0.28s ease-out;
        }

        @media (max-width: 640px) {
          .story-reactions-card {
            padding: 20px 16px;
          }
        }
      `}</style>
    </section>
  );
};

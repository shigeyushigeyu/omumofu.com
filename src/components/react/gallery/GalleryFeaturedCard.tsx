import React, { useState, useEffect, useCallback } from 'react';
import { Heart, MessageCircle } from 'lucide-react';
import { THEMES_MAP } from '../../../data/galleryThemes';
import { useAuth } from '../../../hooks/useAuth';
import {
  fetchSingleGalleryImageStats,
  checkGalleryImageHasLiked,
  toggleGalleryImageLike,
} from '../../../lib/galleryUtils';
import { GalleryLightboxModal } from './GalleryLightboxModal';

interface GalleryFeaturedCardProps {
  themeId: string;
  imageId: string;
}

export const GalleryFeaturedCard: React.FC<GalleryFeaturedCardProps> = ({
  themeId,
  imageId,
}) => {
  const theme = THEMES_MAP[themeId];
  const { currentUser, loading: authLoading } = useAuth();

  const [likeCount, setLikeCount] = useState(0);
  const [commentCount, setCommentCount] = useState(0);
  const [isLiked, setIsLiked] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);

  const imagePath = `/assets/images/gallery/${themeId}/${imageId}.webp`;

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('featured') === '1') {
      setModalOpen(true);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    fetchSingleGalleryImageStats(themeId, imageId).then((st) => {
      if (!mounted) return;
      setLikeCount(st.likeCount);
      setCommentCount(st.commentCount);
    });
    return () => {
      mounted = false;
    };
  }, [themeId, imageId]);

  useEffect(() => {
    if (authLoading) return;
    let mounted = true;
    checkGalleryImageHasLiked(themeId, imageId, currentUser?.uid ?? null).then((liked) => {
      if (mounted) setIsLiked(liked);
    });
    return () => {
      mounted = false;
    };
  }, [themeId, imageId, currentUser?.uid, authLoading]);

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
        themeId,
        imageId,
        targetLiked,
        currentUser?.uid ?? null
      );
      setIsLiked(res.liked);
      setLikeCount(res.likeCount);
    } catch (err) {
      console.error('Failed to toggle featured gallery like:', err);
      setIsLiked(prevLiked);
      setLikeCount(prevCount);
    } finally {
      setLikeBusy(false);
    }
  }, [authLoading, currentUser?.uid, imageId, isLiked, likeBusy, likeCount, themeId]);

  const openModal = () => {
    setModalOpen(true);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('featured', '1');
      window.history.replaceState({}, '', url.toString());
    }
  };

  const closeModal = () => {
    setModalOpen(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('featured')) {
        url.searchParams.delete('featured');
        window.history.replaceState({}, '', url.toString());
      }
    }
  };

  return (
    <section className="latest-image-section" aria-labelledby="latest-image-title">
      <h2 id="latest-image-title">🖼️ 最新画像</h2>

      <button
        type="button"
        className="featured-image-trigger"
        onClick={openModal}
        aria-label="最新画像を拡大してコメントを見る"
      >
        <img src={imagePath} alt={`最新画像（${theme?.title || themeId} No.${imageId}）`} decoding="async" />
      </button>

      <div className="featured-actions-row">
        <button
          type="button"
          onClick={handleToggleLike}
          disabled={authLoading || likeBusy}
          aria-pressed={isLiked}
          className={`featured-like-btn ${isLiked ? 'is-liked' : ''}`}
        >
          <Heart
            size={18}
            fill={isLiked ? 'currentColor' : 'none'}
            className={isLiked ? 'featured-heart-pop' : ''}
          />
          <span>いいね</span>
          <span className="featured-badge">{likeCount}</span>
        </button>

        <button
          type="button"
          onClick={openModal}
          className="featured-comment-btn"
        >
          <MessageCircle size={18} />
          <span>コメント</span>
          <span className="featured-badge">{commentCount}</span>
        </button>

        {theme && (
          <a href={`/gallery/${theme.id}`} className="featured-album-link">
            {theme.emoji} {theme.title}アルバムへ →
          </a>
        )}
      </div>

      {modalOpen && theme && (
        <GalleryLightboxModal
          theme={theme}
          imageIds={[imageId]}
          activeIndex={0}
          currentUser={currentUser}
          authLoading={authLoading}
          isLiked={isLiked}
          likeCount={likeCount}
          commentCount={commentCount}
          likeBusy={likeBusy}
          loginReturnUrl="/gallery?featured=1"
          onClose={closeModal}
          onToggleLike={handleToggleLike}
          onCommentCountChange={(_id, nextCount) => setCommentCount(nextCount)}
        />
      )}

      <style>{`
        .featured-image-trigger {
          display: block;
          margin: 0 auto;
          padding: 0;
          border: none;
          background: transparent;
          cursor: zoom-in;
          border-radius: 16px;
          overflow: hidden;
          transition: transform 0.25s ease, box-shadow 0.25s ease;
        }
        .featured-image-trigger:hover {
          transform: translateY(-2px);
          box-shadow: 0 10px 26px rgba(136, 69, 99, 0.14);
        }
        .featured-actions-row {
          margin-top: 16px;
          display: flex;
          align-items: center;
          justify-content: center;
          flex-wrap: wrap;
          gap: 10px;
        }
        .featured-like-btn,
        .featured-comment-btn {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          padding: 8px 16px;
          border-radius: 999px;
          font-family: inherit;
          font-size: 0.9rem;
          font-weight: 800;
          cursor: pointer;
          transition: all 0.2s ease;
        }
        .featured-like-btn {
          border: 1.5px solid #f3bfd2;
          background: #fff8fb;
          color: #7c5265;
        }
        .featured-like-btn:hover:not(:disabled) {
          border-color: #e45586;
          color: #d9346c;
          background: #ffecf3;
        }
        .featured-like-btn.is-liked {
          background: #ffe2ee;
          border-color: #e45586;
          color: #d9346c;
        }
        .featured-like-btn:disabled {
          opacity: 0.65;
          cursor: wait;
        }
        .featured-comment-btn {
          border: 1.5px solid var(--mint-line, #9cdacd);
          background: #f5fcf9;
          color: var(--teal, #276c64);
        }
        .featured-comment-btn:hover {
          background: #e2f8f3;
        }
        .featured-badge {
          background: rgba(0, 0, 0, 0.06);
          padding: 1px 8px;
          border-radius: 999px;
          font-size: 0.84rem;
        }
        .featured-like-btn.is-liked .featured-badge {
          background: rgba(217, 52, 108, 0.14);
        }
        .featured-album-link {
          display: inline-flex;
          align-items: center;
          padding: 8px 14px;
          border-radius: 999px;
          color: var(--plum, #884563);
          font-size: 0.86rem;
          font-weight: 800;
          text-decoration: none;
          background: #fff2f6;
          transition: background 0.2s ease;
        }
        .featured-album-link:hover {
          background: #ffe3ec;
        }
        @keyframes featuredHeartPop {
          0% { transform: scale(1); }
          50% { transform: scale(1.3); }
          100% { transform: scale(1); }
        }
        .featured-heart-pop {
          animation: featuredHeartPop 0.28s ease-out;
        }
      `}</style>
    </section>
  );
};

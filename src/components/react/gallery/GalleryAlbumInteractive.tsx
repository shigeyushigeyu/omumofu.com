import React, { useState, useEffect, useCallback } from 'react';
import { Heart, MessageCircle } from 'lucide-react';
import type { GalleryTheme } from '../../../data/galleryThemes';
import { useAuth } from '../../../hooks/useAuth';
import {
  makeGalleryImageId,
  fetchThemeGalleryStats,
  getGuestLikedMap,
  checkUserLikedForImages,
  toggleGalleryImageLike,
} from '../../../lib/galleryUtils';
import { GalleryLightboxModal } from './GalleryLightboxModal';

interface GalleryAlbumInteractiveProps {
  theme: GalleryTheme;
  initialCount?: number;
}

export const GalleryAlbumInteractive: React.FC<GalleryAlbumInteractiveProps> = ({
  theme,
  initialCount = 24,
}) => {
  const { currentUser, loading: authLoading } = useAuth();
  const [loadedCount, setLoadedCount] = useState(initialCount);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const [likeCounts, setLikeCounts] = useState<Record<string, number>>({});
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [busyMap, setBusyMap] = useState<Record<string, boolean>>({});
  const [loadedImgs, setLoadedImgs] = useState<Record<string, boolean>>({});

  // URL ?img=001 deep-link support (e.g. returning after /login)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const targetImg = params.get('img');
    if (targetImg) {
      const idx = theme.imageIds.indexOf(targetImg);
      if (idx !== -1) {
        if (idx >= loadedCount) {
          setLoadedCount(Math.min(theme.imageIds.length, idx + 12));
        }
        setActiveIndex(idx);
      }
    }
  }, [theme.id]);

  // Fetch theme-wide counts in 1 Firestore query, then resolve liked state
  useEffect(() => {
    let mounted = true;

    const loadStatsAndLikes = async () => {
      const statsMap = await fetchThemeGalleryStats(theme.id);
      if (!mounted) return;

      const nextLikes: Record<string, number> = {};
      const nextComments: Record<string, number> = {};
      const idsWithPositiveLikes: string[] = [];

      Object.values(statsMap).forEach((st) => {
        nextLikes[st.id] = st.likeCount;
        nextComments[st.id] = st.commentCount;
        if (st.likeCount > 0) {
          idsWithPositiveLikes.push(st.id);
        }
      });

      setLikeCounts(nextLikes);
      setCommentCounts(nextComments);

      if (authLoading) return;

      if (currentUser) {
        const userLikes = await checkUserLikedForImages(idsWithPositiveLikes, currentUser.uid);
        if (mounted) {
          setLikedMap(userLikes);
        }
      } else {
        const guestMap = getGuestLikedMap();
        if (mounted) {
          setLikedMap(guestMap);
        }
      }
    };

    loadStatsAndLikes();
    return () => {
      mounted = false;
    };
  }, [theme.id, currentUser?.uid, authLoading]);

  const handleToggleLike = useCallback(
    async (imageId: string, e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      if (authLoading) return;

      const docId = makeGalleryImageId(theme.id, imageId);
      if (busyMap[docId]) return;

      const prevLiked = Boolean(likedMap[docId]);
      const targetLiked = !prevLiked;
      const prevCount = likeCounts[docId] || 0;
      const optimisticCount = targetLiked ? prevCount + 1 : Math.max(0, prevCount - 1);

      // Optimistic update
      setLikedMap((prev) => ({ ...prev, [docId]: targetLiked }));
      setLikeCounts((prev) => ({ ...prev, [docId]: optimisticCount }));
      setBusyMap((prev) => ({ ...prev, [docId]: true }));

      try {
        const res = await toggleGalleryImageLike(
          theme.id,
          imageId,
          targetLiked,
          currentUser?.uid ?? null
        );
        setLikedMap((prev) => ({ ...prev, [docId]: res.liked }));
        setLikeCounts((prev) => ({ ...prev, [docId]: res.likeCount }));
      } catch (err) {
        console.error('Failed to toggle gallery image like:', err);
        // Revert optimistic update
        setLikedMap((prev) => ({ ...prev, [docId]: prevLiked }));
        setLikeCounts((prev) => ({ ...prev, [docId]: prevCount }));
      } finally {
        setBusyMap((prev) => ({ ...prev, [docId]: false }));
      }
    },
    [authLoading, busyMap, currentUser?.uid, likeCounts, likedMap, theme.id]
  );

  const handleCommentCountChange = useCallback(
    (imageId: string, nextCount: number) => {
      const docId = makeGalleryImageId(theme.id, imageId);
      setCommentCounts((prev) =>
        prev[docId] === nextCount ? prev : { ...prev, [docId]: nextCount }
      );
    },
    [theme.id]
  );

  const openModalAtIndex = (index: number) => {
    setActiveIndex(index);
    if (typeof window !== 'undefined') {
      const imgId = theme.imageIds[index];
      const url = new URL(window.location.href);
      url.searchParams.set('img', imgId);
      window.history.replaceState({}, '', url.toString());
    }
  };

  const closeModal = () => {
    setActiveIndex(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('img')) {
        url.searchParams.delete('img');
        window.history.replaceState({}, '', url.toString());
      }
    }
  };

  const navigateModal = (newIndex: number) => {
    setActiveIndex(newIndex);
    if (typeof window !== 'undefined') {
      const imgId = theme.imageIds[newIndex];
      const url = new URL(window.location.href);
      url.searchParams.set('img', imgId);
      window.history.replaceState({}, '', url.toString());
    }
  };

  const visibleImages = theme.imageIds.slice(0, loadedCount);
  const activeImageId = activeIndex !== null ? theme.imageIds[activeIndex] : null;
  const activeDocId = activeImageId ? makeGalleryImageId(theme.id, activeImageId) : '';

  return (
    <>
      <div className="gallery-masonry" id="gallery-masonry">
        {visibleImages.map((id, idx) => {
          const docId = makeGalleryImageId(theme.id, id);
          const isLiked = Boolean(likedMap[docId]);
          const lCount = likeCounts[docId] || 0;
          const cCount = commentCounts[docId] || 0;
          const isImgLoaded = Boolean(loadedImgs[id]);

          return (
            <div
              key={id}
              className="gallery-item"
              data-image-id={id}
              onClick={() => openModalAtIndex(idx)}
            >
              {!isImgLoaded && <div className="skeleton-shimmer" />}
              <img
                src={`/assets/images/gallery/${theme.id}/${id}.webp`}
                alt={`${theme.title} No.${id}`}
                loading="lazy"
                decoding="async"
                className="gallery-image"
                style={{ opacity: isImgLoaded ? 1 : undefined }}
                ref={(el) => {
                  if (el && el.complete && !loadedImgs[id]) {
                    setLoadedImgs((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
                  }
                }}
                onLoad={() =>
                  setLoadedImgs((prev) => (prev[id] ? prev : { ...prev, [id]: true }))
                }
              />

              <div className="gallery-card-bar">
                <span className="gallery-card-no">No.{id}</span>
                <div className="gallery-card-actions">
                  <button
                    type="button"
                    className={`gallery-card-like-btn ${isLiked ? 'is-liked' : ''}`}
                    onClick={(e) => handleToggleLike(id, e)}
                    disabled={authLoading || Boolean(busyMap[docId])}
                    aria-pressed={isLiked}
                    aria-label={`${theme.title} No.${id} にいいね（現在 ${lCount} 件）`}
                  >
                    <Heart
                      size={15}
                      fill={isLiked ? 'currentColor' : 'none'}
                      className={isLiked ? 'card-heart-pop' : ''}
                    />
                    <span>{lCount}</span>
                  </button>

                  <button
                    type="button"
                    className="gallery-card-comment-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      openModalAtIndex(idx);
                    }}
                    aria-label={`${theme.title} No.${id} のコメントを見る（現在 ${cCount} 件）`}
                  >
                    <MessageCircle size={15} />
                    <span>{cCount}</span>
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {loadedCount < theme.imageIds.length && (
        <div className="load-more-container">
          <button
            type="button"
            id="load-more-btn"
            className="load-more-btn"
            onClick={() => setLoadedCount((prev) => prev + 24)}
          >
            もっと見る 🍼
          </button>
        </div>
      )}

      {activeIndex !== null && activeImageId && (
        <GalleryLightboxModal
          theme={theme}
          imageIds={theme.imageIds}
          activeIndex={activeIndex}
          currentUser={currentUser}
          authLoading={authLoading}
          isLiked={Boolean(likedMap[activeDocId])}
          likeCount={likeCounts[activeDocId] || 0}
          commentCount={commentCounts[activeDocId] || 0}
          likeBusy={Boolean(busyMap[activeDocId])}
          loginReturnUrl={`/gallery/${theme.id}?img=${encodeURIComponent(activeImageId)}`}
          onClose={closeModal}
          onNavigate={navigateModal}
          onToggleLike={() => handleToggleLike(activeImageId)}
          onCommentCountChange={handleCommentCountChange}
        />
      )}
    </>
  );
};

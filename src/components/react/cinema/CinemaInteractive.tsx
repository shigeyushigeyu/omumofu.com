import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Heart, MessageCircle, Play } from 'lucide-react';
import { useAuth } from '../../../hooks/useAuth';
import {
  makeGalleryImageId,
  fetchThemeGalleryStats,
  getGuestLikedMap,
  checkUserLikedForImages,
  toggleGalleryImageLike,
} from '../../../lib/galleryUtils';
import { CinemaLightboxModal, CINEMA_THEME_ID } from './CinemaLightboxModal';

interface CinemaInteractiveProps {
  videoIds: string[];
  featuredVideoId: string;
  initialCount?: number;
}

export const CinemaInteractive: React.FC<CinemaInteractiveProps> = ({
  videoIds,
  featuredVideoId,
  initialCount = 24,
}) => {
  const { currentUser, loading: authLoading } = useAuth();
  const [loadedCount, setLoadedCount] = useState(initialCount);
  const [activeIndex, setActiveIndex] = useState<number | null>(null);

  const [likeCounts, setLikeCounts] = useState<Record<string, number>>({});
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [busyMap, setBusyMap] = useState<Record<string, boolean>>({});
  const [loadedVideos, setLoadedVideos] = useState<Record<string, boolean>>({});
  const [featuredLoaded, setFeaturedLoaded] = useState(false);

  const videoRefsMap = useRef<Map<string, HTMLVideoElement>>(new Map());
  const featuredVideoRef = useRef<HTMLVideoElement | null>(null);
  const modalOpenRef = useRef(false);
  modalOpenRef.current = activeIndex !== null;

  // URL ?video=085 or ?featured=1 deep-link support (e.g. returning after /login)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const targetVideo = params.get('video') || (params.get('featured') === '1' ? featuredVideoId : null);
    if (targetVideo) {
      const idx = videoIds.indexOf(targetVideo);
      if (idx !== -1) {
        if (idx >= loadedCount) {
          setLoadedCount(Math.min(videoIds.length, idx + 12));
        }
        setActiveIndex(idx);
      }
    }
  }, [featuredVideoId, videoIds]);

  // Fetch all cinema stats in 1 Firestore query, then resolve liked state
  useEffect(() => {
    let mounted = true;

    const loadStatsAndLikes = async () => {
      const statsMap = await fetchThemeGalleryStats(CINEMA_THEME_ID);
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
  }, [currentUser?.uid, authLoading]);

  // Lazy load & viewport autoplay/pause for visible grid videos
  const visibleVideos = videoIds.slice(0, loadedCount);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (!('IntersectionObserver' in window)) {
      videoRefsMap.current.forEach((video) => {
        video.defaultMuted = true;
        video.muted = true;
        if (!video.src && video.dataset.src) {
          video.src = video.dataset.src;
        }
        if (!modalOpenRef.current) {
          video.play().catch(() => {});
        }
      });
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          const video = entry.target as HTMLVideoElement;
          if (entry.isIntersecting) {
            video.defaultMuted = true;
            video.muted = true;
            if (!video.src && video.dataset.src) {
              video.src = video.dataset.src;
            }
            if (!modalOpenRef.current) {
              video.play().catch(() => {});
            }
          } else {
            video.pause();
          }
        });
      },
      { rootMargin: '180px 0px', threshold: 0.1 }
    );

    videoRefsMap.current.forEach((video) => observer.observe(video));
    if (featuredVideoRef.current) {
      const fv = featuredVideoRef.current;
      fv.defaultMuted = true;
      fv.muted = true;
      if (fv.readyState >= 2) {
        setFeaturedLoaded(true);
      }
      observer.observe(fv);
    }

    return () => observer.disconnect();
  }, [loadedCount, videoIds]);

  // Ensure featured video is visible and playing even if SSR loaded it before hydration
  useEffect(() => {
    const fv = featuredVideoRef.current;
    if (!fv) return;
    fv.defaultMuted = true;
    fv.muted = true;
    if (fv.readyState >= 2) {
      setFeaturedLoaded(true);
    }
    if (activeIndex === null) {
      fv.play().catch(() => {});
    }
  }, [featuredVideoId, activeIndex]);

  // Pause background videos while modal is open for smooth playback
  useEffect(() => {
    if (activeIndex !== null) {
      featuredVideoRef.current?.pause();
      videoRefsMap.current.forEach((video) => video.pause());
    } else {
      featuredVideoRef.current?.play().catch(() => {});
    }
  }, [activeIndex]);

  const handleToggleLike = useCallback(
    async (videoId: string, e?: React.MouseEvent) => {
      if (e) e.stopPropagation();
      if (authLoading) return;

      const docId = makeGalleryImageId(CINEMA_THEME_ID, videoId);
      if (busyMap[docId]) return;

      const prevLiked = Boolean(likedMap[docId]);
      const targetLiked = !prevLiked;
      const prevCount = likeCounts[docId] || 0;
      const optimisticCount = targetLiked ? prevCount + 1 : Math.max(0, prevCount - 1);

      setLikedMap((prev) => ({ ...prev, [docId]: targetLiked }));
      setLikeCounts((prev) => ({ ...prev, [docId]: optimisticCount }));
      setBusyMap((prev) => ({ ...prev, [docId]: true }));

      try {
        const res = await toggleGalleryImageLike(
          CINEMA_THEME_ID,
          videoId,
          targetLiked,
          currentUser?.uid ?? null
        );
        setLikedMap((prev) => ({ ...prev, [docId]: res.liked }));
        setLikeCounts((prev) => ({ ...prev, [docId]: res.likeCount }));
      } catch (err) {
        console.error('Failed to toggle cinema video like:', err);
        setLikedMap((prev) => ({ ...prev, [docId]: prevLiked }));
        setLikeCounts((prev) => ({ ...prev, [docId]: prevCount }));
      } finally {
        setBusyMap((prev) => ({ ...prev, [docId]: false }));
      }
    },
    [authLoading, busyMap, currentUser?.uid, likeCounts, likedMap]
  );

  const handleCommentCountChange = useCallback((videoId: string, nextCount: number) => {
    const docId = makeGalleryImageId(CINEMA_THEME_ID, videoId);
    setCommentCounts((prev) =>
      prev[docId] === nextCount ? prev : { ...prev, [docId]: nextCount }
    );
  }, []);

  const openModalByVideoId = (videoId: string) => {
    const idx = videoIds.indexOf(videoId);
    const targetIdx = idx !== -1 ? idx : 0;
    setActiveIndex(targetIdx);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('featured');
      url.searchParams.set('video', videoIds[targetIdx]);
      window.history.replaceState({}, '', url.toString());
    }
  };

  const openModalAtIndex = (index: number) => {
    setActiveIndex(index);
    if (typeof window !== 'undefined') {
      const vid = videoIds[index];
      const url = new URL(window.location.href);
      url.searchParams.delete('featured');
      url.searchParams.set('video', vid);
      window.history.replaceState({}, '', url.toString());
    }
  };

  const closeModal = () => {
    setActiveIndex(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('video') || url.searchParams.has('featured')) {
        url.searchParams.delete('video');
        url.searchParams.delete('featured');
        window.history.replaceState({}, '', url.toString());
      }
    }
  };

  const navigateModal = (newIndex: number) => {
    setActiveIndex(newIndex);
    if (typeof window !== 'undefined') {
      const vid = videoIds[newIndex];
      const url = new URL(window.location.href);
      url.searchParams.set('video', vid);
      window.history.replaceState({}, '', url.toString());
    }
  };

  const featuredDocId = makeGalleryImageId(CINEMA_THEME_ID, featuredVideoId);
  const featuredIsLiked = Boolean(likedMap[featuredDocId]);
  const featuredLikeCount = likeCounts[featuredDocId] || 0;
  const featuredCommentCount = commentCounts[featuredDocId] || 0;
  const featuredBusy = Boolean(busyMap[featuredDocId]);
  const featuredPath = `/assets/videos/cinema/${featuredVideoId}.mp4`;

  const activeVideoId = activeIndex !== null ? videoIds[activeIndex] : null;
  const activeDocId = activeVideoId ? makeGalleryImageId(CINEMA_THEME_ID, activeVideoId) : '';

  return (
    <>
      {/* 最新ピックアップ動画カード（画廊の最新画像カードと統一） */}
      <section className="latest-video-section" aria-labelledby="latest-video-title">
        <h2 id="latest-video-title">🎬 最新ムービー</h2>

        <button
          type="button"
          className="featured-video-trigger"
          onClick={() => openModalByVideoId(featuredVideoId)}
          aria-label={`最新ムービー No.${featuredVideoId} を拡大再生してコメントを見る`}
        >
          <div className="featured-video-frame">
            {!featuredLoaded && <div className="skeleton-shimmer" />}
            <video
              ref={(el) => {
                featuredVideoRef.current = el;
                if (el) {
                  el.defaultMuted = true;
                  el.muted = true;
                  if (el.readyState >= 2 && !featuredLoaded) {
                    setFeaturedLoaded(true);
                  }
                }
              }}
              src={featuredPath}
              muted
              loop
              autoPlay
              playsInline
              preload="auto"
              className="featured-video-player"
              style={{ opacity: featuredLoaded ? 1 : 0 }}
              onLoadedData={() => setFeaturedLoaded(true)}
              onCanPlay={() => setFeaturedLoaded(true)}
              onPlaying={() => setFeaturedLoaded(true)}
            />
            <span className="featured-video-pill">
              <Play size={13} fill="currentColor" />
              <span>No.{featuredVideoId}・タップで拡大</span>
            </span>
          </div>
        </button>

        <div className="featured-actions-row">
          <button
            type="button"
            onClick={(e) => handleToggleLike(featuredVideoId, e)}
            disabled={authLoading || featuredBusy}
            aria-pressed={featuredIsLiked}
            className={`featured-like-btn ${featuredIsLiked ? 'is-liked' : ''}`}
          >
            <Heart
              size={18}
              fill={featuredIsLiked ? 'currentColor' : 'none'}
              className={featuredIsLiked ? 'featured-heart-pop' : ''}
            />
            <span>いいね</span>
            <span className="featured-badge">{featuredLikeCount}</span>
          </button>

          <button
            type="button"
            onClick={() => openModalByVideoId(featuredVideoId)}
            className="featured-comment-btn"
          >
            <MessageCircle size={18} />
            <span>コメント</span>
            <span className="featured-badge">{featuredCommentCount}</span>
          </button>

          <button
            type="button"
            onClick={() => openModalByVideoId(featuredVideoId)}
            className="featured-expand-link"
          >
            🎬 大きく再生する →
          </button>
        </div>
      </section>

      {/* ムービー一覧セクション見出し */}
      <div className="cinema-list-heading">
        <h2>🎞️ ムービー一覧</h2>
        <span className="cinema-count-label">
          全 {videoIds.length} 本中 {visibleVideos.length} 本を表示中
        </span>
      </div>

      {/* 動画カードグリッド（画廊のカード操作バー・シマー表現と統一） */}
      <div className="cinema-masonry" id="cinema-masonry">
        {visibleVideos.map((id, idx) => {
          const docId = makeGalleryImageId(CINEMA_THEME_ID, id);
          const isLiked = Boolean(likedMap[docId]);
          const lCount = likeCounts[docId] || 0;
          const cCount = commentCounts[docId] || 0;
          const isLoaded = Boolean(loadedVideos[id]);
          const videoSrc = `/assets/videos/cinema/${id}.mp4`;

          return (
            <div
              key={id}
              className="cinema-item"
              data-video-id={id}
              onClick={() => openModalAtIndex(idx)}
            >
              {!isLoaded && <div className="skeleton-shimmer" />}
              <video
                data-src={videoSrc}
                muted
                loop
                playsInline
                preload="metadata"
                className="cinema-card-video"
                style={{ opacity: isLoaded ? 1 : undefined }}
                ref={(el) => {
                  if (el) {
                    el.defaultMuted = true;
                    el.muted = true;
                    videoRefsMap.current.set(id, el);
                    if (el.readyState >= 2 && !loadedVideos[id]) {
                      setLoadedVideos((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
                    }
                  } else {
                    videoRefsMap.current.delete(id);
                  }
                }}
                onLoadedData={() =>
                  setLoadedVideos((prev) => (prev[id] ? prev : { ...prev, [id]: true }))
                }
                onCanPlay={() =>
                  setLoadedVideos((prev) => (prev[id] ? prev : { ...prev, [id]: true }))
                }
                onPlaying={() =>
                  setLoadedVideos((prev) => (prev[id] ? prev : { ...prev, [id]: true }))
                }
              />

              <span className="cinema-play-badge" aria-hidden="true">
                <Play size={13} fill="currentColor" />
              </span>

              <div className="gallery-card-bar">
                <span className="gallery-card-no">No.{id}</span>
                <div className="gallery-card-actions">
                  <button
                    type="button"
                    className={`gallery-card-like-btn ${isLiked ? 'is-liked' : ''}`}
                    onClick={(e) => handleToggleLike(id, e)}
                    disabled={authLoading || Boolean(busyMap[docId])}
                    aria-pressed={isLiked}
                    aria-label={`おむつシネマ No.${id} にいいね（現在 ${lCount} 件）`}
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
                    aria-label={`おむつシネマ No.${id} のコメントを見る（現在 ${cCount} 件）`}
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

      {loadedCount < videoIds.length && (
        <div className="load-more-container">
          <button
            type="button"
            id="load-more-btn"
            className="load-more-btn"
            onClick={() => setLoadedCount((prev) => Math.min(videoIds.length, prev + 24))}
          >
            もっと見る 🍼（残り {videoIds.length - loadedCount} 本）
          </button>
        </div>
      )}

      {activeIndex !== null && activeVideoId && (
        <CinemaLightboxModal
          videoIds={videoIds}
          activeIndex={activeIndex}
          currentUser={currentUser}
          authLoading={authLoading}
          isLiked={Boolean(likedMap[activeDocId])}
          likeCount={likeCounts[activeDocId] || 0}
          commentCount={commentCounts[activeDocId] || 0}
          likeBusy={Boolean(busyMap[activeDocId])}
          loginReturnUrl={`/cinema?video=${encodeURIComponent(activeVideoId)}`}
          onClose={closeModal}
          onNavigate={navigateModal}
          onToggleLike={() => handleToggleLike(activeVideoId)}
          onCommentCountChange={handleCommentCountChange}
        />
      )}
    </>
  );
};

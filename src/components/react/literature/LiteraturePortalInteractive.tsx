import React, { useState, useEffect, useCallback } from 'react';
import { Heart, MessageCircle, BookOpen, Images } from 'lucide-react';
import { useAuth } from '../../../hooks/useAuth';
import {
  LITERATURE_THEME_ID,
  LITERATURE_SHELVES,
  LITERATURE_STORIES_MAP,
  type LiteratureStory,
} from '../../../data/literatureThemes';
import {
  makeGalleryImageId,
  fetchThemeGalleryStats,
  getGuestLikedMap,
  checkUserLikedForImages,
  toggleGalleryImageLike,
} from '../../../lib/galleryUtils';
import { LiteratureLightboxModal } from './LiteratureLightboxModal';

interface LiteraturePortalInteractiveProps {
  featuredStoryId: string;
}

export const LiteraturePortalInteractive: React.FC<LiteraturePortalInteractiveProps> = ({
  featuredStoryId,
}) => {
  const { currentUser, loading: authLoading } = useAuth();
  const featuredStory = LITERATURE_STORIES_MAP[featuredStoryId];

  const [likeCounts, setLikeCounts] = useState<Record<string, number>>({});
  const [commentCounts, setCommentCounts] = useState<Record<string, number>>({});
  const [likedMap, setLikedMap] = useState<Record<string, boolean>>({});
  const [busyMap, setBusyMap] = useState<Record<string, boolean>>({});
  const [loadedImgs, setLoadedImgs] = useState<Record<string, boolean>>({});

  const [modalState, setModalState] = useState<{
    story: LiteratureStory;
    initialSlideIndex: number;
  } | null>(null);

  // URL ?story=businesswoman or ?featured=1 deep-link support (e.g. returning after /login)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const storyParam =
      params.get('story') || (params.get('featured') === '1' ? featuredStoryId : null);
    if (storyParam && LITERATURE_STORIES_MAP[storyParam]) {
      setModalState({
        story: LITERATURE_STORIES_MAP[storyParam],
        initialSlideIndex: 0,
      });
    }
  }, [featuredStoryId]);

  // Fetch all literature stats in 1 Firestore query, then resolve liked state
  useEffect(() => {
    let mounted = true;

    const loadStatsAndLikes = async () => {
      const statsMap = await fetchThemeGalleryStats(LITERATURE_THEME_ID);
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

  const handleToggleLike = useCallback(
    async (storyId: string, e?: React.MouseEvent) => {
      if (e) {
        e.preventDefault();
        e.stopPropagation();
      }
      if (authLoading) return;

      const docId = makeGalleryImageId(LITERATURE_THEME_ID, storyId);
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
          LITERATURE_THEME_ID,
          storyId,
          targetLiked,
          currentUser?.uid ?? null
        );
        setLikedMap((prev) => ({ ...prev, [docId]: res.liked }));
        setLikeCounts((prev) => ({ ...prev, [docId]: res.likeCount }));
      } catch (err) {
        console.error('Failed to toggle literature story like:', err);
        setLikedMap((prev) => ({ ...prev, [docId]: prevLiked }));
        setLikeCounts((prev) => ({ ...prev, [docId]: prevCount }));
      } finally {
        setBusyMap((prev) => ({ ...prev, [docId]: false }));
      }
    },
    [authLoading, busyMap, currentUser?.uid, likeCounts, likedMap]
  );

  const handleCommentCountChange = useCallback((storyId: string, nextCount: number) => {
    const docId = makeGalleryImageId(LITERATURE_THEME_ID, storyId);
    setCommentCounts((prev) =>
      prev[docId] === nextCount ? prev : { ...prev, [docId]: nextCount }
    );
  }, []);

  const openModalForStory = (
    story: LiteratureStory,
    initialSlideIndex = 0,
    e?: React.MouseEvent
  ) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    setModalState({ story, initialSlideIndex });
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('featured');
      url.searchParams.set('story', story.id);
      window.history.replaceState({}, '', url.toString());
    }
  };

  const closeModal = () => {
    setModalState(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      if (url.searchParams.has('story') || url.searchParams.has('featured')) {
        url.searchParams.delete('story');
        url.searchParams.delete('featured');
        window.history.replaceState({}, '', url.toString());
      }
    }
  };

  const markImgLoaded = (key: string) => {
    setLoadedImgs((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  };

  const featuredDocId = featuredStory
    ? makeGalleryImageId(LITERATURE_THEME_ID, featuredStory.id)
    : '';
  const featuredIsLiked = Boolean(likedMap[featuredDocId]);
  const featuredLikeCount = likeCounts[featuredDocId] || 0;
  const featuredCommentCount = commentCounts[featuredDocId] || 0;
  const featuredBusy = Boolean(busyMap[featuredDocId]);
  const featuredImgKey = `featured-${featuredStory?.id || ''}`;

  const activeModalDocId = modalState
    ? makeGalleryImageId(LITERATURE_THEME_ID, modalState.story.id)
    : '';

  return (
    <>
      {/* 最新ピックアップ作品カード（おむつ画廊の GalleryFeaturedCard と統一） */}
      {featuredStory && (
        <section className="latest-story-section" aria-labelledby="latest-story-title">
          <h2 id="latest-story-title">📖 最新のお話</h2>

          <a
            href={featuredStory.url}
            className="featured-story-cover-link"
            title={`「${featuredStory.title}」の本編を読む`}
          >
            <div className="featured-story-frame">
              {!loadedImgs[featuredImgKey] && <div className="skeleton-shimmer" />}
              <img
                src={featuredStory.coverImage}
                alt={`最新のお話「${featuredStory.title}」表紙挿絵`}
                decoding="async"
                className="featured-story-img"
                style={{ opacity: loadedImgs[featuredImgKey] ? 1 : 0 }}
                ref={(el) => {
                  if (el && el.complete && !loadedImgs[featuredImgKey]) {
                    markImgLoaded(featuredImgKey);
                  }
                }}
                onLoad={() => markImgLoaded(featuredImgKey)}
              />
              <span className="featured-story-badge">
                {featuredStory.shelfEmoji} 全{featuredStory.chapterCount}章・挿絵{featuredStory.illustrations.length}枚
              </span>
            </div>
          </a>

          <div className="featured-story-meta">
            <span className="featured-story-shelf">
              {featuredStory.shelfEmoji} {featuredStory.shelfTitle}
            </span>
            <h3 className="featured-story-name">
              <a href={featuredStory.url}>{featuredStory.title}</a>
            </h3>
            <p className="featured-story-desc">{featuredStory.desc}</p>

            <div className="featured-story-tags" aria-label="作品タグ">
              {featuredStory.tags.map((tag) => (
                <span key={tag} className="featured-tag-chip">
                  #{tag}
                </span>
              ))}
            </div>
          </div>

          <div className="featured-actions-row">
            <button
              type="button"
              onClick={(e) => handleToggleLike(featuredStory.id, e)}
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
              onClick={(e) => openModalForStory(featuredStory, 0, e)}
              className="featured-comment-btn"
            >
              <MessageCircle size={18} />
              <span>感想・挿絵</span>
              <span className="featured-badge">{featuredCommentCount}</span>
            </button>

            <a href={featuredStory.url} className="featured-album-link">
              <BookOpen size={16} />
              <span>物語を読む →</span>
            </a>
          </div>
        </section>
      )}

      {/* 書棚（テーマ）カードグリッド（おむつ画廊の .theme-grid / .theme-card と統一） */}
      <div className="literature-list-heading">
        <h2>📚 書棚（テーマ別シリーズ）</h2>
        <span className="literature-count-label">全 {LITERATURE_SHELVES.length} シリーズ</span>
      </div>

      <div className="theme-grid">
        {LITERATURE_SHELVES.map((shelf) => {
          const primaryStory = shelf.stories[0] || null;
          const hasStories = shelf.stories.length > 0 && primaryStory !== null;
          const shelfImgKey = `shelf-${shelf.id}`;

          const primaryDocId = primaryStory
            ? makeGalleryImageId(LITERATURE_THEME_ID, primaryStory.id)
            : '';
          const primaryIsLiked = primaryDocId ? Boolean(likedMap[primaryDocId]) : false;
          const primaryLikeCount = primaryDocId ? likeCounts[primaryDocId] || 0 : 0;
          const primaryCommentCount = primaryDocId ? commentCounts[primaryDocId] || 0 : 0;

          if (hasStories && primaryStory) {
            return (
              <article key={shelf.id} className="theme-card">
                {/* カバー画像エリア（画廊の .theme-cover-wrapper + カード下部リアクションバー） */}
                <div className="theme-cover-wrapper">
                  <a
                    href={primaryStory.url}
                    className="theme-cover-link"
                    aria-label={`${shelf.title}「${primaryStory.title}」を読む`}
                  >
                    {!loadedImgs[shelfImgKey] && <div className="skeleton-shimmer" />}
                    <img
                      src={shelf.coverImage || primaryStory.coverImage}
                      alt={`${shelf.title} - ${primaryStory.title}`}
                      loading="lazy"
                      decoding="async"
                      className="theme-cover-image"
                      style={{ opacity: loadedImgs[shelfImgKey] ? 1 : 0 }}
                      ref={(el) => {
                        if (el && el.complete && !loadedImgs[shelfImgKey]) {
                          markImgLoaded(shelfImgKey);
                        }
                      }}
                      onLoad={() => markImgLoaded(shelfImgKey)}
                    />
                  </a>

                  <span className="image-count-badge">
                    {shelf.emoji} {shelf.stories.length}作品・全{primaryStory.chapterCount}章
                  </span>

                  <div className="gallery-card-bar">
                    <button
                      type="button"
                      className="gallery-card-illust-btn"
                      onClick={(e) => openModalForStory(primaryStory, 0, e)}
                      aria-label={`「${primaryStory.title}」の挿絵${primaryStory.illustrations.length}枚をプレビュー`}
                    >
                      <Images size={13} />
                      <span>挿絵{primaryStory.illustrations.length}枚</span>
                    </button>

                    <div className="gallery-card-actions">
                      <button
                        type="button"
                        className={`gallery-card-like-btn ${primaryIsLiked ? 'is-liked' : ''}`}
                        onClick={(e) => handleToggleLike(primaryStory.id, e)}
                        disabled={authLoading || Boolean(busyMap[primaryDocId])}
                        aria-pressed={primaryIsLiked}
                        aria-label={`「${primaryStory.title}」にいいね（現在 ${primaryLikeCount} 件）`}
                      >
                        <Heart
                          size={15}
                          fill={primaryIsLiked ? 'currentColor' : 'none'}
                          className={primaryIsLiked ? 'card-heart-pop' : ''}
                        />
                        <span>{primaryLikeCount}</span>
                      </button>

                      <button
                        type="button"
                        className="gallery-card-comment-btn"
                        onClick={(e) => openModalForStory(primaryStory, 0, e)}
                        aria-label={`「${primaryStory.title}」の感想コメントを見る（現在 ${primaryCommentCount} 件）`}
                      >
                        <MessageCircle size={15} />
                        <span>{primaryCommentCount}</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* テーマテキスト＆収録作品 */}
                <div className="theme-card-body">
                  <h3 className="theme-card-title">
                    <span>{shelf.emoji}</span> {shelf.title}
                  </h3>
                  <p className="theme-card-desc">{shelf.desc}</p>

                  <ul className="shelf-story-links">
                    {shelf.stories.map((st) => (
                      <li key={st.id}>
                        <a href={st.url} className="shelf-story-pill">
                          <span aria-hidden="true">📖</span>
                          <span className="shelf-story-pill-title">{st.title}</span>
                          <span className="shelf-story-pill-chapters">全{st.chapterCount}章</span>
                        </a>
                      </li>
                    ))}
                  </ul>

                  <a href={primaryStory.url} className="theme-card-action">
                    <span>物語を読む</span>
                    <span className="arrow-icon">→</span>
                  </a>
                </div>
              </article>
            );
          }

          return (
            <article key={shelf.id} className="theme-card is-coming-soon">
              <div
                className="theme-cover-wrapper"
                style={{ '--shelf-accent': shelf.accentColor } as React.CSSProperties}
              >
                <div className="coming-soon-cover">
                  <span className="coming-soon-emoji" aria-hidden="true">
                    {shelf.emoji}
                  </span>
                  <span className="coming-soon-sub">Coming Soon 🍼</span>
                </div>
                <span className="image-count-badge is-muted">
                  {shelf.emoji} 準備中
                </span>
              </div>

              <div className="theme-card-body">
                <h3 className="theme-card-title">
                  <span>{shelf.emoji}</span> {shelf.title}
                </h3>
                <p className="theme-card-desc">{shelf.desc}</p>

                <div className="shelf-coming-pill" aria-disabled="true">
                  <span aria-hidden="true">🍼</span>
                  <span>{shelf.comingSoonLabel || '新作を準備中です'}</span>
                </div>

                <div className="theme-card-action is-disabled">
                  <span>公開をおたのしみに</span>
                  <span>🧸</span>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {modalState && (
        <LiteratureLightboxModal
          story={modalState.story}
          initialSlideIndex={modalState.initialSlideIndex}
          currentUser={currentUser}
          authLoading={authLoading}
          isLiked={Boolean(likedMap[activeModalDocId])}
          likeCount={likeCounts[activeModalDocId] || 0}
          commentCount={commentCounts[activeModalDocId] || 0}
          likeBusy={Boolean(busyMap[activeModalDocId])}
          loginReturnUrl={`/literature?story=${encodeURIComponent(modalState.story.id)}`}
          onClose={closeModal}
          onToggleLike={() => handleToggleLike(modalState.story.id)}
          onCommentCountChange={handleCommentCountChange}
        />
      )}
    </>
  );
};

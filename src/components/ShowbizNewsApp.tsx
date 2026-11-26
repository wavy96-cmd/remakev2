import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpenCheck,
  Clock,
  Eye,
  Loader2,
  Newspaper,
  RefreshCw,
  Sparkles,
} from 'lucide-react';
import type {
  ArkState,
  ShowbizNewsArticle,
  ShowbizNewsCategory,
  ShowbizPhoneState,
} from '../types/ark';
import { hasImageGeneratorConfigured } from '../types/ark';
import { useResolvedMediaUrl } from '../hooks/useResolvedMediaUrl';
import {
  buildNewsArticleStoryBridgePrompt,
  formatCompactMediaCount,
  generateNewsThumbnailWithAi,
  getStoryClockCompactLabel,
  refreshShowbizNewsWithAi,
} from '../utils/showbizMediaEngine';
import { getShowbizMcProfile } from '../utils/showbizPhone';

type NewsFilter = 'all' | ShowbizNewsCategory;

interface ShowbizNewsAppProps {
  state: ArkState;
  phone: ShowbizPhoneState;
  onUpdatePhone: (
    updater: (prev: ShowbizPhoneState) => ShowbizPhoneState,
  ) => void;
  onBridgeToStory: (
    storyPrompt: string,
    options?: { autoSend?: boolean },
  ) => void;
  onShowBanner?: (text: string, type?: 'info' | 'err') => void;
}

const NEWS_CATEGORY_LABELS: Record<ShowbizNewsCategory, string> = {
  drama: 'Drama',
  interview: 'Phỏng vấn',
  music: 'Âm nhạc',
  fashion: 'Thời trang',
  industry: 'Hậu trường',
};

const NewsThumbnail: React.FC<{
  article: ShowbizNewsArticle;
  variant?: 'list' | 'hero';
}> = React.memo(({ article, variant = 'list' }) => {
  const { resolvedUrl } = useResolvedMediaUrl(article.thumbnailData, {
    keyHint: `sb_news_th_${article.id}`,
    pageIndex: null,
    kind: 'misc',
    enabled: Boolean(article.thumbnailData),
  });
  const [failed, setFailed] = useState(false);

  const containerClass =
    variant === 'hero'
      ? 'relative h-44 w-full overflow-hidden rounded-2xl ring-1 ring-white/12 sm:h-52'
      : 'relative h-[78px] w-[104px] shrink-0 overflow-hidden rounded-xl ring-1 ring-white/12 sm:h-[84px] sm:w-[116px]';

  return (
    <div
      className={containerClass}
      style={{
        background:
          article.accentGradient ||
          'linear-gradient(135deg, #881337 0%, #be123c 45%, #111827 100%)',
      }}
    >
      {resolvedUrl && !failed ? (
        <>
          <img
            src={resolvedUrl}
            alt={article.headline}
            loading="lazy"
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => setFailed(true)}
            className="h-full w-full object-cover"
          />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
        </>
      ) : (
        <div className="flex h-full w-full flex-col items-center justify-center p-2 text-center text-white/90">
          <Newspaper
            className={variant === 'hero' ? 'h-8 w-8 opacity-90' : 'h-5 w-5 opacity-90'}
          />
          <span className="mt-1 line-clamp-1 text-[10px] font-semibold tracking-wide text-white/85">
            {article.sourceOutlet}
          </span>
        </div>
      )}
      {article.isBreaking && (
        <span className="absolute top-1.5 left-1.5 rounded bg-rose-600/95 px-1.5 py-0.5 text-[9.5px] font-bold text-white">
          TIN NÓNG
        </span>
      )}
    </div>
  );
});

export const ShowbizNewsApp: React.FC<ShowbizNewsAppProps> = React.memo(
  ({ state, phone, onUpdatePhone, onBridgeToStory, onShowBanner }) => {
    const mc = useMemo(
      () => getShowbizMcProfile(state),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [
        state.player,
        state.companions,
        state.activeCompanionId,
        state.activeStoryCompanionId,
        state.portraitBank?.portraits,
        state.showbizPhone?.customDisplayName,
        state.showbizPhone?.customHandle,
      ],
    );

    const storyClockLabel = getStoryClockCompactLabel(state);
    const articles = phone.newsArticles || [];
    const canGenImages = hasImageGeneratorConfigured(state.config);

    const [filter, setFilter] = useState<NewsFilter>('all');
    const [selectedArticleId, setSelectedArticleId] = useState<string | null>(
      null,
    );
    const [refreshing, setRefreshing] = useState(false);
    const [generatingThumbId, setGeneratingThumbId] = useState<string | null>(
      null,
    );

    const filteredArticles = useMemo(() => {
      if (filter === 'all') return articles;
      return articles.filter((a) => a.category === filter);
    }, [articles, filter]);

    const selectedArticle = useMemo(() => {
      if (!selectedArticleId) return null;
      return articles.find((a) => a.id === selectedArticleId) || null;
    }, [articles, selectedArticleId]);

    const handleRefreshNews = async () => {
      if (refreshing) return;
      setRefreshing(true);
      try {
        const res = await refreshShowbizNewsWithAi(state, phone);
        if (res.ok) {
          onUpdatePhone((prev) => ({
            ...prev,
            newsArticles: res.articles,
            lastNewsUpdatedAt: Date.now(),
          }));
          setSelectedArticleId(null);
          onShowBanner?.(res.note, 'info');
        }
      } finally {
        setRefreshing(false);
      }
    };

    const handleGenerateArticleThumbnail = async (
      article: ShowbizNewsArticle,
    ) => {
      if (generatingThumbId === article.id) return;
      setGeneratingThumbId(article.id);
      try {
        const res = await generateNewsThumbnailWithAi(state, article);
        if (res.ok && res.thumbnailData) {
          onUpdatePhone((prev) => ({
            ...prev,
            newsArticles: (prev.newsArticles || []).map((a) =>
              a.id === article.id
                ? { ...a, thumbnailData: res.thumbnailData }
                : a,
            ),
          }));
          onShowBanner?.(res.note, 'info');
        } else {
          onShowBanner?.(res.note, 'err');
        }
      } finally {
        setGeneratingThumbId(null);
      }
    };

    const handleBridgeArticle = (article: ShowbizNewsArticle) => {
      const prompt = buildNewsArticleStoryBridgePrompt(
        article,
        mc.realName || mc.name,
      );
      onUpdatePhone((prev) => ({
        ...prev,
        newsArticles: (prev.newsArticles || []).map((a) =>
          a.id === article.id ? { ...a, bridgedToStoryAt: Date.now() } : a,
        ),
      }));
      onBridgeToStory(prompt, { autoSend: true });
    };

    // ARTICLE DETAIL VIEW
    if (selectedArticle) {
      return (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#101829] px-3 py-2.5">
            <button
              type="button"
              onClick={() => setSelectedArticleId(null)}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-white/[0.07] px-3 text-xs font-semibold text-slate-100 ring-1 ring-inset ring-white/[0.1] hover:bg-white/[0.12] whitespace-nowrap"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Danh sách tin</span>
            </button>

            <div className="flex items-center gap-1.5">
              {canGenImages && (
                <button
                  type="button"
                  disabled={generatingThumbId === selectedArticle.id}
                  onClick={() =>
                    void handleGenerateArticleThumbnail(selectedArticle)
                  }
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-fuchsia-500/18 px-2.5 text-[11px] font-semibold text-fuchsia-100 ring-1 ring-inset ring-fuchsia-400/35 hover:bg-fuchsia-500/28 disabled:opacity-50 whitespace-nowrap"
                >
                  {generatingThumbId === selectedArticle.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="h-3.5 w-3.5" />
                  )}
                  <span>Tạo ảnh báo</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => handleBridgeArticle(selectedArticle)}
                className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-sky-500/22 px-3 text-[11.5px] font-semibold text-sky-100 ring-1 ring-inset ring-sky-400/40 hover:bg-sky-500/32 whitespace-nowrap"
              >
                <BookOpenCheck className="h-3.5 w-3.5" />
                <span>Đưa vào truyện</span>
              </button>
            </div>
          </div>

          <article className="space-y-3.5 rounded-2xl border border-white/[0.08] bg-[#101829] p-3.5 sm:p-4">
            <NewsThumbnail article={selectedArticle} variant="hero" />

            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-400">
                <span className="font-semibold text-amber-300">
                  {selectedArticle.sourceOutlet}
                </span>
                <span aria-hidden="true">·</span>
                <span>{NEWS_CATEGORY_LABELS[selectedArticle.category]}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedArticle.publishedLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="h-3 w-3" />
                  {selectedArticle.readMinutes} phút đọc
                </span>
                <span aria-hidden="true">·</span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Eye className="h-3 w-3" />
                  {formatCompactMediaCount(selectedArticle.viewsCount)}
                </span>
              </div>

              <h3 className="text-base font-bold leading-snug text-white [text-wrap:balance] sm:text-lg">
                {selectedArticle.headline}
              </h3>

              {selectedArticle.subheadline && (
                <p className="text-xs font-medium leading-relaxed text-slate-300">
                  {selectedArticle.subheadline}
                </p>
              )}

              {selectedArticle.authorByline && (
                <p className="text-[11px] text-slate-400">
                  Thực hiện: {selectedArticle.authorByline}
                </p>
              )}
            </div>

            {selectedArticle.quoteHighlight && (
              <blockquote className="rounded-xl border border-amber-400/25 bg-amber-500/[0.07] px-3.5 py-2.5 text-xs italic leading-relaxed text-amber-100">
                {selectedArticle.quoteHighlight}
              </blockquote>
            )}

            <div className="space-y-2.5 text-[12.5px] leading-relaxed text-slate-200">
              {selectedArticle.bodyParagraphs.map((para, idx) => (
                <p key={idx}>{para}</p>
              ))}
            </div>

            {selectedArticle.relatedCharacters.length > 0 && (
              <div className="border-t border-white/[0.06] pt-2.5 text-[11px] text-slate-400">
                <span className="font-semibold text-slate-300">
                  Nhân vật liên quan:{' '}
                </span>
                <span>{selectedArticle.relatedCharacters.join(' · ')}</span>
              </div>
            )}

            <button
              type="button"
              onClick={() => handleBridgeArticle(selectedArticle)}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-sky-500/22 px-4 text-xs font-bold text-sky-100 ring-1 ring-inset ring-sky-400/40 transition-colors hover:bg-sky-500/32"
            >
              <BookOpenCheck className="h-4 w-4" />
              <span>Đưa bài báo này vào mạch truyện chính</span>
            </button>
          </article>
        </div>
      );
    }

    // NEWS FEED LIST VIEW
    return (
      <div className="space-y-3">
        {/* Showbiz News Header */}
        <div className="rounded-2xl border border-white/[0.08] bg-[#101829] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-amber-500 to-rose-600 text-white shadow-sm">
                <Newspaper className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-white">
                  Tin tức Showbiz
                </h3>
                <p className="truncate text-[11px] text-slate-400">
                  {storyClockLabel} · Tự tổng hợp drama &amp; phỏng vấn từ truyện chính và MXH
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleRefreshNews()}
              disabled={refreshing}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-amber-500/22 px-3 text-xs font-semibold text-amber-100 ring-1 ring-inset ring-amber-400/40 transition-colors hover:bg-amber-500/32 disabled:opacity-50 whitespace-nowrap"
            >
              {refreshing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>Tổng hợp tin mới</span>
            </button>
          </div>

          {/* Category Filter Bar */}
          <div className="no-scrollbar mt-2.5 flex items-center gap-1 overflow-x-auto pb-0.5">
            {(
              [
                { id: 'all' as const, label: 'Tất cả' },
                { id: 'drama' as const, label: 'Drama' },
                { id: 'interview' as const, label: 'Phỏng vấn' },
                { id: 'music' as const, label: 'Âm nhạc' },
                { id: 'fashion' as const, label: 'Thời trang' },
                { id: 'industry' as const, label: 'Hậu trường' },
              ] as const
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setFilter(cat.id)}
                className={`min-h-[34px] shrink-0 rounded-lg px-2.5 text-[11.5px] font-semibold transition-colors whitespace-nowrap ${
                  filter === cat.id
                    ? 'bg-amber-500/22 text-amber-100 ring-1 ring-inset ring-amber-400/40'
                    : 'bg-white/[0.04] text-slate-400 hover:bg-white/[0.09] hover:text-slate-200'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>
        </div>

        {/* Articles List */}
        {articles.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#101829] p-5 text-center">
            <Newspaper className="mx-auto h-7 w-7 text-amber-400" />
            <p className="mt-2 text-xs font-semibold text-slate-100">
              Chưa có bản tin Showbiz nào cho diễn biến hiện tại
            </p>
            <p className="mt-1 text-[11.5px] text-slate-400">
              AI sẽ tự động tổng hợp các tiêu đề drama, phỏng vấn nghệ sĩ và tiêu điểm giải trí bám sát mạch truyện chính cùng bài đăng MXH.
            </p>
            <button
              type="button"
              onClick={() => void handleRefreshNews()}
              disabled={refreshing}
              className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-500/24 px-4 text-xs font-semibold text-amber-50 ring-1 ring-inset ring-amber-400/40 hover:bg-amber-500/34 disabled:opacity-50"
            >
              {refreshing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="h-3.5 w-3.5" />
              )}
              <span>Tổng hợp Tin tức Showbiz ngay</span>
            </button>
          </div>
        ) : filteredArticles.length === 0 ? (
          <div className="rounded-2xl border border-white/[0.08] bg-[#101829] p-4 text-center text-xs text-slate-400">
            Chưa có bài báo nào trong chuyên mục này.
          </div>
        ) : (
          <div className="space-y-2.5">
            {filteredArticles.map((article) => (
              <article
                key={article.id}
                className="rounded-2xl border border-white/[0.08] bg-[#101829] p-3 transition-colors hover:border-white/[0.15]"
              >
                <div className="flex gap-3">
                  <NewsThumbnail article={article} variant="list" />

                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-x-1.5 text-[10.5px] text-slate-400">
                      <span className="font-semibold text-amber-300">
                        {article.sourceOutlet}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{NEWS_CATEGORY_LABELS[article.category]}</span>
                      <span aria-hidden="true">·</span>
                      <span className="truncate">{article.publishedLabel}</span>
                    </div>

                    <h4 className="line-clamp-2 text-[13px] font-bold leading-snug text-slate-50">
                      {article.headline}
                    </h4>

                    <p className="line-clamp-2 text-[11.5px] leading-relaxed text-slate-400">
                      {article.subheadline}
                    </p>
                  </div>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2">
                  <div className="flex items-center gap-2 text-[10.5px] text-slate-400 tabular-nums">
                    <span>{formatCompactMediaCount(article.viewsCount)} lượt đọc</span>
                    <span aria-hidden="true">·</span>
                    <span>{article.readMinutes} phút</span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedArticleId(article.id)}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl bg-white/[0.07] px-3 text-[11.5px] font-semibold text-slate-100 ring-1 ring-inset ring-white/[0.1] hover:bg-white/[0.13] whitespace-nowrap"
                    >
                      <span>Xem chi tiết</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleBridgeArticle(article)}
                      className="inline-flex min-h-[36px] shrink-0 items-center gap-1 rounded-xl bg-sky-500/20 px-2.5 text-[11.5px] font-semibold text-sky-100 ring-1 ring-inset ring-sky-400/40 hover:bg-sky-500/30 whitespace-nowrap"
                    >
                      <BookOpenCheck className="h-3.5 w-3.5 shrink-0" />
                      <span>Đưa vào truyện</span>
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    );
  },
);

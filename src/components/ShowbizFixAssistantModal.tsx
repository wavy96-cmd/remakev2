import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bot,
  CheckCircle2,
  DatabaseZap,
  FilterX,
  Globe2,
  MessageSquareText,
  Newspaper,
  RefreshCw,
  Send,
  ShieldCheck,
  Sliders,
  Sparkles,
  Wrench,
  X,
} from 'lucide-react';
import type {
  ArkState,
  ShowbizPhoneState,
  ShowbizRegionId,
} from '../types/ark';
import {
  callAiJsonOrTextDetailed,
  DEFAULT_PROXY_MODEL,
} from '../utils/api';
import {
  formatCompactCountDot,
  formatUsdStandard,
} from '../utils/currencyFormat';
import {
  ensureShowbizEconomyState,
  refreshShowbizChartsAndMarket,
  syncCharacterAssetsIntoEconomy,
} from '../utils/showbizEconomy';
import {
  evaluateMainShowbizFame,
  refreshShowbizNewsWithAi,
  refreshShowbizTrendingWithAi,
  syncYoutubeSubLeaderboard,
} from '../utils/showbizMediaEngine';
import {
  buildShowbizPhoneEffectiveState,
  buildShowbizProtectedMainKeys,
  buildShowbizWorkTitleKeys,
  cleanJunkShowbizContacts,
  cleanJunkShowbizPosts,
  getShowbizMcProfile,
  parseShowbizJsonSafe,
  resolveShowbizPhoneRuntimeSummary,
} from '../utils/showbizPhone';
import {
  buildRegionSpotifyCharts,
  getShowbizRegionMeta,
  isForeignCreatorForRegion,
  resolveShowbizRegion,
  runShowbizDiagnostics,
  SHOWBIZ_REGION_OPTIONS,
  STARTING_FAME_PRESETS,
  type ShowbizDiagnosticItem,
} from '../utils/showbizRegionEngine';
import { normalizeShowbizPhoneState } from '../utils/storage';
import { CurrencyInput } from './CurrencyInput';

interface ShowbizFixAssistantModalProps {
  open: boolean;
  onClose: () => void;
  state: ArkState;
  phone: ShowbizPhoneState;
  onUpdatePhone: (
    updater: (prev: ShowbizPhoneState) => ShowbizPhoneState,
  ) => void;
  onShowBanner?: (text: string, type?: 'info' | 'err') => void;
}

type QuickMaintenanceId =
  | 'resync_charts_100'
  | 'filter_foreign_artists'
  | 'reset_world_news'
  | 'fix_skewed_data';

type FixActionId = ShowbizDiagnosticItem['id'] | QuickMaintenanceId | 'all';

interface FixChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  badges?: string[];
  createdAt: number;
}

interface ApplyFixResult {
  region: ShowbizRegionId;
  regionLabel: string;
  summaryLabel: string;
  executedActions: FixActionId[];
  removedContacts: number;
  removedPosts: number;
  youtubeCount: number;
  billboardCount: number;
  regionalCount: number;
  spotifyGlobalCount: number;
  spotifyRegionalCount: number;
  spotifyViralCount: number;
  newsCount: number;
  personalBalanceUsd: number;
  resolvedWarnings: ShowbizDiagnosticItem[];
  remainingIssues: ShowbizDiagnosticItem[];
}

interface AiFixPlanPayload {
  mode?: 'repair' | 'diagnose_only' | 'out_of_scope' | string;
  actions?: string[];
  targetRegion?: string | null;
  identified?: string;
  reply?: string;
  nextStep?: string;
}

const VALID_FIX_ACTION_SET = new Set<FixActionId>([
  'all',
  'resync_charts_100',
  'filter_foreign_artists',
  'reset_world_news',
  'fix_skewed_data',
  'region_mismatch',
  'chart_privilege_or_size',
  'spotify_missing',
  'currency_assets',
  'junk_data',
  'news_balance',
]);

const VALID_REGION_SET = new Set<ShowbizRegionId>(
  SHOWBIZ_REGION_OPTIONS.map((o) => o.id),
);

const FIX_CHAT_QUICK_PROMPTS = [
  'Sửa hết các cảnh báo chấm than vàng giúp mình',
  'Spotify đang 0/100 và BXH chưa đủ 100 vị trí',
  'BXH Melon / khu vực bị lệch hoặc có nghệ sĩ ngoại lai',
  'Tin tức toàn xoay quanh Main & lỗi tiền tệ',
  'Giải thích các cảnh báo hiện tại giúp mình',
];

function resolveFixAssistantSecondaryRuntime(state: ArkState): {
  effectiveState: ArkState;
  model: string;
  isReady: boolean;
} {
  const effectiveState = buildShowbizPhoneEffectiveState(state);
  const runtime = resolveShowbizPhoneRuntimeSummary(state.config);
  const cfg = state.config;
  const flashOrSecondaryModel = (
    cfg?.showbizPhoneConfig?.model ||
    cfg?.taskModels?.showbizPhone ||
    cfg?.taskModels?.utility ||
    cfg?.taskModels?.suggestions ||
    runtime.effectiveModel ||
    cfg?.model ||
    DEFAULT_PROXY_MODEL
  ).trim();
  const isReady = Boolean(effectiveState.config.proxyUrl?.trim());
  return {
    effectiveState: {
      ...effectiveState,
      config: {
        ...effectiveState.config,
        model: flashOrSecondaryModel,
        taskModels: {
          ...(effectiveState.config.taskModels || {}),
          showbizPhone: flashOrSecondaryModel,
        },
      },
    },
    model: flashOrSecondaryModel,
    isReady,
  };
}

function stripModelThinking(raw: string): string {
  return String(raw || '')
    .replace(/<think>[\s\S]*?<\/think>/gi, '')
    .replace(/<thought>[\s\S]*?<\/thought>/gi, '')
    .trim();
}

function detectExplicitRegionSwitch(raw: string): ShowbizRegionId | null {
  const s = raw.toLowerCase();
  const wantsSwitch =
    /(chuyển|đổi|đặt|set|sang|về vùng|về khu vực|dùng vùng|bối cảnh)/i.test(s);
  if (!wantsSwitch) return null;
  if (/(hàn quốc|han quoc|k-?pop|seoul|melon)/i.test(s)) return 'kpop_korea';
  if (/(việt nam|viet nam|v-?pop|hà nội|sài gòn|tp\.?hcm)/i.test(s))
    return 'vpop_vietnam';
  if (/(nhật bản|nhat ban|j-?pop|tokyo|oricon)/i.test(s)) return 'jpop_japan';
  if (/(bờ đông|east coast|new york|nyc|atlanta)/i.test(s))
    return 'us_east_global';
  if (/(bờ tây|west coast|los angeles|california|\bla\b|hollywood)/i.test(s))
    return 'us_west_global';
  if (/(anh quốc|uk|london|châu âu|europe)/i.test(s)) return 'uk_europe';
  if (/(quốc tế|global|toàn cầu|us-global)/i.test(s))
    return 'global_international';
  return null;
}

function inferFixActionsFromUserText(
  text: string,
  liveDiags: ShowbizDiagnosticItem[],
): {
  actions: FixActionId[];
  labels: string[];
  explicitRegion: ShowbizRegionId | null;
  isStatusOnly: boolean;
  wantsRepair: boolean;
  mentionsMelon: boolean;
} {
  const lower = text.toLowerCase();
  const explicitRegion = detectExplicitRegionSwitch(text);
  const mentionsYellowWarn =
    /(chấm than|cảnh báo|vàng|chưa đủ 100|0\/100|20\/100|30\/100|thiếu vị trí|bù đủ|lấp đủ|sửa hết|fix hết|xử lý hết|toàn bộ|tất cả)/i.test(
      lower,
    );
  const mentionsCurrency =
    /(tiền|dấu chấm|dấu phẩy|số dư|nan|tài sản|garage|bđs|bất động sản|ngân hàng|catalog|lệch số|định dạng tiền)/i.test(
      lower,
    );
  const mentionsForeign =
    /(ngoại lai|lạc vùng|nghệ sĩ việt|rác|danh bạ|feed|bài đăng|lạc hệ|nhiễu)/i.test(
      lower,
    );
  const mentionsMelon = /(melon|k-?pop|hàn quốc|han quoc)/i.test(lower);
  const mentionsSpotify = /(spotify|viral 50|global 100|0\/100)/i.test(lower);
  const mentionsCharts =
    /(bxh|chart|top 100|top 50|melon|billboard|spotify|youtube|nhét main|ưu tiên|hạng ảo|triệu sub|sub|bảng xếp hạng|thiếu bài|lệch vùng|chưa đủ 100|20\/100|30\/100)/i.test(
      lower,
    );
  const mentionsNews =
    /(tin tức|báo chí|trending|xoay quanh main|thế giới|news|video hot)/i.test(
      lower,
    );
  const explicitFixVerb =
    /(sửa|fix|vá|khởi tạo|bù đủ|lấp đủ|đồng bộ|làm sạch|lọc bỏ|tái thiết lập|reset|chỉnh lại|cập nhật lại|xử lý)/i.test(
      lower,
    );
  const asksExplainOnly =
    /(giải thích|tại sao|vì sao|là gì|xem lại trạng thái|kiểm tra xem|ổn chưa|còn lỗi gì)/i.test(
      lower,
    ) && !explicitFixVerb;

  const isStatusOnly =
    asksExplainOnly &&
    !explicitRegion &&
    !mentionsYellowWarn &&
    !mentionsCurrency &&
    !mentionsForeign &&
    !mentionsCharts &&
    !mentionsNews;

  const actions: FixActionId[] = [];
  const labels: string[] = [];

  if (explicitRegion) {
    labels.push(
      `Đổi khu vực mặc định sang ${getShowbizRegionMeta(explicitRegion).shortLabel}`,
    );
    actions.push('all');
  }
  if (mentionsYellowWarn) {
    const activeWarnIds = liveDiags
      .filter((d) => d.severity !== 'ok')
      .map((d) => d.id);
    labels.push(
      activeWarnIds.length > 0
        ? `Xử lý ${activeWarnIds.length} cảnh báo chấm than vàng/đỏ đang hiển thị`
        : 'Đồng bộ lại toàn bộ dữ liệu & BXH 1–100',
    );
    actions.push(activeWarnIds.length > 0 ? 'all' : 'resync_charts_100');
    actions.push('resync_charts_100', 'spotify_missing');
  }
  if (mentionsCharts) {
    labels.push(
      mentionsMelon
        ? 'BXH 1–100 & nguồn chart Melon · Hàn Quốc / chống ưu tiên Main'
        : 'BXH 1–100 (YouTube / Billboard / Khu vực / Spotify) & chống nhét Main',
    );
    actions.push('resync_charts_100', 'spotify_missing');
  }
  if (mentionsSpotify) {
    actions.push('spotify_missing');
  }
  if (mentionsForeign) {
    labels.push('Nghệ sĩ / kênh / bài đăng ngoại lai hoặc dữ liệu rác');
    actions.push('filter_foreign_artists');
  }
  if (mentionsCurrency) {
    labels.push('Định dạng tiền tệ, số dư âm/NaN & đồng bộ tài sản cá nhân');
    actions.push('fix_skewed_data');
  }
  if (mentionsNews) {
    labels.push('Tin tức Showbiz & Trending quá xoay quanh Main');
    actions.push('reset_world_news');
  }

  const wantsRepair =
    !isStatusOnly && (explicitFixVerb || actions.length > 0);

  return {
    actions: Array.from(new Set(actions)),
    labels,
    explicitRegion,
    isStatusOnly,
    wantsRepair,
    mentionsMelon,
  };
}

export const ShowbizFixAssistantModal: React.FC<ShowbizFixAssistantModalProps> =
  React.memo(({ open, onClose, state, phone, onUpdatePhone, onShowBanner }) => {
    const [tab, setTab] = useState<'diagnostics' | 'calibrate'>('diagnostics');
    const [busyAction, setBusyAction] = useState<string | null>(null);
    const [chatInput, setChatInput] = useState('');
    const [chatBusy, setChatBusy] = useState(false);
    const chatScrollRef = useRef<HTMLDivElement | null>(null);

    const activeRegion = useMemo(
      () => resolveShowbizRegion(state, phone),
      [state, phone],
    );
    const fame = useMemo(
      () => evaluateMainShowbizFame(state, phone),
      [state, phone],
    );
    const diagnostics = useMemo(
      () => runShowbizDiagnostics(state, phone),
      [state, phone],
    );

    const [selectedRegion, setSelectedRegion] =
      useState<ShowbizRegionId>(activeRegion);
    const [instaDraft, setInstaDraft] = useState<number>(fame.instaFollowers);
    const [ytDraft, setYtDraft] = useState<number>(fame.youtubeSubscribers);
    const [spDraft, setSpDraft] = useState<number>(
      fame.spotifyMonthlyListeners,
    );

    const issueCount = useMemo(
      () => diagnostics.filter((d) => d.severity !== 'ok').length,
      [diagnostics],
    );

    const [chatMessages, setChatMessages] = useState<FixChatMessage[]>(() => {
      const regionShort = getShowbizRegionMeta(activeRegion).shortLabel;
      return [
        {
          id: 'fix_welcome',
          role: 'assistant',
          text:
            issueCount > 0
              ? `Xin chào! Trợ lý đang theo dõi bối cảnh ${regionShort} và phát hiện ${issueCount} mục cần đồng bộ. Bạn hãy mô tả lỗi đang gặp (VD: BXH Melon lệch bài, nhét Main, nghệ sĩ ngoại lai, lỗi tiền tệ, tin tức lệch...) — mình sẽ kiểm tra và vá thẳng vào save mà không làm gián đoạn truyện.`
              : `Xin chào! Bối cảnh ${regionShort} hiện đang ổn định (0 cảnh báo). Nếu bạn thấy lỗi nào (như tiền tệ dấu chấm/phẩy, nguồn chart Melon, nghệ sĩ ngoại lai, tin tức xoay quanh Main hoặc dữ liệu kẹt), cứ nhắn trực tiếp tại đây nhé.`,
          badges: [regionShort, `${issueCount} cảnh báo`],
          createdAt: Date.now(),
        },
      ];
    });

    const secondaryRuntime = useMemo(
      () => resolveFixAssistantSecondaryRuntime(state),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [
        state.config.proxyUrl,
        state.config.proxyKey,
        state.config.model,
        state.config.apiProtocol,
        state.config.useServerProxy,
        state.config.taskModels,
        state.config.showbizPhoneConfig,
      ],
    );

    useEffect(() => {
      setSelectedRegion(activeRegion);
    }, [activeRegion]);

    useEffect(() => {
      if (!open) return;
      const el = chatScrollRef.current;
      if (el) {
        el.scrollTop = el.scrollHeight;
      }
    }, [chatMessages, open, tab]);

    if (!open) return null;

    const applyFixActions = async (
      rawActionIds: FixActionId[],
      targetRegionOverride?: ShowbizRegionId,
      options?: { silentBanner?: boolean; busyKey?: string },
    ): Promise<ApplyFixResult | null> => {
      if (busyAction) return null;
      const actionIds = Array.from(
        new Set(
          rawActionIds.filter((a): a is FixActionId =>
            VALID_FIX_ACTION_SET.has(a),
          ),
        ),
      );
      if (actionIds.length === 0) return null;

      const hasAction = (...ids: FixActionId[]) =>
        ids.some((candidate) => actionIds.includes(candidate));
      const busyKey = options?.busyKey || actionIds[0];

      setBusyAction(busyKey);
      try {
        const mc = getShowbizMcProfile(state);
        const region = targetRegionOverride || activeRegion;
        const regionLabel = getShowbizRegionMeta(region).shortLabel;
        const protectedMainKeys = buildShowbizProtectedMainKeys(state);
        const extraWorkTitleKeys = buildShowbizWorkTitleKeys(phone);

        const beforeDiagnostics = runShowbizDiagnostics(state, phone);
        const beforeIssueMap = new Map(
          beforeDiagnostics
            .filter((d) => d.severity !== 'ok')
            .map((d) => [d.id, d]),
        );

        let rebuiltNews = phone.newsArticles;
        let rebuiltTrending = phone.trendingVideos;

        const needsNewsRebuild = hasAction(
          'all',
          'news_balance',
          'region_mismatch',
          'reset_world_news',
          'filter_foreign_artists',
        );

        if (needsNewsRebuild) {
          // Chạy chế độ cục bộ tức thì (không đụng state.turns, không tạo độ trễ AI)
          const offlineState: ArkState = {
            ...state,
            config: {
              ...state.config,
              proxyKey: '',
              proxyUrl: '',
              showbizPhoneConfig: undefined,
            },
          };
          const phoneForRegion: ShowbizPhoneState = {
            ...phone,
            activeRegion: region,
          };
          const [newsRes, trRes] = await Promise.all([
            refreshShowbizNewsWithAi(offlineState, phoneForRegion),
            refreshShowbizTrendingWithAi(offlineState, phoneForRegion),
          ]);
          rebuiltNews = newsRes.articles;
          rebuiltTrending = trRes.items;
        }

        const now = Date.now();

        const computePatchedPhone = (prev: ShowbizPhoneState) => {
          let next: ShowbizPhoneState = {
            ...prev,
            activeRegion: region,
          };
          let removedContacts = 0;
          let removedPosts = 0;
          let summaryLabel = `Đã áp dụng bản vá ngoài mạch truyện (${regionLabel}).`;

          // 1. Dọn rác danh bạ, bài đăng & nghệ sĩ ngoại lai
          if (
            hasAction(
              'all',
              'junk_data',
              'filter_foreign_artists',
              'fix_skewed_data',
              'region_mismatch',
            )
          ) {
            const beforeC = (next.contacts || []).length;
            const beforeP = (next.posts || []).length;
            const cleanC = cleanJunkShowbizContacts(
              next.contacts || [],
              mc.realName,
              { extraWorkTitleKeys },
            );
            const cleanP = cleanJunkShowbizPosts(next.posts || [], {
              protectedMainKeys,
              extraWorkTitleKeys,
            });
            const shouldFilterForeign = hasAction(
              'filter_foreign_artists',
              'region_mismatch',
              'all',
            );
            const filteredContacts = shouldFilterForeign
              ? cleanC.contacts.filter(
                  (c) =>
                    !isForeignCreatorForRegion(
                      `${c.name} ${c.handle || ''} ${c.role || ''}`,
                      region,
                    ),
                )
              : cleanC.contacts;
            const filteredPosts = shouldFilterForeign
              ? cleanP.posts.filter(
                  (p) =>
                    p.isMc ||
                    !isForeignCreatorForRegion(
                      `${p.authorName} ${p.authorHandle || ''} ${p.content.slice(0, 140)}`,
                      region,
                    ),
                )
              : cleanP.posts;
            removedContacts = Math.max(0, beforeC - filteredContacts.length);
            removedPosts = Math.max(0, beforeP - filteredPosts.length);
            next = {
              ...next,
              contacts: filteredContacts,
              posts: filteredPosts,
            };
          }

          // 2. Sửa dữ liệu bị lệch (tiền tệ, chỉ số âm/NaN, tài sản cá nhân, tracklist release)
          if (hasAction('all', 'currency_assets', 'fix_skewed_data')) {
            let econ = ensureShowbizEconomyState(state, next);
            econ = {
              ...econ,
              personalBalanceUsd: Number.isFinite(econ.personalBalanceUsd)
                ? Math.max(0, Math.round(econ.personalBalanceUsd))
                : 50_000,
              companyBalanceUsd: Number.isFinite(econ.companyBalanceUsd)
                ? Math.max(0, Math.round(econ.companyBalanceUsd))
                : 0,
            };
            if (state.player?.assets) {
              econ = syncCharacterAssetsIntoEconomy(econ, state.player.assets, {
                syncCash: false,
                replaceLists: false,
              });
            }
            const repairedReleases = (next.musicReleases || []).map((rel) => ({
              ...rel,
              viewsCount: Number.isFinite(rel.viewsCount)
                ? Math.max(0, Math.round(rel.viewsCount))
                : 0,
              likesCount: Number.isFinite(rel.likesCount)
                ? Math.max(0, Math.round(rel.likesCount))
                : 0,
              sharesCount: Number.isFinite(rel.sharesCount)
                ? Math.max(0, Math.round(rel.sharesCount))
                : 0,
              spotifyStreams:
                typeof rel.spotifyStreams === 'number' &&
                Number.isFinite(rel.spotifyStreams)
                  ? Math.max(0, Math.round(rel.spotifyStreams))
                  : rel.spotifyStreams,
              spotifyDailyStreams:
                typeof rel.spotifyDailyStreams === 'number' &&
                Number.isFinite(rel.spotifyDailyStreams)
                  ? Math.max(0, Math.round(rel.spotifyDailyStreams))
                  : rel.spotifyDailyStreams,
              royaltyEarnedUsd:
                typeof rel.royaltyEarnedUsd === 'number' &&
                Number.isFinite(rel.royaltyEarnedUsd)
                  ? Math.max(0, Math.round(rel.royaltyEarnedUsd))
                  : rel.royaltyEarnedUsd,
            }));
            const safeStats = next.creatorStats
              ? {
                  ...next.creatorStats,
                  instaFollowers: Number.isFinite(
                    next.creatorStats.instaFollowers,
                  )
                    ? Math.max(0, Math.round(next.creatorStats.instaFollowers))
                    : 0,
                  youtubeSubscribers: Number.isFinite(
                    next.creatorStats.youtubeSubscribers,
                  )
                    ? Math.max(
                        0,
                        Math.round(next.creatorStats.youtubeSubscribers),
                      )
                    : 0,
                  spotifyMonthlyListeners: Number.isFinite(
                    next.creatorStats.spotifyMonthlyListeners ?? 0,
                  )
                    ? Math.max(
                        0,
                        Math.round(
                          next.creatorStats.spotifyMonthlyListeners ?? 0,
                        ),
                      )
                    : 0,
                  activeRegion: region,
                  lastSyncedAt: now,
                }
              : next.creatorStats;
            next = {
              ...next,
              economy: econ,
              musicReleases: repairedReleases,
              creatorStats: safeStats,
            };
          }

          // 3. Đồng bộ hóa lại BXH 1–100 (YouTube + Billboard/Regional 1–100, chống ưu tiên Main, đúng khu vực)
          if (
            hasAction(
              'all',
              'region_mismatch',
              'chart_privilege_or_size',
              'resync_charts_100',
              'filter_foreign_artists',
              'fix_skewed_data',
            )
          ) {
            const ytSynced = syncYoutubeSubLeaderboard(state, next, {
              forceRebuildRegion: true,
            });
            const chartsRebuilt = refreshShowbizChartsAndMarket(
              state,
              {
                ...next,
                creatorStats: ytSynced.creatorStats,
                youtubeSubLeaderboard: ytSynced.leaderboard,
              },
              'charts',
            );
            next = {
              ...next,
              creatorStats: ytSynced.creatorStats,
              youtubeSubLeaderboard: ytSynced.leaderboard,
              lastYoutubeBoardUpdatedAt: ytSynced.updatedAt,
              economy: chartsRebuilt,
            };
          }

          // 4. Khởi tạo & bù đủ Spotify Global 100 + Regional 100 + Viral 50 + Genre 100
          if (
            hasAction(
              'all',
              'spotify_missing',
              'region_mismatch',
              'chart_privilege_or_size',
              'resync_charts_100',
              'filter_foreign_artists',
              'fix_skewed_data',
            )
          ) {
            next = {
              ...next,
              spotifyCharts: buildRegionSpotifyCharts(state, next),
              lastSpotifyUpdatedAt: now,
            };
          }

          // 5. Tái thiết lập tin tức thế giới & Trending theo đúng khu vực
          if (needsNewsRebuild) {
            next = {
              ...next,
              newsArticles: rebuiltNews,
              lastNewsUpdatedAt: now,
              trendingVideos: rebuiltTrending,
              lastTrendingUpdatedAt: now,
            };
          }

          if (actionIds.length === 1) {
            const only = actionIds[0];
            if (only === 'resync_charts_100' || only === 'chart_privilege_or_size') {
              summaryLabel = `Đã đồng bộ hóa & bù đủ BXH 1–100 (${regionLabel}) không ưu tiên slot ảo.`;
            } else if (only === 'spotify_missing') {
              summaryLabel = `Đã khởi tạo đủ Spotify Global 100, Khu vực 100 & Viral 50 (${regionLabel}).`;
            } else if (only === 'filter_foreign_artists' || only === 'region_mismatch') {
              summaryLabel = `Đã lọc bỏ nghệ sĩ/kênh/tin ngoại lai khỏi khu vực ${regionLabel}.`;
            } else if (only === 'reset_world_news' || only === 'news_balance') {
              summaryLabel = `Đã tái thiết lập tin tức thế giới & Trending theo bối cảnh ${regionLabel}.`;
            } else if (only === 'fix_skewed_data' || only === 'currency_assets') {
              summaryLabel = `Đã sửa dữ liệu bị lệch (số dư, tài sản, chỉ số & danh bạ) trong save.`;
            } else if (only === 'all') {
              summaryLabel = `Đã tự động sửa & đồng bộ toàn bộ Showbiz Phone (${regionLabel}).`;
            }
          } else {
            summaryLabel = `Đã thực thi ${actionIds.length} bản vá đồng bộ Showbiz Phone (${regionLabel}).`;
          }

          const finalPhone: ShowbizPhoneState = {
            ...next,
            lastMaintenanceRepairAt: now,
            lastMaintenanceSummary: summaryLabel,
          };

          return {
            finalPhone,
            removedContacts,
            removedPosts,
            summaryLabel,
          };
        };

        // Gọi trực tiếp onUpdatePhone và đọc lại chính object đã chuẩn hóa & lưu vào state gốc
        let committedMeta: ReturnType<typeof computePatchedPhone> | null = null;
        let committedPhone: ShowbizPhoneState | null = null;

        onUpdatePhone((prev) => {
          const computed = computePatchedPhone(prev);
          const normalized = normalizeShowbizPhoneState(computed.finalPhone);
          committedMeta = computed;
          committedPhone = normalized;
          return normalized;
        });

        // Dự phòng nếu môi trường gọi updater bất đồng bộ: chạy qua đúng normalizeShowbizPhoneState
        if (!committedMeta || !committedPhone) {
          const computed = computePatchedPhone(phone);
          committedMeta = computed;
          committedPhone = normalizeShowbizPhoneState(computed.finalPhone);
        }

        const verifiedPhone: ShowbizPhoneState = committedPhone;
        const verifiedMeta: ReturnType<typeof computePatchedPhone> = committedMeta;

        const postDiags = runShowbizDiagnostics(
          { ...state, showbizPhone: verifiedPhone },
          verifiedPhone,
        );
        const remainingIssues = postDiags.filter((d) => d.severity !== 'ok');
        const remainingIdSet = new Set(remainingIssues.map((d) => d.id));
        const resolvedWarnings = Array.from(beforeIssueMap.values()).filter(
          (item) => !remainingIdSet.has(item.id),
        );

        const youtubeCount = verifiedPhone.youtubeSubLeaderboard?.length || 0;
        const billboardCount = verifiedPhone.economy?.billboard?.length || 0;
        const regionalCount = verifiedPhone.economy?.melon?.length || 0;
        const spotifyGlobalCount =
          verifiedPhone.spotifyCharts?.global_100?.length || 0;
        const spotifyRegionalCount =
          verifiedPhone.spotifyCharts?.regional_100?.length || 0;
        const spotifyViralCount =
          verifiedPhone.spotifyCharts?.viral_50?.length || 0;

        if (!options?.silentBanner) {
          onShowBanner?.(
            `${verifiedMeta.summaryLabel} (YT ${youtubeCount}/100 · BB ${billboardCount}/100 · Spotify ${spotifyGlobalCount}/100 Global · ${spotifyRegionalCount}/100 KV · Còn ${remainingIssues.length} cảnh báo.)`,
            remainingIssues.length === 0 ? 'info' : 'err',
          );
        }

        return {
          region,
          regionLabel,
          summaryLabel: verifiedMeta.summaryLabel,
          executedActions: actionIds,
          removedContacts: verifiedMeta.removedContacts,
          removedPosts: verifiedMeta.removedPosts,
          youtubeCount,
          billboardCount,
          regionalCount,
          spotifyGlobalCount,
          spotifyRegionalCount,
          spotifyViralCount,
          newsCount: verifiedPhone.newsArticles?.length || 0,
          personalBalanceUsd: verifiedPhone.economy?.personalBalanceUsd ?? 0,
          resolvedWarnings,
          remainingIssues,
        };
      } finally {
        setBusyAction(null);
      }
    };

    const applyFixById = (
      id: FixActionId,
      targetRegionOverride?: ShowbizRegionId,
      options?: { silentBanner?: boolean },
    ) => applyFixActions([id], targetRegionOverride, options);

    const runLocalRuleFallback = async (
      text: string,
      fallbackReasonBadge?: string,
    ) => {
      const liveDiags = runShowbizDiagnostics(state, phone);
      const inferred = inferFixActionsFromUserText(text, liveDiags);

      if (inferred.isStatusOnly) {
        const liveIssues = liveDiags.filter((d) => d.severity !== 'ok');
        const regionMeta = getShowbizRegionMeta(activeRegion);
        const bal = phone.economy?.personalBalanceUsd ?? 0;
        const replyLines = [
          `• Đã nhận diện: Yêu cầu rà soát tình trạng Showbiz Phone hiện tại (${regionMeta.shortLabel}).`,
          liveIssues.length > 0
            ? `• Cảnh báo hiện có (${liveIssues.length}):\n${liveIssues.map((i) => `  - ${i.title}: ${i.detail}`).join('\n')}\n  Gợi ý: Nhắn "sửa hết các cảnh báo giúp mình" hoặc bấm "Sửa tất cả".`
            : '• Đã xử lý: Chưa cần can thiệp vì mọi bảng và chỉ số đều đang khớp chuẩn.',
          `• Trạng thái hiện tại: Khu vực ${regionMeta.shortLabel} · YouTube ${phone.youtubeSubLeaderboard?.length || 0}/100 · Billboard ${phone.economy?.billboard?.length || 0}/100 · KV ${phone.economy?.melon?.length || 0}/100 · Spotify ${phone.spotifyCharts?.global_100?.length || 0}/100 Global · ${phone.spotifyCharts?.regional_100?.length || 0}/100 KV · Số dư ${formatUsdStandard(bal)}.`,
        ];
        setChatMessages((prev) => [
          ...prev.slice(-18),
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            text: replyLines.join('\n'),
            badges: [
              ...(fallbackReasonBadge ? [fallbackReasonBadge] : []),
              regionMeta.shortLabel,
              liveIssues.length === 0
                ? 'Ổn định (0 cảnh báo)'
                : `${liveIssues.length} cảnh báo`,
            ],
            createdAt: Date.now(),
          },
        ]);
        return;
      }

      const actionsToRun: FixActionId[] =
        inferred.actions.length > 0 ? inferred.actions : ['all'];
      const detectedLabels =
        inferred.labels.length > 0
          ? inferred.labels
          : ['Đồng bộ toàn diện dữ liệu Showbiz Phone đang bị lệch/thiếu'];

      const result = await applyFixActions(
        actionsToRun,
        inferred.explicitRegion || undefined,
        { silentBanner: true, busyKey: 'chat_rule' },
      );
      if (!result) return;

      const fixedDetails: string[] = [result.summaryLabel];
      if (result.resolvedWarnings.length > 0) {
        fixedDetails.push(
          `Đã gỡ ${result.resolvedWarnings.length} cảnh báo: ${result.resolvedWarnings.map((w) => w.title).join(', ')}.`,
        );
      }
      if (result.removedContacts > 0 || result.removedPosts > 0) {
        fixedDetails.push(
          `Đã dọn ${result.removedContacts} liên hệ & ${result.removedPosts} bài đăng nhiễu/ngoại lai.`,
        );
      }
      if (inferred.mentionsMelon && result.region !== 'kpop_korea') {
        fixedDetails.push(
          `Nguồn "Melon · Hàn Quốc" đã sẵn sàng đầy đủ Top 100 ca khúc Hàn Quốc/K-Pop (chọn trực tiếp trong mục BXH · Khu vực mà không đổi bối cảnh gốc ${result.regionLabel}).`,
        );
      }
      fixedDetails.push(
        'Đã lưu bền vững vào save và không ảnh hưởng mạch truyện.',
      );

      const statusLine = `Khu vực ${result.regionLabel} · YouTube ${result.youtubeCount}/100 · Billboard ${result.billboardCount}/100 · KV ${result.regionalCount}/100 · Spotify ${result.spotifyGlobalCount}/100 Global · ${result.spotifyRegionalCount}/100 KV · Viral ${result.spotifyViralCount}/50 · Còn ${result.remainingIssues.length} cảnh báo.`;
      const remainingLine =
        result.remainingIssues.length > 0
          ? `• Cảnh báo vẫn còn (${result.remainingIssues.length}): ${result.remainingIssues.map((w) => `${w.title} — ${w.detail}`).join(' | ')}`
          : '';

      setChatMessages((prev) => [
        ...prev.slice(-18),
        {
          id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          role: 'assistant',
          text: [
            `• Đã nhận diện: ${detectedLabels.join(' + ')}.`,
            `• Đã xử lý: ${fixedDetails.join(' ')}`,
            `• Trạng thái thực tế sau lưu: ${statusLine}`,
            remainingLine,
          ]
            .filter(Boolean)
            .join('\n'),
          badges: [
            ...(fallbackReasonBadge ? [fallbackReasonBadge] : []),
            result.regionLabel,
            result.remainingIssues.length === 0
              ? 'Đã sạch cảnh báo (0)'
              : `Còn ${result.remainingIssues.length} cảnh báo`,
          ],
          createdAt: Date.now(),
        },
      ]);
      onShowBanner?.(
        result.summaryLabel,
        result.remainingIssues.length === 0 ? 'info' : 'err',
      );
    };

    const handleSendFixChat = async (overrideText?: string) => {
      const text = (overrideText ?? chatInput).trim();
      if (!text || chatBusy || Boolean(busyAction)) return;

      const userMsg: FixChatMessage = {
        id: `u_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user',
        text,
        createdAt: Date.now(),
      };
      const recentHistoryForAi = [...chatMessages.slice(-6), userMsg];
      setChatMessages((prev) => [...prev.slice(-18), userMsg]);
      if (!overrideText) setChatInput('');
      setChatBusy(true);

      try {
        // Nếu chưa cấu hình proxy/endpoint AI thì chạy thẳng bộ rule cục bộ mượt mà
        if (!secondaryRuntime.isReady) {
          await runLocalRuleFallback(text, 'Cục bộ');
          return;
        }

        const liveDiags = runShowbizDiagnostics(state, phone);
        const regionMeta = getShowbizRegionMeta(activeRegion);
        const snapshotLines = [
          `Khu vực hiện tại: ${activeRegion} (${regionMeta.label})`,
          `Số lượng bảng thực tế:`,
          `- YouTube Sub Top 100: ${phone.youtubeSubLeaderboard?.length || 0}/100`,
          `- Billboard Hot 100: ${phone.economy?.billboard?.length || 0}/100`,
          `- BXH Khu vực (${regionMeta.regionalChartTitle}): ${phone.economy?.melon?.length || 0}/100`,
          `- Spotify Global 100: ${phone.spotifyCharts?.global_100?.length || 0}/100`,
          `- Spotify Khu vực (${regionMeta.spotifyRegionalLabel}): ${phone.spotifyCharts?.regional_100?.length || 0}/100`,
          `- Spotify Viral 50: ${phone.spotifyCharts?.viral_50?.length || 0}/50`,
          `- Tin tức Showbiz: ${phone.newsArticles?.length || 0} bài · Trending: ${phone.trendingVideos?.length || 0} video`,
          `- Danh bạ: ${phone.contacts?.length || 0} · Bài đăng MXH: ${phone.posts?.length || 0}`,
          `- Ngân hàng: Cá nhân ${formatUsdStandard(phone.economy?.personalBalanceUsd ?? 0)} · BĐS ${phone.economy?.realEstate?.length || 0} · Garage ${phone.economy?.garage?.length || 0} xe`,
          `- Chỉ số Main: IG ${formatCompactCountDot(fame.instaFollowers)} · YT ${formatCompactCountDot(fame.youtubeSubscribers)} · Spotify ${formatCompactCountDot(fame.spotifyMonthlyListeners)}/tháng`,
          `Danh sách kiểm tra & cảnh báo hiện tại (chấm than vàng = warn, đỏ = error, xanh = ok):`,
          ...liveDiags.map(
            (d) => `- [${d.id}] (${d.severity.toUpperCase()}) ${d.title}: ${d.detail}`,
          ),
        ].join('\n');

        const historyStr = recentHistoryForAi
          .map((m) => `${m.role === 'user' ? 'Người chơi' : 'Trợ lý'}: ${m.text}`)
          .join('\n');

        const systemPrompt = [
          'Bạn là Trợ lý sửa lỗi kỹ thuật (out-of-band) của Showbiz Phone trong Ark Lite.',
          'Nhiệm vụ: đọc mô tả tự do của người chơi + snapshot trạng thái hiện tại, quyết định nên gọi hàm sửa trạng thái nào (hoặc chỉ giải thích/chẩn đoán nếu người chơi không yêu cầu sửa hoặc yêu cầu nằm ngoài phạm vi an toàn).',
          'TUYỆT ĐỐI KHÔNG hứa sửa hay viết lại nội dung mạch truyện chính (turns/story). Mọi thao tác sửa đều chỉ cập nhật state của Showbiz Phone và lưu bền vững ngoài truyện.',
          'TUYỆT ĐỐI KHÔNG tự khẳng định "đã sửa xong / còn 0 cảnh báo / đã đủ 100/100" nếu mode là "diagnose_only" hoặc "out_of_scope". Hệ thống sẽ tự đếm lại state thật sau khi chạy action.',
          'Nếu người chơi nhắc đến BXH thiếu vị trí (VD: YouTube 20/100, Billboard 30/100), Spotify 0/100, chấm than vàng, hoặc nhờ sửa lỗi -> BẮT BUỘC chọn "mode": "repair" kèm action phù hợp (["resync_charts_100", "spotify_missing"] hoặc ["all"]).',
          '',
          'Danh sách action hợp lệ trong mảng "actions":',
          '- "resync_charts_100": Khởi tạo/bù đủ 100/100 vị trí cho YouTube, Billboard, BXH Khu vực (gồm Melon Hàn Quốc), Spotify 100/100 và gỡ slot hạng ảo của Main.',
          '- "spotify_missing": Khởi tạo & bù đủ Spotify Global 100, Regional 100, Viral 50, Genre 100.',
          '- "filter_foreign_artists": Lọc bỏ nghệ sĩ/kênh/danh bạ/bài đăng/tin tức ngoại lai lệch khu vực.',
          '- "reset_world_news": Tái thiết lập tin tức thế giới & Trending cân bằng theo khu vực (hết cảnh báo tin toàn xoay quanh Main).',
          '- "fix_skewed_data": Sửa số dư âm/NaN, chuẩn hóa tiền tệ/chỉ số, đồng bộ BĐS & Garage từ hồ sơ nhân vật và dọn rác.',
          '- "all": Sửa toàn diện tất cả cảnh báo đang tồn tại cùng lúc.',
          '',
          'Giá trị targetRegion hợp lệ (CHỈ điền khi người chơi thực sự muốn ĐỔI khu vực mặc định; nếu không hãy để null):',
          SHOWBIZ_REGION_OPTIONS.map((o) => `${o.id} (${o.shortLabel})`).join(', '),
          '',
          'Trả về DUY NHẤT 1 JSON object hợp lệ (không markdown, không giải thích thừa):',
          '{',
          '  "mode": "repair" | "diagnose_only" | "out_of_scope",',
          '  "actions": ["..."],',
          '  "targetRegion": null,',
          '  "identified": "Tóm tắt ngắn lỗi/yêu cầu đã nhận diện",',
          '  "reply": "Câu trả lời ngắn gọn bằng tiếng Việt (tối đa 2 câu, KHÔNG bịa số lượng sau sửa)",',
          '  "nextStep": "Gợi ý bước tiếp theo ngắn gọn nếu cần (hoặc chuỗi rỗng)"',
          '}',
        ].join('\n');

        const userPrompt = [
          '=== SNAPSHOT TRẠNG THÁI SHOWBIZ PHONE HIỆN TẠI ===',
          snapshotLines,
          '',
          '=== HỘI THOẠI GẦN ĐÂY ===',
          historyStr,
          '',
          'Hãy phân tích tin nhắn mới nhất của Người chơi và trả về JSON điều phối sửa lỗi:',
        ].join('\n');

        const aiRes = await callAiJsonOrTextDetailed(
          secondaryRuntime.effectiveState,
          userPrompt,
          {
            systemPrompt,
            taskSlot: 'showbizPhone',
            modelOverride: secondaryRuntime.model,
            timeoutMs: 22000,
            maxTokens: 650,
            logPrefix: '[ShowbizFixChat]',
          },
        );

        if (!aiRes.ok || !aiRes.text) {
          await runLocalRuleFallback(text, 'Dự phòng cục bộ');
          return;
        }

        const cleanedText = stripModelThinking(aiRes.text);
        const parsed = parseShowbizJsonSafe<AiFixPlanPayload>(
          cleanedText,
          'ShowbizFixChat',
        );
        if (!parsed || typeof parsed !== 'object') {
          await runLocalRuleFallback(text, 'Dự phòng cục bộ');
          return;
        }

        const inferred = inferFixActionsFromUserText(text, liveDiags);
        let mode = String(parsed.mode || 'repair').toLowerCase();
        const safeActions = Array.isArray(parsed.actions)
          ? parsed.actions
              .map((a) => String(a || '').trim() as FixActionId)
              .filter((a): a is FixActionId => VALID_FIX_ACTION_SET.has(a))
          : [];
        const rawTargetRegion =
          typeof parsed.targetRegion === 'string'
            ? (parsed.targetRegion.trim() as ShowbizRegionId)
            : null;
        const safeTargetRegion =
          rawTargetRegion && VALID_REGION_SET.has(rawTargetRegion)
            ? rawTargetRegion
            : inferred.explicitRegion || undefined;
        const modelShortTag = `AI · ${(aiRes.modelUsed || secondaryRuntime.model).split('/').pop() || 'Flash'}`;

        // Chống model chỉ trả text "đã sửa" mà không gọi hàm sửa state thật
        const replyClaimsMutated =
          typeof parsed.reply === 'string' &&
          /(đã sửa|đã đồng bộ|đã bù đủ|đã khởi tạo|đã vá|đã xử lý|đã cập nhật|đã lọc|đã dọn|hoàn tất)/i.test(
            parsed.reply,
          );
        if (
          mode !== 'out_of_scope' &&
          (inferred.wantsRepair || replyClaimsMutated || safeActions.length > 0)
        ) {
          mode = 'repair';
        }

        // Trường hợp chỉ chẩn đoán hoặc vượt phạm vi sửa state an toàn
        if (mode === 'diagnose_only' || mode === 'out_of_scope') {
          const liveIssues = liveDiags.filter((d) => d.severity !== 'ok');
          const liveCountsLine = `YouTube ${phone.youtubeSubLeaderboard?.length || 0}/100 · Billboard ${phone.economy?.billboard?.length || 0}/100 · KV ${phone.economy?.melon?.length || 0}/100 · Spotify ${phone.spotifyCharts?.global_100?.length || 0}/100 Global · ${phone.spotifyCharts?.regional_100?.length || 0}/100 KV · ${liveIssues.length} cảnh báo.`;
          const parts = [
            parsed.identified ? `• Đã nhận diện: ${parsed.identified}` : '',
            parsed.reply ? `• Phản hồi: ${parsed.reply}` : '',
            `• Số liệu thực tế hiện tại: ${liveCountsLine}`,
            parsed.nextStep ? `• Gợi ý tiếp theo: ${parsed.nextStep}` : '',
          ].filter(Boolean);
          setChatMessages((prev) => [
            ...prev.slice(-18),
            {
              id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
              role: 'assistant',
              text:
                parts.join('\n') ||
                'Mình đã rà soát trạng thái hiện tại. Bạn có thể bấm "Sửa tất cả" hoặc mô tả lỗi cụ thể để mình xử lý ngay.',
              badges: [
                modelShortTag,
                mode === 'out_of_scope' ? 'Ngoài phạm vi state' : 'Chẩn đoán',
                `${liveIssues.length} cảnh báo`,
              ],
              createdAt: Date.now(),
            },
          ]);
          return;
        }

        // Chế độ thực thi sửa trạng thái thực sự (gọi chung đúng handler applyFixActions với các nút Sửa)
        const mergedActions = Array.from(
          new Set<FixActionId>([...safeActions, ...inferred.actions]),
        );
        const actionsToExecute: FixActionId[] =
          mergedActions.length > 0 ? mergedActions : ['all'];

        const result = await applyFixActions(
          actionsToExecute,
          safeTargetRegion,
          { silentBanner: true, busyKey: 'chat_ai' },
        );
        if (!result) {
          await runLocalRuleFallback(text, 'Dự phòng cục bộ');
          return;
        }

        const resolvedLine =
          result.resolvedWarnings.length > 0
            ? `Đã gỡ ${result.resolvedWarnings.length} cảnh báo: ${result.resolvedWarnings.map((w) => w.title).join(', ')}.`
            : result.summaryLabel;
        const statusLine = `Khu vực ${result.regionLabel} · YouTube ${result.youtubeCount}/100 · Billboard ${result.billboardCount}/100 · KV ${result.regionalCount}/100 · Spotify ${result.spotifyGlobalCount}/100 Global · ${result.spotifyRegionalCount}/100 KV · Viral ${result.spotifyViralCount}/50 · Còn ${result.remainingIssues.length} cảnh báo.`;
        const remainingLine =
          result.remainingIssues.length > 0
            ? `• Cảnh báo vẫn còn (${result.remainingIssues.length}): ${result.remainingIssues.map((w) => `${w.title} — ${w.detail}`).join(' | ')}`
            : '';

        const finalLines = [
          parsed.identified ? `• Đã nhận diện: ${parsed.identified}` : '',
          `• Đã thực thi sửa state: ${resolvedLine}`,
          `• Trạng thái thực tế sau lưu: ${statusLine}`,
          remainingLine,
          parsed.nextStep ? `• Gợi ý: ${parsed.nextStep}` : '',
        ].filter(Boolean);

        setChatMessages((prev) => [
          ...prev.slice(-18),
          {
            id: `a_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            role: 'assistant',
            text: finalLines.join('\n'),
            badges: [
              modelShortTag,
              result.regionLabel,
              result.remainingIssues.length === 0
                ? 'Đã sạch cảnh báo (0)'
                : `Còn ${result.remainingIssues.length} cảnh báo`,
            ],
            createdAt: Date.now(),
          },
        ]);
        onShowBanner?.(
          result.summaryLabel,
          result.remainingIssues.length === 0 ? 'info' : 'err',
        );
      } catch {
        // Fallback an toàn nếu model phụ lỗi mạng/quota/JSON để tuyệt đối không văng modal
        await runLocalRuleFallback(text, 'Dự phòng cục bộ');
      } finally {
        setChatBusy(false);
      }
    };

    const handleApplyCalibration = () => {
      const nextRegion = selectedRegion;
      const safeInsta = Math.max(0, Math.round(instaDraft || 0));
      const safeYt = Math.max(0, Math.round(ytDraft || 0));
      const safeSp = Math.max(0, Math.round(spDraft || 0));

      onUpdatePhone((prev) => {
        const patched: ShowbizPhoneState = {
          ...prev,
          activeRegion: nextRegion,
          manualStatsOverride: {
            instaFollowers: safeInsta,
            youtubeSubscribers: safeYt,
            spotifyMonthlyListeners: safeSp,
          },
          creatorStats: {
            ...(prev.creatorStats || {
              instaFollowers: safeInsta,
              youtubeSubscribers: safeYt,
              lastSyncedAt: Date.now(),
            }),
            instaFollowers: safeInsta,
            youtubeSubscribers: safeYt,
            spotifyMonthlyListeners: safeSp,
            activeRegion: nextRegion,
            lastSyncedAt: Date.now(),
          },
        };
        const ytSynced = syncYoutubeSubLeaderboard(state, patched, {
          forceRebuildRegion: true,
        });
        const withYt: ShowbizPhoneState = {
          ...patched,
          creatorStats: ytSynced.creatorStats,
          youtubeSubLeaderboard: ytSynced.leaderboard,
          lastYoutubeBoardUpdatedAt: ytSynced.updatedAt,
        };
        return {
          ...withYt,
          spotifyCharts: buildRegionSpotifyCharts(state, withYt),
          lastSpotifyUpdatedAt: Date.now(),
          economy: refreshShowbizChartsAndMarket(state, withYt, 'charts'),
        };
      });

      onShowBanner?.(
        `Đã hiệu chỉnh khu vực ${getShowbizRegionMeta(nextRegion).shortLabel} · IG ${formatCompactCountDot(safeInsta)} · YT ${formatCompactCountDot(safeYt)} · Spotify ${formatCompactCountDot(safeSp)} (ngoài mạch truyện).`,
        'info',
      );
    };

    return (
      <div
        className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-2 backdrop-blur-sm sm:items-center sm:p-4"
        role="dialog"
        aria-modal="true"
        aria-label="Trợ lý sửa lỗi trong game"
      >
        <div className="flex max-h-[88vh] w-full max-w-md flex-col overflow-hidden rounded-3xl border border-white/[0.12] bg-[#0c1324] text-slate-100 shadow-2xl">
          {/* Modal Header */}
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#101829] px-4 py-3">
            <div className="flex min-w-0 items-center gap-2">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/35">
                <Wrench className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <h3 className="truncate text-sm font-bold text-white">
                  Trợ lý sửa lỗi · Showbiz Phone
                </h3>
                <p className="truncate text-[10.5px] text-slate-400">
                  Chat mô tả lỗi &amp; vá trạng thái ngoài mạch truyện
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.06] text-slate-300 hover:bg-white/[0.12] hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* Sub-Tabs */}
          <div className="grid grid-cols-2 gap-1 border-b border-white/[0.06] bg-[#090f1d] p-2">
            <button
              type="button"
              onClick={() => setTab('diagnostics')}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors ${
                tab === 'diagnostics'
                  ? 'bg-amber-500/22 text-amber-100 ring-1 ring-amber-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              <span>Quét &amp; Sửa lỗi ({issueCount})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('calibrate')}
              className={`inline-flex min-h-[36px] items-center justify-center gap-1.5 rounded-xl text-xs font-semibold transition-colors ${
                tab === 'calibrate'
                  ? 'bg-sky-500/22 text-sky-100 ring-1 ring-sky-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Sliders className="h-3.5 w-3.5" />
              <span>Hiệu chỉnh nhanh</span>
            </button>
          </div>

          {/* Body */}
          <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
            {tab === 'diagnostics' ? (
              <>
                {/* 4 Tùy chọn Làm sạch dữ liệu nhanh — lưu bền vững, không gián đoạn mạch truyện */}
                <div className="space-y-2 rounded-2xl border border-amber-400/20 bg-[#101829] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-white">
                        Làm sạch &amp; Sửa lỗi Showbiz nhanh
                      </div>
                      <div className="mt-0.5 text-[10.5px] text-slate-400">
                        Khu vực:{' '}
                        <strong className="text-sky-200">
                          {getShowbizRegionMeta(activeRegion).shortLabel}
                        </strong>{' '}
                        · Lưu vào save, không đụng mạch truyện
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(busyAction) || chatBusy}
                      onClick={() => void applyFixById('all')}
                      className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-xl bg-amber-500/25 px-2.5 text-[11px] font-bold text-amber-100 ring-1 ring-inset ring-amber-400/45 hover:bg-amber-500/35 disabled:opacity-50 whitespace-nowrap"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      <span>
                        {busyAction === 'all' ? 'Đang sửa...' : 'Sửa tất cả'}
                      </span>
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        {
                          id: 'resync_charts_100' as const,
                          label: 'Đồng bộ hóa lại BXH 1-100',
                          desc: 'YouTube · Spotify · Billboard · Melon',
                          icon: BarChart3,
                          accent:
                            'bg-sky-500/14 text-sky-100 ring-sky-400/30 hover:bg-sky-500/24',
                        },
                        {
                          id: 'filter_foreign_artists' as const,
                          label: 'Lọc bỏ nghệ sĩ ngoại lai',
                          desc: 'Xóa kênh/tin lệch khu vực',
                          icon: FilterX,
                          accent:
                            'bg-rose-500/14 text-rose-100 ring-rose-400/30 hover:bg-rose-500/24',
                        },
                        {
                          id: 'reset_world_news' as const,
                          label: 'Tái thiết lập tin tức thế giới',
                          desc: 'Báo chí & Trending cân bằng',
                          icon: Newspaper,
                          accent:
                            'bg-emerald-500/14 text-emerald-100 ring-emerald-400/30 hover:bg-emerald-500/24',
                        },
                        {
                          id: 'fix_skewed_data' as const,
                          label: 'Sửa dữ liệu bị lệch',
                          desc: 'Tiền tệ · Tài sản · Chỉ số · Rác',
                          icon: DatabaseZap,
                          accent:
                            'bg-amber-500/14 text-amber-100 ring-amber-400/30 hover:bg-amber-500/24',
                        },
                      ] as const
                    ).map((act) => {
                      const Icon = act.icon;
                      const isRunning = busyAction === act.id;
                      return (
                        <button
                          key={act.id}
                          type="button"
                          disabled={Boolean(busyAction) || chatBusy}
                          onClick={() => void applyFixById(act.id)}
                          className={`flex min-h-[54px] flex-col items-start justify-center rounded-xl px-2.5 py-2 text-left ring-1 ring-inset transition-colors disabled:opacity-50 ${act.accent}`}
                        >
                          <div className="flex w-full items-center gap-1.5">
                            {isRunning ? (
                              <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin" />
                            ) : (
                              <Icon className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span className="text-[11px] font-bold leading-tight">
                              {act.label}
                            </span>
                          </div>
                          <span className="mt-0.5 line-clamp-1 text-[9.5px] text-slate-300/85">
                            {act.desc}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {phone.lastMaintenanceSummary && (
                    <div className="flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-[10.5px] text-emerald-200 ring-1 ring-emerald-400/20">
                      <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                      <span className="truncate">
                        {phone.lastMaintenanceSummary}
                      </span>
                    </div>
                  )}
                </div>

                {/* Khung chat tương tác trực tiếp mô tả lỗi (dùng model phụ Flash + fallback cục bộ) */}
                <div className="space-y-2 rounded-2xl border border-sky-400/25 bg-[#101829] p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5 text-xs font-bold text-sky-100">
                      <MessageSquareText className="h-3.5 w-3.5 shrink-0 text-sky-300" />
                      <span className="truncate">Chat mô tả lỗi trực tiếp</span>
                    </div>
                    <span
                      title={
                        secondaryRuntime.isReady
                          ? `Dùng model phụ: ${secondaryRuntime.model}`
                          : 'Chưa cấu hình Proxy URL — dùng bộ tự sửa cục bộ'
                      }
                      className="max-w-[165px] shrink-0 truncate rounded-md bg-sky-500/15 px-1.5 py-0.5 text-[9.5px] font-semibold text-sky-200 ring-1 ring-sky-400/25"
                    >
                      {secondaryRuntime.isReady
                        ? `Model phụ · ${secondaryRuntime.model.split('/').pop()}`
                        : 'Tự sửa cục bộ'}
                    </span>
                  </div>

                  {/* Lịch sử chat ngắn gọn */}
                  <div
                    ref={chatScrollRef}
                    className="max-h-[195px] space-y-2 overflow-y-auto rounded-xl border border-white/[0.06] bg-[#080d1a] p-2.5"
                  >
                    {chatMessages.map((msg) => {
                      const isUser = msg.role === 'user';
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${
                            isUser ? 'items-end' : 'items-start'
                          }`}
                        >
                          <div
                            className={`max-w-[92%] rounded-2xl px-2.5 py-2 text-[11px] leading-relaxed whitespace-pre-line ${
                              isUser
                                ? 'rounded-br-md bg-sky-500/25 text-sky-50 ring-1 ring-sky-400/35'
                                : 'rounded-bl-md bg-white/[0.06] text-slate-200 ring-1 ring-white/[0.08]'
                            }`}
                          >
                            {!isUser && (
                              <div className="mb-1 flex items-center gap-1 text-[10px] font-bold text-amber-300">
                                <Bot className="h-3 w-3 shrink-0" />
                                <span>Trợ lý sửa lỗi</span>
                              </div>
                            )}
                            <div>{msg.text}</div>
                            {msg.badges && msg.badges.length > 0 && (
                              <div className="mt-1.5 flex flex-wrap gap-1">
                                {msg.badges.map((b, idx) => (
                                  <span
                                    key={`${msg.id}_b_${idx}`}
                                    className="rounded-md bg-white/[0.07] px-1.5 py-0.5 text-[9.5px] font-semibold text-slate-200"
                                  >
                                    {b}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })}
                    {chatBusy && (
                      <div className="inline-flex items-center gap-1.5 rounded-xl bg-white/[0.06] px-2.5 py-1.5 text-[10.5px] text-amber-200">
                        <RefreshCw className="h-3 w-3 animate-spin" />
                        <span>Đang chẩn đoán &amp; áp dụng bản sửa...</span>
                      </div>
                    )}
                  </div>

                  {/* Gợi ý mô tả lỗi nhanh 1 chạm */}
                  <div className="no-scrollbar flex items-center gap-1 overflow-x-auto pb-0.5">
                    {FIX_CHAT_QUICK_PROMPTS.map((chip) => (
                      <button
                        key={chip}
                        type="button"
                        disabled={chatBusy || Boolean(busyAction)}
                        onClick={() => void handleSendFixChat(chip)}
                        className="shrink-0 rounded-lg bg-white/[0.06] px-2 py-1 text-[10px] font-medium text-slate-300 ring-1 ring-inset ring-white/[0.09] transition-colors hover:bg-sky-500/20 hover:text-sky-100 disabled:opacity-50"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>

                  {/* Ô nhập & nút Gửi */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void handleSendFixChat();
                    }}
                    className="flex items-center gap-1.5"
                  >
                    <input
                      type="text"
                      value={chatInput}
                      onChange={(e) => setChatInput(e.target.value)}
                      disabled={chatBusy || Boolean(busyAction)}
                      placeholder="Nhập lỗi bạn gặp (VD: Melon lệch bài, tiền sai dấu...)"
                      className="min-h-[38px] min-w-0 flex-1 rounded-xl bg-[#090f1d] px-3 text-[11.5px] text-slate-100 placeholder:text-slate-500 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-sky-400/50 disabled:opacity-60"
                    />
                    <button
                      type="submit"
                      disabled={
                        !chatInput.trim() || chatBusy || Boolean(busyAction)
                      }
                      className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1 rounded-xl bg-sky-500 px-3 text-[11.5px] font-bold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-45"
                    >
                      <Send className="h-3.5 w-3.5" />
                      <span>Gửi</span>
                    </button>
                  </form>
                </div>

                {/* Danh sách thẻ chẩn đoán hiện có */}
                <div className="space-y-2">
                  {diagnostics.map((item) => {
                    const isOk = item.severity === 'ok';
                    const isErr = item.severity === 'error';
                    return (
                      <div
                        key={item.id}
                        className={`rounded-2xl border p-3 ${
                          isOk
                            ? 'border-emerald-400/20 bg-emerald-500/[0.06]'
                            : isErr
                              ? 'border-rose-400/30 bg-rose-500/[0.08]'
                              : 'border-amber-400/25 bg-amber-500/[0.07]'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex min-w-0 items-start gap-2">
                            {isOk ? (
                              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                            ) : (
                              <AlertTriangle
                                className={`mt-0.5 h-4 w-4 shrink-0 ${
                                  isErr ? 'text-rose-400' : 'text-amber-300'
                                }`}
                              />
                            )}
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white">
                                {item.title}
                              </div>
                              <p className="mt-0.5 text-[11px] leading-relaxed text-slate-300">
                                {item.detail}
                              </p>
                            </div>
                          </div>
                          {item.canAutoFix && (
                            <button
                              type="button"
                              disabled={Boolean(busyAction) || chatBusy}
                              onClick={() => void applyFixById(item.id)}
                              className="inline-flex min-h-[32px] shrink-0 items-center gap-1 rounded-lg bg-white/[0.09] px-2.5 text-[11px] font-semibold text-white ring-1 ring-white/[0.14] hover:bg-white/[0.16] disabled:opacity-50 whitespace-nowrap"
                            >
                              <RefreshCw
                                className={`h-3 w-3 ${
                                  busyAction === item.id ? 'animate-spin' : ''
                                }`}
                              />
                              <span>Sửa</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </>
            ) : (
              <div className="space-y-3">
                {/* Region Picker */}
                <div className="space-y-1.5 rounded-2xl border border-white/[0.08] bg-[#101829] p-3">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-sky-200">
                    <Globe2 className="h-3.5 w-3.5" />
                    <span>Đổi khu vực / thị trường địa lý</span>
                  </div>
                  <select
                    value={selectedRegion}
                    onChange={(e) =>
                      setSelectedRegion(e.target.value as ShowbizRegionId)
                    }
                    className="min-h-[40px] w-full rounded-xl bg-[#090f1d] px-3 text-xs font-semibold text-slate-100 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-sky-400/50"
                  >
                    {SHOWBIZ_REGION_OPTIONS.map((opt) => (
                      <option key={opt.id} value={opt.id}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                  <p className="text-[10.5px] text-slate-400">
                    Đổi khu vực sẽ tự xây dựng lại BXH YouTube 1–100, Spotify 1–100 và BXH khu vực cho khớp bối cảnh mới.
                  </p>
                </div>

                {/* Fame Preset Quick Fill */}
                <div className="space-y-2 rounded-2xl border border-white/[0.08] bg-[#101829] p-3">
                  <div className="text-xs font-bold text-slate-100">
                    Hiệu chỉnh Fame · Follow · Sub · Spotify Listeners
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {STARTING_FAME_PRESETS.map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          setInstaDraft(p.instaFollowers);
                          setYtDraft(p.youtubeSubscribers);
                          setSpDraft(p.spotifyMonthlyListeners);
                        }}
                        className="rounded-lg bg-white/[0.06] px-2 py-1 text-[10.5px] font-semibold text-slate-200 ring-1 ring-white/[0.1] hover:bg-sky-500/20 hover:text-sky-100"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>

                  <div className="grid grid-cols-1 gap-2 pt-1">
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-300">
                        Instagram Followers
                      </span>
                      <CurrencyInput
                        value={instaDraft}
                        onChangeValue={setInstaDraft}
                        allowDecimal={false}
                        zeroAsEmpty={false}
                        className="min-h-[38px] w-full rounded-xl bg-[#090f1d] px-3 text-xs font-semibold text-slate-100 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-sky-400/50"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-300">
                        YouTube Subscribers
                      </span>
                      <CurrencyInput
                        value={ytDraft}
                        onChangeValue={setYtDraft}
                        allowDecimal={false}
                        zeroAsEmpty={false}
                        className="min-h-[38px] w-full rounded-xl bg-[#090f1d] px-3 text-xs font-semibold text-slate-100 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-sky-400/50"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="text-[11px] font-semibold text-slate-300">
                        Spotify Monthly Listeners
                      </span>
                      <CurrencyInput
                        value={spDraft}
                        onChangeValue={setSpDraft}
                        allowDecimal={false}
                        zeroAsEmpty={false}
                        className="min-h-[38px] w-full rounded-xl bg-[#090f1d] px-3 text-xs font-semibold text-slate-100 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-sky-400/50"
                      />
                    </label>
                  </div>

                  <button
                    type="button"
                    onClick={handleApplyCalibration}
                    className="mt-1 flex min-h-[40px] w-full items-center justify-center gap-1.5 rounded-xl bg-sky-500/25 px-4 text-xs font-bold text-sky-50 ring-1 ring-inset ring-sky-400/45 hover:bg-sky-500/35"
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    <span>Áp dụng hiệu chỉnh &amp; Đồng bộ BXH 1–100</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  });
ShowbizFixAssistantModal.displayName = 'ShowbizFixAssistantModal';

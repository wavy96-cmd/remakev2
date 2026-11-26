import type {
  ArkState,
  ShowbizCreatorStats,
  ShowbizFanCommentTone,
  ShowbizMusicComment,
  ShowbizMusicRelease,
  ShowbizMusicReleaseType,
  ShowbizNewsArticle,
  ShowbizNewsCategory,
  ShowbizPhoneState,
  ShowbizTrendingCategory,
  ShowbizTrendingItem,
  ShowbizYoutubeChannelEntry,
} from '../types/ark';
import { hasImageGeneratorConfigured } from '../types/ark';
import {
  callAiJsonOrTextDetailed,
  requestComfyUiImage,
  requestCustomImage,
  requestLatentImage,
  requestSeedreamImage,
  stripStoryPlanningAndMeta,
} from './api';
import {
  importExternalAvatarFromFile,
  resolveAvatarSourceForStorage,
} from './avatarUpload';
import {
  isShowbizStrictNonRealPersonName,
  lookupKnownCelebrityProfile,
  normalizeCharacterKey,
} from './characterUtils';
import {
  buildShowbizPhoneEffectiveState,
  buildShowbizProtectedMainKeys,
  buildShowbizWorkTitleKeys,
  getShowbizMcProfile,
  isJunkShowbizSocialAuthor,
  lookupRealWorldCelebrityFollowers,
  makeShowbizHandle,
  resolveShowbizPhoneRuntimeSummary,
} from './showbizPhone';
import { formatStoryClock } from './storyClock';

const SHOWBIZ_BOUNDARY_RULE =
  'RANH GIỚI THỂ LOẠI BẮT BUỘC: Chỉ viết theo bối cảnh đời thường, hiện đại, giải trí, âm nhạc, idol, showbiz, truyền thông. TUYỆT ĐỐI KHÔNG trộn yếu tố tu tiên, kiếm hiệp, cảnh giới, linh khí, tông môn hay hệ thống tu luyện.';

const TRENDING_GRADIENTS = [
  'linear-gradient(135deg, #991b1b 0%, #be123c 48%, #1e1b4b 100%)',
  'linear-gradient(135deg, #1d4ed8 0%, #4338ca 52%, #0f172a 100%)',
  'linear-gradient(135deg, #b45309 0%, #db2777 55%, #1e293b 100%)',
  'linear-gradient(135deg, #0f766e 0%, #0369a1 52%, #0f172a 100%)',
  'linear-gradient(135deg, #6d28d9 0%, #c026d3 52%, #111827 100%)',
  'linear-gradient(135deg, #334155 0%, #1e293b 50%, #020617 100%)',
];

const NEWS_GRADIENTS: Record<ShowbizNewsCategory, string> = {
  drama: 'linear-gradient(135deg, #881337 0%, #be123c 45%, #111827 100%)',
  interview: 'linear-gradient(135deg, #1e3a8a 0%, #0284c7 48%, #0f172a 100%)',
  music: 'linear-gradient(135deg, #581c87 0%, #db2777 50%, #0f172a 100%)',
  fashion: 'linear-gradient(135deg, #78350f 0%, #d97706 48%, #1c1917 100%)',
  industry: 'linear-gradient(135deg, #115e59 0%, #0f766e 48%, #0f172a 100%)',
};

export function formatCompactMediaCount(n?: number): string {
  const num = typeof n === 'number' && Number.isFinite(n) ? Math.max(0, Math.round(n)) : 0;
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(1).replace(/\.0$/, '')}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`;
  if (num >= 10_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1).replace(/\.0$/, '')}K`;
  return String(num);
}

export function getStoryClockCompactLabel(state: ArkState): string {
  const clock = state.memory?.storyClock;
  if (clock?.initialized) {
    const formatted = formatStoryClock(clock);
    return `${formatted.timeStr} · ${formatted.dateStr}`;
  }
  const now = new Date();
  const hh = String(now.getHours()).padStart(2, '0');
  const mm = String(now.getMinutes()).padStart(2, '0');
  return `${hh}:${mm} · Hôm nay`;
}

function buildCompactStoryContext(state: ArkState, phone: ShowbizPhoneState): string {
  const mc = getShowbizMcProfile(state);
  const clockLabel = getStoryClockCompactLabel(state);
  const recentTurns = (state.turns || [])
    .slice(-4)
    .map((t, idx) => {
      const u = String(t.user || '').trim().slice(0, 180);
      const a = stripStoryPlanningAndMeta(String(t.assistant || ''))
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 420);
      return `[Lượt gần #${idx + 1}] Hành động: ${u || '(tiếp diễn)'} | Diễn biến: ${a || '(trống)'}`;
    })
    .join('\n');

  const contactsLine = (phone.contacts || [])
    .slice(0, 14)
    .map((c) => `${c.name} (${c.role || 'Showbiz'}${c.relation ? `, ${c.relation}` : ''})`)
    .join('; ');

  const postsLine = (phone.posts || [])
    .slice(0, 8)
    .map(
      (p) =>
        `- ${p.authorName} (${p.authorHandle}${p.isDrama ? ' · DRAMA' : ''}): "${p.content.slice(0, 140)}" [♥${p.likes}, 💬${p.comments?.length || 0}]`,
    )
    .join('\n');

  const releasesLine = (phone.musicReleases || [])
    .slice(0, 6)
    .map(
      (r) =>
        `- "${r.title}" (${r.releaseType.toUpperCase()} · ${r.genre}) bởi ${r.artistName} (${r.artistHandle}): ${formatCompactMediaCount(r.viewsCount)} view, ${formatCompactMediaCount(r.likesCount)} tim — ${r.description.slice(0, 110)}`,
    )
    .join('\n');

  const recentMemories = (state.memory?.entries || [])
    .slice(0, 6)
    .map((m) => `- ${m.title}: ${m.content.slice(0, 120)}`)
    .join('\n');

  return [
    `THỜI GIAN TRONG GAME: ${clockLabel}`,
    `NHÂN VẬT CHÍNH (CHỦ ĐIỆN THOẠI): ${mc.name} (${mc.handle})${mc.hasCustomSocialIdentity ? ` [Tên thật trong truyện: ${mc.realName}]` : ''}${mc.role ? ` — ${mc.role}` : ''}`,
    `BỐI CẢNH: ${state.world?.name || 'Đô thị & Showbiz hiện đại'} — ${state.world?.setting?.slice(0, 220) || 'Giới giải trí hiện đại'}`,
    contactsLine ? `NHÂN VẬT / NPC TRONG SAVE: ${contactsLine}` : '',
    releasesLine ? `SẢN PHẨM ÂM NHẠC ĐÃ UPLOAD CỦA MAIN:\n${releasesLine}` : '',
    postsLine ? `BÀI ĐĂNG MXH GẦN ĐÂY:\n${postsLine}` : '',
    recentMemories ? `TRÍ NHỚ CỐT TRUYỆN:\n${recentMemories}` : '',
    recentTurns ? `DIỄN BIẾN TRUYỆN CHÍNH GẦN NHẤT:\n${recentTurns}` : '',
  ]
    .filter(Boolean)
    .join('\n\n');
}

function tryParseJsonPayload<T>(rawText: string): T | null {
  const cleaned = String(rawText || '').trim();
  if (!cleaned) return null;
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const startBrace = candidate.indexOf('{');
  const startBracket = candidate.indexOf('[');
  let start = -1;
  if (startBrace !== -1 && startBracket !== -1) {
    start = Math.min(startBrace, startBracket);
  } else {
    start = startBrace !== -1 ? startBrace : startBracket;
  }
  if (start === -1) return null;
  const slice = candidate.slice(start);
  const endChar = slice[0] === '[' ? ']' : '}';
  const end = slice.lastIndexOf(endChar);
  if (end === -1) return null;
  try {
    return JSON.parse(slice.slice(0, end + 1)) as T;
  } catch {
    return null;
  }
}

/**
 * Compresses any uploaded File, data URL, or external image URL into a lightweight
 * square-friendly cover avatar thumbnail (<= 220px, ~8–28 KB) stored exclusively inside
 * `ShowbizMusicRelease.coverAvatarData` so it stays crisp and light and is never pruned
 * by chat-turn temporary image cleanup.
 */
export async function compressMusicCoverAvatar(
  source: File | string,
  options?: { maxEdge?: number; quality?: number },
): Promise<{
  ok: boolean;
  imageData?: string;
  approxKb?: number;
  error?: string;
}> {
  const maxEdge = options?.maxEdge ?? 220;
  const quality = options?.quality ?? 0.78;
  if (typeof source === 'string') {
    const res = await resolveAvatarSourceForStorage(source, {
      maxEdge,
      quality,
    });
    return {
      ok: res.ok,
      imageData: res.imageData,
      approxKb: res.approxKb,
      error: res.error,
    };
  }
  const res = await importExternalAvatarFromFile(source, {
    maxEdge,
    quality,
  });
  return {
    ok: res.ok,
    imageData: res.imageData,
    approxKb: res.approxKb,
    error: res.error,
  };
}

async function renderImageWithConfiguredProvider(
  state: ArkState,
  prompt: string,
  size = '1024x1024',
  logPrefix = '[ShowbizCover]',
): Promise<{ ok: boolean; imageUrl?: string; error?: string }> {
  const cfg = state.config;
  if (!hasImageGeneratorConfigured(cfg)) {
    return {
      ok: false,
      error: 'Chưa cấu hình API tạo ảnh (Seedream / Custom / ComfyUI / Latent) trong mục Cấu hình.',
    };
  }
  const provider = cfg.imageProvider || 'seedream';
  if (provider === 'comfyui') {
    const activeWf =
      cfg.activeComfyuiWorkflowId && Array.isArray(cfg.comfyuiWorkflows)
        ? cfg.comfyuiWorkflows.find((wf) => wf.id === cfg.activeComfyuiWorkflowId)
        : undefined;
    const workflowJson = (cfg.comfyuiWorkflowJson || activeWf?.workflowJson || '').trim();
    const res = await requestComfyUiImage({
      baseUrlRaw: (cfg.comfyuiUrl || '').trim(),
      workflowJson,
      prompt,
      negativePrompt: cfg.comfyuiNegativePrompt || activeWf?.negativePrompt || '',
      size,
      nodeMapping: cfg.comfyuiNodeMapping || activeWf?.nodeMapping,
      logPrefix,
    });
    return { ok: res.ok, imageUrl: res.imageUrl, error: res.error };
  }
  if (provider === 'custom') {
    const res = await requestCustomImage({
      endpointRaw: (cfg.customImageUrl || '').trim(),
      apiKey: cfg.customImageApiKey || cfg.proxyKey || '',
      authHeader: cfg.customImageAuthHeader,
      model: cfg.customImageModel,
      formatMode: cfg.customImageFormatMode,
      jsonTemplate: cfg.customImageJsonTemplate,
      prompt,
      negativePrompt: cfg.customImageNegativePrompt,
      size,
      useServerProxy: cfg.customImageUseServerProxy ?? cfg.useServerProxy ?? true,
      preserveOriginalPrompt: true,
      logPrefix,
    });
    return { ok: res.ok, imageUrl: res.imageUrl, error: res.error };
  }
  if (provider === 'latent') {
    const res = await requestLatentImage({
      endpointRaw: cfg.latentUrl,
      apiKey: cfg.latentApiKey || '',
      model: cfg.latentModel,
      prompt,
      positivePrefix: cfg.latentPositivePrefix,
      negativePrompt: cfg.latentNegativePrompt,
      size: cfg.latentSize || '832x832',
      steps: cfg.latentSteps,
      scale: cfg.latentScale,
      sampler: cfg.latentSampler,
      noiseSchedule: cfg.latentNoiseSchedule,
      ucPreset: cfg.latentUcPreset,
      qualityToggle: cfg.latentQualityToggle,
      useServerProxy: cfg.latentUseServerProxy ?? cfg.useServerProxy ?? true,
      logPrefix,
    });
    return { ok: res.ok, imageUrl: res.imageUrl, error: res.error };
  }
  const res = await requestSeedreamImage({
    endpointRaw: (cfg.seedreamUrl || cfg.proxyUrl || '').trim(),
    apiKey: (cfg.seedreamApiKey || cfg.proxyKey || '').trim(),
    model: (cfg.seedreamModel || 'seedream-5.0-pro').trim(),
    prompt,
    size,
    usingProxyFallback: !cfg.seedreamUrl?.trim(),
    useServerProxy: cfg.useServerProxy ?? true,
    preserveOriginalPrompt: true,
    logPrefix,
  });
  return { ok: res.ok, imageUrl: res.imageUrl, error: res.error };
}

/**
 * Uses Showbiz Phone AI to craft a crisp album/single cover art prompt in English,
 * and if the user has an image generator configured, renders & compresses it down
 * into a lightweight cover avatar thumbnail (<= 220px).
 */
export async function composeAndGenerateMusicCoverWithAi(
  state: ArkState,
  draft: {
    title: string;
    genre: string;
    releaseType: ShowbizMusicReleaseType;
    description: string;
    artistName: string;
  },
): Promise<{
  ok: boolean;
  coverPrompt: string;
  coverAvatarData?: string;
  approxKb?: number;
  note: string;
}> {
  const runtime = resolveShowbizPhoneRuntimeSummary(state.config);
  const cleanTitle = draft.title.trim() || 'Untitled Single';
  const cleanGenre = draft.genre.trim() || 'Modern Pop / R&B';
  const cleanDesc = draft.description.trim();

  let coverPrompt = `Modern minimalist editorial music album cover artwork for "${cleanTitle}" (${cleanGenre}), moody studio lighting, sleek contemporary fashion photography aesthetic, rich tonal contrast, square 1:1 composition, no watermark, no messy text, ultra clean commercial release cover`;

  if (runtime.isReady) {
    try {
      const effectiveState = buildShowbizPhoneEffectiveState(state);
      const aiRes = await callAiJsonOrTextDetailed(
        effectiveState,
        [
          `Hãy viết 1 prompt tiếng Anh ngắn gọn (35–65 từ) để tạo ảnh bìa album/single âm nhạc hiện đại cho bản phát hành sau:`,
          `- Tên bài: ${cleanTitle}`,
          `- Loại: ${draft.releaseType.toUpperCase()}`,
          `- Thể loại: ${cleanGenre}`,
          `- Nghệ sĩ: ${draft.artistName}`,
          cleanDesc ? `- Concept / Mô tả / Lời: ${cleanDesc.slice(0, 320)}` : '',
          `Yêu cầu: Phong cách bìa nhạc thương mại hiện đại (editorial photography / vinyl album cover), không chứa chữ lộn xộn, không watermark, tỷ lệ 1:1, hoàn toàn hiện đại (không cổ trang/tu tiên). Chỉ trả về đúng 1 đoạn prompt tiếng Anh.`,
        ]
          .filter(Boolean)
          .join('\n'),
        {
          systemPrompt: `Bạn là Giám đốc nghệ thuật (Art Director) chuyên thiết kế ảnh bìa album & single cho nghệ sĩ showbiz hiện đại. ${SHOWBIZ_BOUNDARY_RULE}`,
          taskSlot: 'showbizPhone',
          timeoutMs: 32000,
          maxTokens: 220,
          logPrefix: '[ShowbizMusic:CoverPrompt]',
        },
      );
      if (aiRes.ok && aiRes.text?.trim()) {
        coverPrompt = aiRes.text
          .trim()
          .replace(/^["'`]+|["'`]+$/g, '')
          .replace(/^Prompt:\s*/i, '')
          .slice(0, 420);
      }
    } catch {
      // Keep clean default prompt if text AI call fails
    }
  }

  if (!hasImageGeneratorConfigured(state.config)) {
    return {
      ok: true,
      coverPrompt,
      note: 'AI đã viết xong prompt ảnh bìa nhạc. (Chưa cấu hình API tạo ảnh nên bạn có thể dán/chọn ảnh từ máy hoặc cấu hình Seedream/Image API để vẽ tự động.)',
    };
  }

  const gen = await renderImageWithConfiguredProvider(
    state,
    coverPrompt,
    '1024x1024',
    '[ShowbizMusic:CoverArt]',
  );
  if (!gen.ok || !gen.imageUrl) {
    return {
      ok: true,
      coverPrompt,
      note: `AI đã viết prompt ảnh bìa, nhưng gọi máy tạo ảnh chưa thành công (${gen.error || 'lỗi kết nối'}). Bạn vẫn có thể chọn ảnh từ máy.`,
    };
  }

  const compressed = await compressMusicCoverAvatar(gen.imageUrl, {
    maxEdge: 220,
    quality: 0.78,
  });
  if (compressed.ok && compressed.imageData) {
    return {
      ok: true,
      coverPrompt,
      coverAvatarData: compressed.imageData,
      approxKb: compressed.approxKb,
      note: `Đã tạo & thu gọn ảnh bìa avatar cho bài nhạc (~${compressed.approxKb || 18} KB).`,
    };
  }

  return {
    ok: true,
    coverPrompt,
    coverAvatarData: gen.imageUrl,
    note: 'Đã tạo ảnh bìa nhạc từ prompt AI.',
  };
}

function resolveBestThumbnailFromSave(
  state: ArkState,
  phone: ShowbizPhoneState,
  hints: string[],
): string | undefined {
  const normHints = hints
    .map((h) => normalizeCharacterKey(h))
    .filter((k) => k.length >= 2);
  if (!normHints.length) return undefined;

  // 1. Check Main music releases cover avatars first
  for (const rel of phone.musicReleases || []) {
    if (!rel.coverAvatarData) continue;
    const relKey = normalizeCharacterKey(`${rel.title} ${rel.artistName}`);
    if (normHints.some((h) => relKey.includes(h) || h.includes(relKey))) {
      return rel.coverAvatarData;
    }
  }

  // 2. Check recent MXH posts with images
  for (const post of phone.posts || []) {
    if (!post.imageData) continue;
    const pKey = normalizeCharacterKey(`${post.authorName} ${post.content.slice(0, 80)}`);
    if (normHints.some((h) => pKey.includes(h))) {
      return post.imageData;
    }
  }

  // 3. Check Showbiz contacts & Portrait Bank
  for (const c of phone.contacts || []) {
    if (!c.avatarData) continue;
    const cKey = normalizeCharacterKey(c.name);
    if (cKey && normHints.some((h) => h.includes(cKey) || cKey.includes(h))) {
      return c.avatarData;
    }
  }
  for (const p of state.portraitBank?.portraits || []) {
    if (!p.imageData) continue;
    const pKey = normalizeCharacterKey(p.name);
    if (pKey && normHints.some((h) => h.includes(pKey) || pKey.includes(h))) {
      return p.imageData;
    }
  }
  return undefined;
}

export type ShowbizFameTierId =
  | 'unknown'
  | 'rookie'
  | 'rising'
  | 'established'
  | 'star'
  | 'superstar';

export interface MainShowbizFameAssessment {
  tier: ShowbizFameTierId;
  tierLabel: string;
  instaFollowers: number;
  youtubeSubscribers: number;
  hasStoryViralMoment: boolean;
  canEnterTopTrending: boolean;
  maxMainTrendingRank: number;
  initialViewsRange: [number, number];
  refreshViewsRange: [number, number];
  hardViewsCapPerWave: number;
  likeRate: number;
  shareRate: number;
  subConversionRate: number;
  instaConversionRate: number;
  reason: string;
}

const SUPERSTAR_CUE_RE =
  /\b(siêu\s*sao\s*quốc\s*tế|global\s*star|ngôi\s*sao\s*toàn\s*cầu|billboard\s*hot\s*100|grammy|oscar|chục\s*triệu\s*follower|trăm\s*triệu\s*view|đại\s*sứ\s*toàn\s*cầu|huyền\s*thoại\s*âm\s*nhạc)\b/i;

const A_LIST_STAR_CUE_RE =
  /\b(ngôi\s*sao\s*hạng\s*a|hạng\s*a|a-list|siêu\s*sao|ảnh\s*đế|ảnh\s*hậu|top\s*star|sold\s*out\s*(?:sân\s*vận\s*động|concert|show)|triệu\s*fan|hàng\s*triệu\s*lượt\s*xem|quán\s*quân)\b/i;

const ESTABLISHED_ARTIST_CUE_RE =
  /\b(ca\s*sĩ\s*nổi\s*tiếng|nghệ\s*sĩ\s*nổi\s*tiếng|rapper\s*nổi\s*tiếng|diễn\s*viên\s*nổi\s*tiếng|idol\s*nổi\s*tiếng|hit\s*lớn|album\s*đầu\s*tay|phủ\s*sóng|lọt\s*top\s*trending|top\s*1\s*trending)\b/i;

const RISING_ARTIST_CUE_RE =
  /\b(nghệ\s*sĩ\s*trẻ|tân\s*binh\s*nổi\s*bật|indie|producer|nhạc\s*sĩ\s*trẻ|streamer|kol|influencer|debut|ra\s*mắt\s*single|thí\s*sinh\s*nổi\s*bật)\b/i;

const VIRAL_STORY_CUE_RE =
  /\b(viral|gây\s*bão|lên\s*xu\s*hướng|top\s*trending|hot\s*search|triệu\s*view|phá\s*kỷ\s*lục|cháy\s*vé|sold\s*out|bùng\s*nổ\s*mạng\s*xã\s*hội|dậy\s*sóng\s*cđm|cơn\s*sốt)\b/i;

function stableSeedFromText(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

function getYoutubeTierLabel(subs: number): string {
  if (subs >= 50_000_000) return 'Nút Hồng Ngọc / Toàn cầu';
  if (subs >= 10_000_000) return 'Nút Kim Cương';
  if (subs >= 1_000_000) return 'Nút Vàng';
  if (subs >= 100_000) return 'Nút Bạc';
  if (subs >= 10_000) return 'Kênh Đang Lên';
  return 'Tân Binh';
}

function getFameTierFromMetrics(
  instaFollowers: number,
  youtubeSubscribers: number,
): { tier: ShowbizFameTierId; tierLabel: string } {
  const reach = Math.max(instaFollowers, youtubeSubscribers * 1.4);
  if (reach >= 12_000_000) {
    return { tier: 'superstar', tierLabel: 'Siêu sao toàn cầu' };
  }
  if (reach >= 1_500_000) {
    return { tier: 'star', tierLabel: 'Ngôi sao hạng A' };
  }
  if (reach >= 180_000) {
    return { tier: 'established', tierLabel: 'Nghệ sĩ tên tuổi' };
  }
  if (reach >= 18_000) {
    return { tier: 'rising', tierLabel: 'Nghệ sĩ đang lên' };
  }
  if (reach >= 2_200) {
    return { tier: 'rookie', tierLabel: 'Tân binh / Indie' };
  }
  return { tier: 'unknown', tierLabel: 'Người mới / Vô danh' };
}

/**
 * Đánh giá danh tiếng thực tế của tài khoản người cầm máy / Main dựa trên dữ liệu thực trong save:
 * hồ sơ MC, lượt follow/sub đã tích lũy, sản phẩm âm nhạc, bài đăng MXH và diễn biến truyện gần nhất.
 * Tuyệt đối không bơm fame ảo cho tài khoản chưa có sức ảnh hưởng thật.
 */
export function evaluateMainShowbizFame(
  state: ArkState,
  phone: ShowbizPhoneState,
): MainShowbizFameAssessment {
  const mc = getShowbizMcProfile(state);
  const seed = stableSeedFromText(`${mc.realName}|${mc.handle}|${state.world?.name || ''}`);
  const jitter = (seed % 100) / 100; // 0..0.99

  const profileText = [mc.role, mc.bio, state.player?.role, state.player?.description]
    .filter(Boolean)
    .join(' ');
  const recentStoryText = (state.turns || [])
    .slice(-6)
    .map((t) => stripStoryPlanningAndMeta(t.assistant || ''))
    .join('\n');
  const recentMemText = (state.memory?.entries || [])
    .slice(0, 8)
    .map((m) => `${m.title} ${m.content}`)
    .join('\n');
  const combinedNarrative = `${profileText}\n${recentMemText}\n${recentStoryText}`;

  const mcNameLower = mc.name.toLowerCase();
  const mcRealLower = mc.realName.toLowerCase();
  const mcMentionedInViralScene = (state.turns || [])
    .slice(-4)
    .some((t) => {
      const txt = stripStoryPlanningAndMeta(t.assistant || '');
      if (!VIRAL_STORY_CUE_RE.test(txt)) return false;
      const lower = txt.toLowerCase();
      return (
        (mcNameLower.length >= 2 && lower.includes(mcNameLower)) ||
        (mcRealLower.length >= 2 && lower.includes(mcRealLower))
      );
    });

  // Ước lượng baseline ban đầu theo đúng xuất phát điểm trong save (chỉ dùng khi chưa có creatorStats lưu trước đó)
  let baseInsta = Math.round(320 + jitter * 860); // 320..1,180 cho người mới / chưa nổi tiếng
  let baseYt = Math.round(85 + jitter * 340); // 85..425 sub cho kênh mới lập

  const knownReal = lookupRealWorldCelebrityFollowers(mc.name) || lookupRealWorldCelebrityFollowers(mc.realName);
  if (knownReal && knownReal.followers > 0) {
    baseInsta = knownReal.followers;
    baseYt = Math.round(knownReal.followers * (0.28 + jitter * 0.14));
  } else if (SUPERSTAR_CUE_RE.test(profileText)) {
    baseInsta = Math.round(14_000_000 + jitter * 12_000_000);
    baseYt = Math.round(5_800_000 + jitter * 6_200_000);
  } else if (A_LIST_STAR_CUE_RE.test(profileText)) {
    baseInsta = Math.round(1_800_000 + jitter * 2_400_000);
    baseYt = Math.round(620_000 + jitter * 980_000);
  } else if (ESTABLISHED_ARTIST_CUE_RE.test(profileText)) {
    baseInsta = Math.round(240_000 + jitter * 360_000);
    baseYt = Math.round(92_000 + jitter * 165_000);
  } else if (RISING_ARTIST_CUE_RE.test(profileText)) {
    baseInsta = Math.round(18_500 + jitter * 28_000);
    baseYt = Math.round(4_800 + jitter * 11_500);
  } else if (ESTABLISHED_ARTIST_CUE_RE.test(combinedNarrative) && mcMentionedInViralScene) {
    baseInsta = Math.round(38_000 + jitter * 45_000);
    baseYt = Math.round(12_000 + jitter * 18_000);
  }

  // Tính đóng góp tích lũy tự nhiên từ bài đăng MXH và sản phẩm âm nhạc thực tế của Main
  const mcPosts = (phone.posts || []).filter((p) => p.isMc || p.authorId === 'mc');
  const totalMcPostLikes = mcPosts.reduce((sum, p) => sum + (p.likes || 0), 0);
  const mcReleases = phone.musicReleases || [];
  const totalReleaseViews = mcReleases.reduce((sum, r) => sum + (r.viewsCount || 0), 0);
  const maxReleaseViews = mcReleases.reduce((mx, r) => Math.max(mx, r.viewsCount || 0), 0);

  const organicInstaFromActivity =
    Math.round(totalMcPostLikes * 0.35) + Math.round(totalReleaseViews * 0.012);
  const organicYtFromActivity =
    Math.round(totalReleaseViews * 0.018) + Math.round(totalMcPostLikes * 0.08);

  const savedStats = phone.creatorStats;
  const instaFollowers =
    typeof savedStats?.instaFollowers === 'number' &&
    Number.isFinite(savedStats.instaFollowers) &&
    savedStats.instaFollowers > 0
      ? Math.round(savedStats.instaFollowers)
      : Math.max(120, baseInsta + organicInstaFromActivity);

  const youtubeSubscribers =
    typeof savedStats?.youtubeSubscribers === 'number' &&
    Number.isFinite(savedStats.youtubeSubscribers) &&
    savedStats.youtubeSubscribers > 0
      ? Math.round(savedStats.youtubeSubscribers)
      : Math.max(40, baseYt + organicYtFromActivity);

  const { tier, tierLabel } = getFameTierFromMetrics(
    instaFollowers,
    youtubeSubscribers,
  );

  // Chỉ được lên Top Trending khi thực sự đủ fame hoặc có biến cố viral rõ ràng / bài đạt ngưỡng viral
  const hasRealViralTrack = maxReleaseViews >= 65_000;
  const canEnterTopTrending =
    tier === 'superstar' ||
    tier === 'star' ||
    tier === 'established' ||
    hasRealViralTrack ||
    (mcMentionedInViralScene && (instaFollowers >= 12_000 || youtubeSubscribers >= 4_500));

  let maxMainTrendingRank = 10;
  let initialViewsRange: [number, number] = [280, 1_900];
  let refreshViewsRange: [number, number] = [160, 1_400];
  let hardViewsCapPerWave = 4_800;
  let likeRate = 0.11;
  let shareRate = 0.022;
  let subConversionRate = 0.055;
  let instaConversionRate = 0.075;

  switch (tier) {
    case 'unknown':
      maxMainTrendingRank = 10;
      initialViewsRange = [240, 1_850];
      refreshViewsRange = [150, 1_450];
      hardViewsCapPerWave = mcMentionedInViralScene ? 18_000 : 4_200;
      likeRate = 0.12;
      shareRate = 0.024;
      subConversionRate = 0.065;
      instaConversionRate = 0.085;
      break;
    case 'rookie':
      maxMainTrendingRank = 8;
      initialViewsRange = [1_600, 9_500];
      refreshViewsRange = [1_200, 7_800];
      hardViewsCapPerWave = mcMentionedInViralScene ? 48_000 : 18_000;
      likeRate = 0.12;
      shareRate = 0.025;
      subConversionRate = 0.055;
      instaConversionRate = 0.07;
      break;
    case 'rising':
      maxMainTrendingRank = 5;
      initialViewsRange = [11_000, 48_000];
      refreshViewsRange = [8_500, 38_000];
      hardViewsCapPerWave = mcMentionedInViralScene ? 140_000 : 75_000;
      likeRate = 0.115;
      shareRate = 0.026;
      subConversionRate = 0.042;
      instaConversionRate = 0.055;
      break;
    case 'established':
      maxMainTrendingRank = 3;
      initialViewsRange = [65_000, 240_000];
      refreshViewsRange = [48_000, 195_000];
      hardViewsCapPerWave = mcMentionedInViralScene ? 520_000 : 340_000;
      likeRate = 0.105;
      shareRate = 0.024;
      subConversionRate = 0.028;
      instaConversionRate = 0.038;
      break;
    case 'star':
      maxMainTrendingRank = 1;
      initialViewsRange = [320_000, 1_250_000];
      refreshViewsRange = [210_000, 920_000];
      hardViewsCapPerWave = mcMentionedInViralScene ? 2_400_000 : 1_600_000;
      likeRate = 0.095;
      shareRate = 0.022;
      subConversionRate = 0.02;
      instaConversionRate = 0.026;
      break;
    case 'superstar':
      maxMainTrendingRank = 1;
      initialViewsRange = [1_200_000, 4_800_000];
      refreshViewsRange = [750_000, 3_200_000];
      hardViewsCapPerWave = 7_500_000;
      likeRate = 0.09;
      shareRate = 0.021;
      subConversionRate = 0.015;
      instaConversionRate = 0.02;
      break;
  }

  const reason = canEnterTopTrending
    ? `${mc.name} (${tierLabel}, ${formatCompactMediaCount(youtubeSubscribers)} sub YT · ${formatCompactMediaCount(instaFollowers)} follow IG) đã đủ độ phủ sóng để cạnh tranh trên Top Trending.`
    : `${mc.name} hiện ở mức ${tierLabel} (${formatCompactMediaCount(youtubeSubscribers)} sub YT · ${formatCompactMediaCount(instaFollowers)} follow IG), chưa đủ sức viral để tự chen lên Top Trending nếu chưa có hit hoặc sự kiện bùng nổ.`;

  return {
    tier,
    tierLabel,
    instaFollowers,
    youtubeSubscribers,
    hasStoryViralMoment: mcMentionedInViralScene,
    canEnterTopTrending,
    maxMainTrendingRank,
    initialViewsRange,
    refreshViewsRange,
    hardViewsCapPerWave,
    likeRate,
    shareRate,
    subConversionRate,
    instaConversionRate,
    reason,
  };
}

/**
 * 20 kênh mẫu hiện đại phân tầng rõ rệt từ Tân binh (2.8K sub) tới Top toàn cầu (238M sub)
 * để tạo lộ trình leo tháp Sub YouTube bền vững trong từng save.
 */
const YOUTUBE_LADDER_SEED_CHANNELS: ReadonlyArray<{
  id: string;
  name: string;
  handle: string;
  category: string;
  subscribers: number;
  instaFollowers: number;
  verified: boolean;
}> = [
  { id: 'sb_yt_seed_01', name: 'HYBE LABELS', handle: '@hybelabels', category: 'Hãng đĩa · K-Pop', subscribers: 238_000_000, instaFollowers: 64_000_000, verified: true },
  { id: 'sb_yt_seed_02', name: 'BLACKPINK Official', handle: '@blackpink', category: 'Global Girl Group', subscribers: 164_000_000, instaFollowers: 58_400_000, verified: true },
  { id: 'sb_yt_seed_03', name: 'Taylor Swift', handle: '@taylorswift', category: 'Global Pop Icon', subscribers: 118_000_000, instaFollowers: 283_000_000, verified: true },
  { id: 'sb_yt_seed_04', name: 'Justin Bieber', handle: '@justinbieber', category: 'Global Pop / R&B', subscribers: 86_200_000, instaFollowers: 294_000_000, verified: true },
  { id: 'sb_yt_seed_05', name: 'The Weeknd', handle: '@theweeknd', category: 'R&B / Pop', subscribers: 58_600_000, instaFollowers: 77_000_000, verified: true },
  { id: 'sb_yt_seed_06', name: 'Bruno Mars', handle: '@brunomars', category: 'Pop / Funk', subscribers: 39_800_000, instaFollowers: 38_500_000, verified: true },
  { id: 'sb_yt_seed_07', name: 'Billie Eilish', handle: '@billieeilish', category: 'Alternative Pop', subscribers: 26_400_000, instaFollowers: 121_000_000, verified: true },
  { id: 'sb_yt_seed_08', name: 'Sơn Tùng M-TP Official', handle: '@sontungmtp', category: 'V-Pop Icon', subscribers: 16_500_000, instaFollowers: 7_900_000, verified: true },
  { id: 'sb_yt_seed_09', name: '88rising', handle: '@88rising', category: 'Âm nhạc Châu Á', subscribers: 9_800_000, instaFollowers: 3_400_000, verified: true },
  { id: 'sb_yt_seed_10', name: 'Đen Vâu Official', handle: '@denvauofficial', category: 'Rap / Hip-Hop', subscribers: 5_200_000, instaFollowers: 2_400_000, verified: true },
  { id: 'sb_yt_seed_11', name: 'SPACEPEAKERS Label', handle: '@spacespeakers', category: 'Hip-Hop / Producer', subscribers: 2_600_000, instaFollowers: 1_150_000, verified: true },
  { id: 'sb_yt_seed_12', name: 'HIEUTHUHAI', handle: '@hieuthuhai', category: 'Rap / Pop', subscribers: 1_350_000, instaFollowers: 2_600_000, verified: true },
  { id: 'sb_yt_seed_13', name: 'SOOBIN Official', handle: '@soobinofficial', category: 'R&B / Ballad', subscribers: 680_000, instaFollowers: 1_700_000, verified: true },
  { id: 'sb_yt_seed_14', name: 'tlinh', handle: '@tlinh_official', category: 'R&B / Hip-Hop', subscribers: 320_000, instaFollowers: 1_400_000, verified: true },
  { id: 'sb_yt_seed_15', name: 'Wren Evans', handle: '@wrenevans', category: 'Pop / Indie', subscribers: 145_000, instaFollowers: 680_000, verified: true },
  { id: 'sb_yt_seed_16', name: 'Minh Khoa Mixing', handle: '@minhkhoamixing', category: 'Producer / Studio', subscribers: 68_000, instaFollowers: 42_000, verified: true },
  { id: 'sb_yt_seed_17', name: 'Linh Chi Acoustic', handle: '@linhchiacoustic', category: 'Cover / Ballad', subscribers: 32_000, instaFollowers: 24_500, verified: false },
  { id: 'sb_yt_seed_18', name: 'Neon Beat Lab', handle: '@neonbeatlab', category: 'Indie / Beatmaker', subscribers: 14_500, instaFollowers: 9_800, verified: false },
  { id: 'sb_yt_seed_19', name: 'Hải Đăng Live Session', handle: '@haidangsession', category: 'Live Indie', subscribers: 6_400, instaFollowers: 4_900, verified: false },
  { id: 'sb_yt_seed_20', name: 'Quỳnh Anh Vocal Room', handle: '@quynhanhvocal', category: 'Tân binh Vocal', subscribers: 2_800, instaFollowers: 3_100, verified: false },
];

export interface YoutubeLeaderboardSyncResult {
  creatorStats: ShowbizCreatorStats;
  leaderboard: ShowbizYoutubeChannelEntry[];
  mainEntry: ShowbizYoutubeChannelEntry;
  /** Thứ hạng của Main trong Top 20 (1..20), hoặc null nếu Main chưa vượt qua mốc #20 */
  mainRankInTop20: number | null;
  /** Kênh mục tiêu kế tiếp cần vượt mặt để leo hạng */
  nextTargetChannel: ShowbizYoutubeChannelEntry | null;
  subsNeededForNextRank: number;
  updatedAt: number;
}

/**
 * Đồng bộ chỉ số Follow Insta / Sub YouTube của Main và dựng BXH 20 kênh leo tháp Sub YouTube
 * bền vững theo từng save (kết hợp kênh đã lưu, nghệ sĩ/NPC thật trong save và 20 mốc leo tháp).
 */
export function syncYoutubeSubLeaderboard(
  state: ArkState,
  phone: ShowbizPhoneState,
  options?: {
    youtubeDelta?: number;
    instaDelta?: number;
    nudgeRivals?: boolean;
  },
): YoutubeLeaderboardSyncResult {
  const mc = getShowbizMcProfile(state);
  const now = Date.now();
  const fame = evaluateMainShowbizFame(state, phone);
  const protectedMainKeys = buildShowbizProtectedMainKeys(state);
  const extraWorkTitleKeys = buildShowbizWorkTitleKeys(phone);

  const ytDelta =
    typeof options?.youtubeDelta === 'number' && Number.isFinite(options.youtubeDelta)
      ? Math.round(options.youtubeDelta)
      : 0;
  const igDelta =
    typeof options?.instaDelta === 'number' && Number.isFinite(options.instaDelta)
      ? Math.round(options.instaDelta)
      : 0;

  const nextYtSubs = Math.max(0, fame.youtubeSubscribers + ytDelta);
  const nextInstaFollowers = Math.max(0, fame.instaFollowers + igDelta);
  const { tierLabel } = getFameTierFromMetrics(nextInstaFollowers, nextYtSubs);

  const creatorStats: ShowbizCreatorStats = {
    instaFollowers: nextInstaFollowers,
    ...(igDelta !== 0
      ? { instaDelta: igDelta }
      : phone.creatorStats?.instaDelta
        ? { instaDelta: phone.creatorStats.instaDelta }
        : {}),
    youtubeSubscribers: nextYtSubs,
    ...(ytDelta !== 0
      ? { youtubeDelta: ytDelta }
      : phone.creatorStats?.youtubeDelta
        ? { youtubeDelta: phone.creatorStats.youtubeDelta }
        : {}),
    fameTierLabel: tierLabel,
    lastSyncedAt: now,
  };

  const prevBoard = Array.isArray(phone.youtubeSubLeaderboard)
    ? phone.youtubeSubLeaderboard
    : [];
  const prevRankByKey = new Map<string, number>();
  for (const row of prevBoard) {
    const k = normalizeCharacterKey(row.isMain ? '__MAIN__' : row.name);
    if (k) prevRankByKey.set(k, row.rank);
  }

  const channelMap = new Map<string, ShowbizYoutubeChannelEntry>();

  // 1. Nạp lại các kênh không phải Main đã lưu sẵn trong save (lọc sạch tên rác nếu có từ save cũ)
  for (const row of prevBoard) {
    if (row.isMain) continue;
    if (
      isShowbizStrictNonRealPersonName(row.name, {
        protectedKeys: protectedMainKeys,
        extraWorkTitleKeys,
        allowMediaOrFanAccount: true,
      })
    ) {
      continue;
    }
    const key = normalizeCharacterKey(row.name);
    if (!key) continue;
    const nudge = options?.nudgeRivals
      ? Math.round(
          row.subscribers *
            (((stableSeedFromText(`${row.id}_${now}`) % 7) - 2) * 0.0025),
        )
      : 0;
    const nextSubs = Math.max(1_000, row.subscribers + nudge);
    channelMap.set(key, {
      ...row,
      subscribers: nextSubs,
      ...(nudge !== 0 ? { subDelta: nudge } : {}),
      tierLabel: getYoutubeTierLabel(nextSubs),
    });
  }

  // 2. Bổ sung các NPC nổi tiếng / ca sĩ / nghệ sĩ thật trong danh bạ save hiện tại
  for (const c of phone.contacts || []) {
    if (c.contactChannel === 'fan' || c.contactChannel === 'stranger') continue;
    if (
      isShowbizStrictNonRealPersonName(c.name, {
        protectedKeys: protectedMainKeys,
        extraWorkTitleKeys,
        allowMediaOrFanAccount: false,
      })
    ) {
      continue;
    }
    const key = normalizeCharacterKey(c.name);
    if (!key) continue;
    const realCeleb = lookupKnownCelebrityProfile(c.name);
    const contactFollowers = c.followers || 0;
    if (!realCeleb && !c.verified && contactFollowers < 15_000) continue;

    const existing = channelMap.get(key);
    const estSubs =
      existing?.subscribers ??
      Math.max(
        3_500,
        Math.round(
          (contactFollowers || 45_000) *
            (0.32 + ((stableSeedFromText(c.name) % 24) / 100)),
        ),
      );

    channelMap.set(key, {
      id: existing?.id || `sb_yt_npc_${c.id}`,
      rank: existing?.rank || 20,
      prevRank: prevRankByKey.get(key),
      name: c.name,
      handle: c.handle || makeShowbizHandle(c.name),
      category: c.role || realCeleb?.role || 'Nghệ sĩ Showbiz',
      subscribers: estSubs,
      subDelta: existing?.subDelta,
      instaFollowers: contactFollowers || existing?.instaFollowers,
      isMain: false,
      isStoryNpc: true,
      verified: Boolean(c.verified || estSubs >= 100_000),
      tierLabel: getYoutubeTierLabel(estSubs),
      avatarData: c.avatarData || existing?.avatarData,
    });
  }

  // 3. Lấp đầy bằng 20 mốc leo tháp chuẩn nếu bảng chưa đủ 20 đối thủ phân tầng
  for (const seedCh of YOUTUBE_LADDER_SEED_CHANNELS) {
    const key = normalizeCharacterKey(seedCh.name);
    if (!key || channelMap.has(key)) continue;
    channelMap.set(key, {
      id: seedCh.id,
      rank: 20,
      prevRank: prevRankByKey.get(key),
      name: seedCh.name,
      handle: seedCh.handle,
      category: seedCh.category,
      subscribers: seedCh.subscribers,
      instaFollowers: seedCh.instaFollowers,
      isMain: false,
      isStoryNpc: false,
      verified: seedCh.verified,
      tierLabel: getYoutubeTierLabel(seedCh.subscribers),
    });
  }

  // Chọn 20 kênh đối thủ phân tầng đều (ưu tiên giữ Story NPC + đủ các mốc tháp)
  const allRivals = Array.from(channelMap.values()).sort(
    (a, b) => b.subscribers - a.subscribers,
  );
  // Giữ tối đa 20 đối thủ (hoặc 19 khi Main lọt vào Top 20)
  let selectedRivals = allRivals;
  if (allRivals.length > 20) {
    const storyNpcs = allRivals.filter((r) => r.isStoryNpc);
    const others = allRivals.filter((r) => !r.isStoryNpc);
    const needed = Math.max(0, 20 - storyNpcs.length);
    // Lấy trải đều từ thấp tới cao trong danh sách others để giữ nguyên bậc thang leo tháp
    const pickedOthers: ShowbizYoutubeChannelEntry[] = [];
    if (needed > 0 && others.length > 0) {
      const step = others.length / needed;
      for (let i = 0; i < needed; i++) {
        const idx = Math.min(others.length - 1, Math.floor(i * step));
        if (!pickedOthers.includes(others[idx])) {
          pickedOthers.push(others[idx]);
        }
      }
      for (const ch of others) {
        if (pickedOthers.length >= needed) break;
        if (!pickedOthers.includes(ch)) pickedOthers.push(ch);
      }
    }
    selectedRivals = [...storyNpcs, ...pickedOthers].slice(0, 20);
  }

  const mainEntryBase: ShowbizYoutubeChannelEntry = {
    id: 'sb_yt_main',
    rank: 21,
    prevRank: prevRankByKey.get('__main__'),
    name: mc.name,
    handle: mc.handle,
    category: mc.role || tierLabel,
    subscribers: nextYtSubs,
    ...(ytDelta !== 0 ? { subDelta: ytDelta } : {}),
    instaFollowers: nextInstaFollowers,
    isMain: true,
    isStoryNpc: false,
    verified: nextYtSubs >= 100_000 || nextInstaFollowers >= 250_000,
    tierLabel: getYoutubeTierLabel(nextYtSubs),
    avatarData: mc.avatarData,
  };

  const combinedRanked = [...selectedRivals, mainEntryBase]
    .sort((a, b) => {
      if (b.subscribers !== a.subscribers) return b.subscribers - a.subscribers;
      return a.isMain ? -1 : b.isMain ? 1 : 0;
    })
    .map((entry, idx) => ({
      ...entry,
      rank: idx + 1,
    }));

  const leaderboard = combinedRanked.slice(0, 20);
  const mainInTop20 = leaderboard.find((e) => e.isMain) || null;
  const mainEntry =
    mainInTop20 || combinedRanked.find((e) => e.isMain) || mainEntryBase;

  let nextTargetChannel: ShowbizYoutubeChannelEntry | null = null;
  if (mainInTop20) {
    if (mainInTop20.rank > 1) {
      nextTargetChannel = leaderboard[mainInTop20.rank - 2] || null;
    }
  } else {
    nextTargetChannel = leaderboard[leaderboard.length - 1] || null;
  }

  const subsNeededForNextRank = nextTargetChannel
    ? Math.max(0, nextTargetChannel.subscribers - nextYtSubs + 1)
    : 0;

  return {
    creatorStats,
    leaderboard,
    mainEntry,
    mainRankInTop20: mainInTop20 ? mainInTop20.rank : null,
    nextTargetChannel,
    subsNeededForNextRank,
    updatedAt: now,
  };
}

function resolveChannelAudienceStats(
  channelName: string,
  phone: ShowbizPhoneState,
  mcProfile: ReturnType<typeof getShowbizMcProfile>,
  fame: MainShowbizFameAssessment,
): { subscribers: number; instaFollowers: number } {
  const key = normalizeCharacterKey(channelName);
  if (
    key &&
    (key === normalizeCharacterKey(mcProfile.name) ||
      key === normalizeCharacterKey(mcProfile.realName))
  ) {
    return {
      subscribers: fame.youtubeSubscribers,
      instaFollowers: fame.instaFollowers,
    };
  }
  const boardHit = (phone.youtubeSubLeaderboard || []).find(
    (c) => normalizeCharacterKey(c.name) === key,
  );
  if (boardHit) {
    return {
      subscribers: boardHit.subscribers,
      instaFollowers:
        boardHit.instaFollowers || Math.round(boardHit.subscribers * 1.15),
    };
  }
  const contactHit = (phone.contacts || []).find(
    (c) => normalizeCharacterKey(c.name) === key,
  );
  if (contactHit?.followers) {
    return {
      subscribers: Math.max(
        4_500,
        Math.round(contactHit.followers * 0.42),
      ),
      instaFollowers: contactHit.followers,
    };
  }
  const realCeleb = lookupRealWorldCelebrityFollowers(channelName);
  if (realCeleb?.followers) {
    return {
      subscribers: Math.round(realCeleb.followers * 0.36),
      instaFollowers: realCeleb.followers,
    };
  }
  const seed = stableSeedFromText(channelName);
  const subs = Math.round(180_000 + (seed % 4_200_000));
  return {
    subscribers: subs,
    instaFollowers: Math.round(subs * 0.85),
  };
}

function buildFallbackTrendingVideos(
  state: ArkState,
  phone: ShowbizPhoneState,
): ShowbizTrendingItem[] {
  const mc = getShowbizMcProfile(state);
  const clockLabel = getStoryClockCompactLabel(state);
  const now = Date.now();
  const fame = evaluateMainShowbizFame(state, phone);
  const protectedMainKeys = buildShowbizProtectedMainKeys(state);
  const extraWorkTitleKeys = buildShowbizWorkTitleKeys(phone);
  const prevMap = new Map(
    (phone.trendingVideos || []).map((v) => [normalizeCharacterKey(v.title), v.rank]),
  );
  const items: ShowbizTrendingItem[] = [];

  // Chỉ đưa sản phẩm của Main lên Top Trending khi thực sự đủ fame hoặc đạt ngưỡng viral thực tế
  const eligibleReleases = (phone.musicReleases || [])
    .filter((rel) => fame.canEnterTopTrending || rel.viewsCount >= 65_000)
    .sort((a, b) => b.viewsCount - a.viewsCount)
    .slice(0, fame.tier === 'superstar' || fame.tier === 'star' ? 2 : 1);

  for (const rel of eligibleReleases) {
    const title = `${rel.artistName} — "${rel.title}" (${rel.releaseType.toUpperCase()} Official)`;
    const viewsCount = Math.max(rel.viewsCount, 0);
    const likesCount = Math.max(rel.likesCount, 0);
    items.push({
      id: `sb_tr_rel_${rel.id}`,
      rank: items.length + 1,
      prevRank: prevMap.get(normalizeCharacterKey(title)),
      title,
      channelName: rel.artistName,
      channelHandle: rel.artistHandle,
      verified: fame.youtubeSubscribers >= 100_000 || fame.instaFollowers >= 250_000,
      channelSubscribers: fame.youtubeSubscribers,
      channelInstaFollowers: fame.instaFollowers,
      category: rel.releaseType === 'live' ? 'stage' : 'music',
      viewsCount,
      likesCount,
      commentsCount: Math.max(rel.comments.length, Math.round(likesCount * 0.08)),
      durationLabel: rel.releaseType === 'mv' ? '3:48' : rel.releaseType === 'demo' ? '2:14' : '3:26',
      publishedLabel: rel.storyTimeLabel || clockLabel,
      summary:
        rel.description.slice(0, 180) ||
        `Bản phát hành ${rel.genre} của ${rel.artistName} đang nhận phản hồi tốt từ khán giả.`,
      storyReason:
        rel.fanBuzzSummary ||
        `Đạt ${formatCompactMediaCount(viewsCount)} lượt xem thực tế (${fame.tierLabel}).`,
      isMcRelated: true,
      releaseId: rel.id,
      thumbnailData: rel.coverAvatarData || mc.avatarData,
      accentGradient: TRENDING_GRADIENTS[0],
      updatedAt: now,
    });
  }

  // Kéo các bài đăng MXH thực sự có tương tác cao (bỏ qua bài rác & không bơm ảo bài ít tim của Main)
  const hotPosts = [...(phone.posts || [])]
    .filter((post) => {
      if (post.isMc && !fame.canEnterTopTrending && post.likes < 8_000) return false;
      if (
        !post.isMc &&
        isJunkShowbizSocialAuthor(post.authorName, post.authorHandle, {
          protectedMainKeys,
          extraWorkTitleKeys,
          allowMediaOrFanAccount: true,
        })
      ) {
        return false;
      }
      return post.likes >= 350 || Boolean(post.isDrama);
    })
    .sort((a, b) => b.likes + (b.comments?.length || 0) * 15 - (a.likes + (a.comments?.length || 0) * 15))
    .slice(0, 2);

  for (const post of hotPosts) {
    const snippet = post.content.replace(/\s+/g, ' ').trim().slice(0, 68);
    const title = post.isDrama
      ? `[NÓNG] Dư luận bàn tán quanh bài đăng của ${post.authorName}: "${snippet}..."`
      : `Phản ứng CĐM trước động thái mới của ${post.authorName}`;
    const channelName = post.isDrama ? 'Showbiz Radar 24h' : `${post.authorName} FanCam`;
    const audience = resolveChannelAudienceStats(channelName, phone, mc, fame);
    const estViews = Math.max(28_000, post.likes * 14 + 22_000);
    items.push({
      id: `sb_tr_post_${post.id}`,
      rank: items.length + 1,
      prevRank: prevMap.get(normalizeCharacterKey(title)),
      title,
      channelName,
      channelHandle: post.isDrama ? '@showbizradar24h' : makeShowbizHandle(post.authorName),
      verified: true,
      channelSubscribers: audience.subscribers,
      channelInstaFollowers: post.authorFollowers || audience.instaFollowers,
      category: post.isDrama ? 'drama' : 'vlog',
      viewsCount: estViews,
      likesCount: Math.max(1_800, Math.round(estViews * 0.08)),
      commentsCount: Math.max(180, (post.comments?.length || 3) * 85),
      durationLabel: post.isDrama ? '8:16' : '5:04',
      publishedLabel: clockLabel,
      summary: post.content.slice(0, 200),
      storyReason: post.isDrama
        ? 'Chủ đề đang được cộng đồng mạng bàn luận nhiều trên bảng tin trong game.'
        : `Tương tác tăng đều sau bài đăng của ${post.authorName}.`,
      isMcRelated: post.isMc || post.content.toLowerCase().includes(mc.name.toLowerCase()),
      thumbnailData: post.imageData || post.authorAvatarData,
      accentGradient: TRENDING_GRADIENTS[items.length % TRENDING_GRADIENTS.length],
      updatedAt: now,
    });
  }

  // Các kênh ngôi sao / nghệ sĩ lớn có sẵn trong save hoặc thị trường giải trí thực tế (không ép tên Main vào nếu chưa đủ fame)
  const cleanContacts = (phone.contacts || []).filter(
    (c) =>
      c.contactChannel !== 'fan' &&
      c.contactChannel !== 'stranger' &&
      !isShowbizStrictNonRealPersonName(c.name, {
        protectedKeys: protectedMainKeys,
        extraWorkTitleKeys,
      }),
  );
  const topContacts = [...cleanContacts]
    .sort((a, b) => (b.followers || 0) - (a.followers || 0))
    .slice(0, 3);

  const marketVideos: Array<{
    title: string;
    channelName: string;
    channelHandle: string;
    category: ShowbizTrendingCategory;
    duration: string;
    views: number;
    subs: number;
    insta: number;
    summary: string;
    reason: string;
    hint: string;
  }> = [
    ...(topContacts[0]
      ? [
          {
            title: `[LIVE STAGE 4K] ${topContacts[0].name} bùng nổ sân khấu đêm nhạc Showcase`,
            channelName: topContacts[0].name,
            channelHandle: topContacts[0].handle,
            category: 'stage' as const,
            duration: '4:19',
            views: Math.max(185_000, Math.round((topContacts[0].followers || 600_000) * 0.14)),
            subs: Math.max(85_000, Math.round((topContacts[0].followers || 600_000) * 0.38)),
            insta: topContacts[0].followers || 600_000,
            summary: `Màn trình diễn live band của ${topContacts[0].name} thu hút lượng lớn người xem ngay sau đêm diễn.`,
            reason: `Fancam của ${topContacts[0].name} đang leo top nhờ độ phủ sóng sẵn có trong giới.`,
            hint: topContacts[0].name,
          },
        ]
      : []),
    ...(topContacts[1]
      ? [
          {
            title: `Phỏng vấn độc quyền ${topContacts[1].name}: Dự án âm nhạc & lịch trình quý tới`,
            channelName: 'Vibe Interview',
            channelHandle: '@vibeinterview',
            category: 'interview' as const,
            duration: '14:25',
            views: Math.max(142_000, Math.round((topContacts[1].followers || 450_000) * 0.11)),
            subs: 1_850_000,
            insta: 920_000,
            summary: `${topContacts[1].name} chia sẻ về kế hoạch phát hành sản phẩm và góc nhìn về thị trường giải trí hiện nay.`,
            reason: 'Đoạn trích phỏng vấn đang được các trang tin giải trí dẫn lại.',
            hint: topContacts[1].name,
          },
        ]
      : []),
    {
      title: `BLACKPINK — World Tour Encore Stage Highlight (4K Official Recap)`,
      channelName: 'BLACKPINK Official',
      channelHandle: '@blackpink',
      category: 'stage',
      duration: '5:12',
      views: 3_420_000,
      subs: 164_000_000,
      insta: 58_400_000,
      summary: 'Tổng hợp những khoảnh khắc bùng nổ nhất đêm diễn encore quy tụ hàng chục nghìn khán giả.',
      reason: 'Kênh toàn cầu duy trì lượng người xem khổng lồ ngay khi lên sóng.',
      hint: 'BLACKPINK',
    },
    {
      title: `Sơn Tùng M-TP — Behind The Scenes Studio Session (Official Vlog)`,
      channelName: 'Sơn Tùng M-TP Official',
      channelHandle: '@sontungmtp',
      category: 'vlog',
      duration: '12:08',
      views: 1_280_000,
      subs: 16_500_000,
      insta: 7_900_000,
      summary: 'Hậu trường thu âm và thử nghiệm hòa âm mới cùng ekip sản xuất trong phòng thu riêng.',
      reason: 'Lượng người đăng ký lớn giúp video nhanh chóng đứng top thịnh hành âm nhạc.',
      hint: 'Sơn Tùng',
    },
    {
      title: `HIEUTHUHAI & Tổ Đội — Hậu trường tập nhảy trước đêm diễn cuối tuần`,
      channelName: 'HIEUTHUHAI',
      channelHandle: '@hieuthuhai',
      category: 'variety',
      duration: '16:34',
      views: 645_000,
      subs: 1_350_000,
      insta: 2_600_000,
      summary: 'Không khí tập luyện vui nhộn xen lẫn áp lực chạy nước rút của ekip trước giờ G.',
      reason: 'Tương tác đều từ cộng đồng fan nhạc trẻ trong khung giờ tối.',
      hint: 'HIEUTHUHAI',
    },
    {
      title: `Phân tích xu hướng R&B / Pop & cơ hội cho nghệ sĩ Indie thế hệ mới`,
      channelName: 'SoundCheck Studio',
      channelHandle: '@soundcheckstudio',
      category: 'music',
      duration: '18:05',
      views: 218_000,
      subs: 485_000,
      insta: 190_000,
      summary: 'Các nhà sản xuất bàn luận về cách nghệ sĩ mới xây dựng tệp người nghe thật từ những bản demo đầu tiên.',
      reason: 'Chủ đề được cộng đồng yêu nhạc và các producer trẻ thảo luận sôi nổi.',
      hint: '',
    },
  ];

  for (const mv of marketVideos) {
    if (items.length >= 6) break;
    items.push({
      id: `sb_tr_mkt_${items.length}_${now}`,
      rank: items.length + 1,
      prevRank: prevMap.get(normalizeCharacterKey(mv.title)),
      title: mv.title,
      channelName: mv.channelName,
      channelHandle: mv.channelHandle,
      verified: true,
      channelSubscribers: mv.subs,
      channelInstaFollowers: mv.insta,
      category: mv.category,
      viewsCount: mv.views,
      likesCount: Math.round(mv.views * 0.085),
      commentsCount: Math.round(mv.views * 0.0065),
      durationLabel: mv.duration,
      publishedLabel: clockLabel,
      summary: mv.summary,
      storyReason: mv.reason,
      isMcRelated: false,
      thumbnailData: resolveBestThumbnailFromSave(state, phone, [mv.hint, mv.channelName]),
      accentGradient: TRENDING_GRADIENTS[items.length % TRENDING_GRADIENTS.length],
      updatedAt: now,
    });
  }

  return items
    .sort((a, b) => b.viewsCount - a.viewsCount)
    .map((it, idx) => ({ ...it, rank: idx + 1 }));
}

export async function refreshShowbizTrendingWithAi(
  state: ArkState,
  phone: ShowbizPhoneState,
): Promise<{ ok: boolean; items: ShowbizTrendingItem[]; usedAi: boolean; note: string }> {
  const runtime = resolveShowbizPhoneRuntimeSummary(state.config);
  const mc = getShowbizMcProfile(state);
  const clockLabel = getStoryClockCompactLabel(state);
  const now = Date.now();
  const fame = evaluateMainShowbizFame(state, phone);
  const protectedMainKeys = buildShowbizProtectedMainKeys(state);
  const extraWorkTitleKeys = buildShowbizWorkTitleKeys(phone);
  const prevRanks = new Map(
    (phone.trendingVideos || []).map((v) => [normalizeCharacterKey(v.title), v.rank]),
  );

  if (!runtime.isReady) {
    const fallback = buildFallbackTrendingVideos(state, phone);
    return {
      ok: true,
      items: fallback,
      usedAi: false,
      note: 'Đã cập nhật Top Trending bám sát fame & diễn biến thực tế trong save.',
    };
  }

  try {
    const effectiveState = buildShowbizPhoneEffectiveState(state);
    const context = buildCompactStoryContext(state, phone);
    const prompt = [
      `Dựa trên ngữ cảnh hiện tại trong game, hãy tạo bảng TOP TRENDING (6–8 video/MV/sự kiện hot nhất theo thời gian thực lúc ${clockLabel}) trên nền tảng Video & Âm nhạc kiểu YouTube.`,
      `QUY TẮC BẮT BUỘC VỀ FAME & CHỈ SỐ THỰC TẾ:`,
      `- Hiện trạng độ nổi tiếng của Main (${mc.name} / ${mc.handle}): ${fame.tierLabel} — YouTube ${formatCompactMediaCount(fame.youtubeSubscribers)} sub · Instagram ${formatCompactMediaCount(fame.instaFollowers)} follow.`,
      fame.canEnterTopTrending
        ? `- Main đã có nền tảng độ phủ sóng nhất định (${fame.tierLabel}), có thể xuất hiện ở thứ hạng hợp lý (tối đa khoảng #${fame.maxMainTrendingRank} trở xuống trừ khi là siêu sao/hit lớn thực sự trong truyện). View và tim PHẢI tương xứng với lượt sub/follow thật, KHÔNG bơm khống.`
        : `- Main HIỆN CHƯA ĐỦ FAME / ĐỘ VIRAL để lọt Top Trending thị trường! TUYỆT ĐỐI KHÔNG ép bài nhạc hay video của Main lên Top Trending và KHÔNG bơm view/tim ảo. Toàn bộ Top Trending phải là các ngôi sao lớn, nghệ sĩ có danh tiếng thực trong save và thị trường giải trí hiện đại.`,
      `- Kênh đăng tải PHẢI là tên nghệ sĩ/nhân vật/kênh truyền thông hiện đại thật; TUYỆT ĐỐI KHÔNG dùng tên nhân vật anime/hư cấu (Naruto...), tên thứ ngày ("Chủ nhật"...), tên sân vận động hay công cụ kỹ thuật ("Colab", "AI Studio").`,
      `- Toàn bộ tiếng Việt tự nhiên, chân thực như YouTube Trending Showbiz.`,
      `- Chỉ trả về JSON thuần theo cấu trúc:`,
      `{"items":[{"rank":1,"title":"...","channelName":"...","channelHandle":"@...","channelSubscribers":16500000,"channelInstaFollowers":7900000,"verified":true,"category":"music|drama|stage|variety|vlog|interview","viewsCount":450000,"likesCount":42000,"commentsCount":3800,"durationLabel":"3:45","publishedLabel":"Vừa lên sóng · ${clockLabel}","summary":"1-2 câu mô tả video","storyReason":"Lý do lọt Top Trending bám sát fame & diễn biến thực tế","isMcRelated":false,"relatedCharacter":"tên nhân vật chính của video"}]}`,
      ``,
      context,
    ].join('\n');

    const res = await callAiJsonOrTextDetailed(effectiveState, prompt, {
      systemPrompt: `Bạn là hệ thống thuật toán YouTube Trending thực tế trong thế giới giải trí hiện đại. Luôn bám sát fame thật, lượng sub/follower và diễn biến thực tế lúc ${clockLabel}, không bơm view ảo. ${SHOWBIZ_BOUNDARY_RULE}`,
      taskSlot: 'showbizPhone',
      timeoutMs: 45000,
      maxTokens: 1700,
      logPrefix: '[ShowbizVideo:Trending]',
    });

    if (!res.ok || !res.text) {
      const fallback = buildFallbackTrendingVideos(state, phone);
      return {
        ok: true,
        items: fallback,
        usedAi: false,
        note: `Đã cập nhật Top Trending cục bộ (${res.errorMessage || 'AI không phản hồi'}).`,
      };
    }

    const parsed = tryParseJsonPayload<{ items?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(res.text);
    const rawList = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.items)
        ? parsed.items
        : [];

    if (!rawList.length) {
      const fallback = buildFallbackTrendingVideos(state, phone);
      return {
        ok: true,
        items: fallback,
        usedAi: false,
        note: 'Đã cập nhật Top Trending từ dữ liệu save hiện tại.',
      };
    }

    const validCats = new Set<ShowbizTrendingCategory>([
      'music',
      'drama',
      'stage',
      'variety',
      'vlog',
      'interview',
    ]);

    const items: ShowbizTrendingItem[] = rawList
      .map((raw, idx): ShowbizTrendingItem | null => {
        const title = typeof raw.title === 'string' ? raw.title.trim().slice(0, 140) : '';
        if (!title) return null;
        const channelName =
          typeof raw.channelName === 'string' && raw.channelName.trim()
            ? raw.channelName.trim().slice(0, 64)
            : 'Showbiz Official';

        // Chặn kênh tên rác (anime, ngày thứ, công cụ kỹ thuật, sân vận động, tu tiên)
        if (
          isShowbizStrictNonRealPersonName(channelName, {
            protectedKeys: protectedMainKeys,
            extraWorkTitleKeys,
            allowMediaOrFanAccount: true,
          })
        ) {
          return null;
        }

        const catRaw = String(raw.category || 'music').trim().toLowerCase() as ShowbizTrendingCategory;
        const category: ShowbizTrendingCategory = validCats.has(catRaw) ? catRaw : 'music';
        const relatedHint = typeof raw.relatedCharacter === 'string' ? raw.relatedCharacter : '';

        const matchedRelease = (phone.musicReleases || []).find((r) => {
          const rKey = normalizeCharacterKey(r.title);
          return rKey.length >= 2 && normalizeCharacterKey(title).includes(rKey);
        });

        const lowerTitle = title.toLowerCase();
        const lowerChannel = channelName.toLowerCase();
        const mentionsMc =
          Boolean(raw.isMcRelated || matchedRelease) ||
          (mc.name.length >= 2 &&
            (lowerTitle.includes(mc.name.toLowerCase()) ||
              lowerChannel.includes(mc.name.toLowerCase()))) ||
          (mc.realName.length >= 2 &&
            (lowerTitle.includes(mc.realName.toLowerCase()) ||
              lowerChannel.includes(mc.realName.toLowerCase())));

        // Nếu Main chưa đủ fame/viral thực tế, chặn AI tự ý nhét video của Main lên Top Trending
        if (
          mentionsMc &&
          !fame.canEnterTopTrending &&
          (!matchedRelease || matchedRelease.viewsCount < 65_000)
        ) {
          return null;
        }

        const fallbackAudience = resolveChannelAudienceStats(
          channelName,
          phone,
          mc,
          fame,
        );
        const channelSubscribers = mentionsMc && lowerChannel.includes(mc.name.toLowerCase())
          ? fame.youtubeSubscribers
          : typeof raw.channelSubscribers === 'number' &&
              Number.isFinite(raw.channelSubscribers) &&
              raw.channelSubscribers > 0
            ? Math.round(raw.channelSubscribers)
            : fallbackAudience.subscribers;
        const channelInstaFollowers = mentionsMc && lowerChannel.includes(mc.name.toLowerCase())
          ? fame.instaFollowers
          : typeof raw.channelInstaFollowers === 'number' &&
              Number.isFinite(raw.channelInstaFollowers) &&
              raw.channelInstaFollowers > 0
            ? Math.round(raw.channelInstaFollowers)
            : fallbackAudience.instaFollowers;

        let viewsCount =
          typeof raw.viewsCount === 'number' && Number.isFinite(raw.viewsCount)
            ? Math.max(800, Math.round(raw.viewsCount))
            : Math.round(480_000 / (idx + 1) + 45_000);
        if (matchedRelease) {
          viewsCount = Math.min(
            Math.max(matchedRelease.viewsCount, Math.round(fame.hardViewsCapPerWave * 1.15)),
            viewsCount,
          );
        } else if (mentionsMc) {
          viewsCount = Math.min(viewsCount, Math.round(fame.hardViewsCapPerWave * 1.4));
        }

        const likesCount =
          typeof raw.likesCount === 'number' && Number.isFinite(raw.likesCount)
            ? Math.min(Math.round(viewsCount * 0.25), Math.max(80, Math.round(raw.likesCount)))
            : Math.max(80, Math.round(viewsCount * 0.085));
        const commentsCount =
          typeof raw.commentsCount === 'number' && Number.isFinite(raw.commentsCount)
            ? Math.min(Math.round(likesCount * 0.4), Math.max(12, Math.round(raw.commentsCount)))
            : Math.max(12, Math.round(likesCount * 0.08));

        const thumbnailData =
          matchedRelease?.coverAvatarData ||
          resolveBestThumbnailFromSave(state, phone, [relatedHint, channelName, title]);

        return {
          id: `sb_tr_ai_${now}_${idx}`,
          rank: idx + 1,
          prevRank: prevRanks.get(normalizeCharacterKey(title)),
          title,
          channelName,
          channelHandle:
            typeof raw.channelHandle === 'string' && raw.channelHandle.trim()
              ? raw.channelHandle.trim().startsWith('@')
                ? raw.channelHandle.trim().slice(0, 36)
                : `@${raw.channelHandle.trim().slice(0, 35)}`
              : makeShowbizHandle(channelName, idx + 1),
          verified: raw.verified !== false && channelSubscribers >= 100_000,
          channelSubscribers,
          channelInstaFollowers,
          category,
          viewsCount,
          likesCount,
          commentsCount,
          durationLabel:
            typeof raw.durationLabel === 'string' && raw.durationLabel.trim()
              ? raw.durationLabel.trim().slice(0, 14)
              : category === 'music'
                ? '3:42'
                : '9:18',
          publishedLabel:
            typeof raw.publishedLabel === 'string' && raw.publishedLabel.trim()
              ? raw.publishedLabel.trim().slice(0, 48)
              : clockLabel,
          summary:
            typeof raw.summary === 'string' && raw.summary.trim()
              ? raw.summary.trim().slice(0, 240)
              : '',
          storyReason:
            typeof raw.storyReason === 'string' && raw.storyReason.trim()
              ? raw.storyReason.trim().slice(0, 180)
              : `Đang thịnh hành lúc ${clockLabel}.`,
          isMcRelated: mentionsMc,
          ...(matchedRelease ? { releaseId: matchedRelease.id } : {}),
          ...(thumbnailData ? { thumbnailData } : {}),
          accentGradient: TRENDING_GRADIENTS[idx % TRENDING_GRADIENTS.length],
          updatedAt: now,
        };
      })
      .filter((x): x is ShowbizTrendingItem => Boolean(x))
      .sort((a, b) => b.viewsCount - a.viewsCount)
      .slice(0, 10)
      .map((it, idx) => ({ ...it, rank: idx + 1 }));

    const finalItems = items.length >= 3 ? items : buildFallbackTrendingVideos(state, phone);

    return {
      ok: true,
      items: finalItems,
      usedAi: items.length >= 3,
      note: `Đã làm mới Top Trending theo fame & diễn biến thực tế (${clockLabel}).`,
    };
  } catch {
    const fallback = buildFallbackTrendingVideos(state, phone);
    return {
      ok: true,
      items: fallback,
      usedAi: false,
      note: 'Đã cập nhật Top Trending từ dữ liệu hiện tại trong save.',
    };
  }
}

function buildFallbackMusicComments(
  state: ArkState,
  phone: ShowbizPhoneState,
  release: ShowbizMusicRelease,
  isInitialUpload: boolean,
): {
  comments: ShowbizMusicComment[];
  deltaViews: number;
  deltaLikes: number;
  deltaShares: number;
  deltaYoutubeSubs: number;
  deltaInstaFollowers: number;
  trendingRank?: number;
  buzzSummary: string;
} {
  const clockLabel = getStoryClockCompactLabel(state);
  const now = Date.now();
  const fame = evaluateMainShowbizFame(state, phone);
  const seed = stableSeedFromText(`${release.id}_${release.viewsCount}_${isInitialUpload}`);
  const ratio = (seed % 100) / 100;
  const [minV, maxV] = isInitialUpload ? fame.initialViewsRange : fame.refreshViewsRange;
  const deltaViews = Math.max(120, Math.round(minV + (maxV - minV) * (0.25 + ratio * 0.65)));
  const deltaLikes = Math.max(14, Math.round(deltaViews * fame.likeRate));
  const deltaShares = Math.max(2, Math.round(deltaViews * fame.shareRate));
  const deltaYoutubeSubs = Math.max(4, Math.round(deltaViews * fame.subConversionRate));
  const deltaInstaFollowers = Math.max(6, Math.round(deltaViews * fame.instaConversionRate));
  const totalAfter = release.viewsCount + deltaViews;

  const isLowFame = fame.tier === 'unknown' || fame.tier === 'rookie';
  const commentLikeScale = isLowFame ? 0.04 : fame.tier === 'rising' ? 0.25 : 1;

  const protectedMainKeys = buildShowbizProtectedMainKeys(state);
  const extraWorkTitleKeys = buildShowbizWorkTitleKeys(phone);
  const knownNpc = (phone.contacts || []).find(
    (c) =>
      c.contactChannel !== 'fan' &&
      c.contactChannel !== 'stranger' &&
      !isShowbizStrictNonRealPersonName(c.name, {
        protectedKeys: protectedMainKeys,
        extraWorkTitleKeys,
      }),
  );

  const comments: ShowbizMusicComment[] = [
    {
      id: `sb_mc_${now}_1`,
      authorName: isLowFame ? 'Thính Giả Đêm Muộn' : 'Mây Đu Idol 24/7',
      authorHandle: isLowFame ? '@thinhgiademmuon' : '@mayduidol',
      tone: isLowFame ? 'fan' : 'stan',
      badgeLabel: isLowFame ? 'Người nghe mới' : 'Fan cứng',
      text: isLowFame
        ? `Tình cờ thuật toán đề xuất "${release.title}" của ${release.artistName}, nghe thử vài giây đầu mà bất ngờ vì màu ${release.genre} khá cuốn. Bấm sub ủng hộ kênh mới!`
        : isInitialUpload
          ? `Cắm tai nghe ngay giây đầu tiên!! "${release.title}" của ${release.artistName} đúng kiểu ${release.genre} gây nghiện, đoạn điệp khúc nghe nổi da gà thật sự!`
          : `Quay lại nghe "${release.title}" lần thứ 15 rồi mà vẫn chưa chán! Chất nhạc lần này của ${release.artistName} quá ổn áp.`,
      likes: Math.max(4, Math.round((isInitialUpload ? 840 : 1620) * commentLikeScale)),
      createdAt: now - 4000,
      storyTimeLabel: clockLabel,
    },
    {
      id: `sb_mc_${now}_2`,
      authorName: 'Khách Qua Đường Nghe Nhạc',
      authorHandle: '@passerby_ears',
      tone: 'netizen',
      badgeLabel: 'CĐM',
      text: isLowFame
        ? `Chưa nghe tên ${release.artistName} bao giờ nhưng bài "${release.title}" phối khí khá sạch và dễ nghe. Mong kênh ra thêm bài đều tay.`
        : `Không phải fan nhưng thấy mọi người share "${release.title}" nên bấm nghe thử. Công nhận màu nhạc của ${release.artistName} lần này có gu.`,
      likes: Math.max(2, Math.round((isInitialUpload ? 520 : 1120) * commentLikeScale)),
      createdAt: now - 3000,
      storyTimeLabel: clockLabel,
    },
    {
      id: `sb_mc_${now}_3`,
      authorName: 'Góc Soi Beat',
      authorHandle: '@soibeat_vn',
      tone: 'hater',
      badgeLabel: isLowFame ? 'Góp ý thẳng' : 'Anti-fan',
      text: isLowFame
        ? `Đoạn verse đầu nghe ổn nhưng cao trào điệp khúc vẫn còn hơi an toàn, cần thêm điểm nhấn nếu muốn bứt ra khỏi tệp người nghe nhỏ.`
        : `Nghe cũng tạm ổn thôi chứ làm gì tới mức "siêu phẩm", để xem giữ nhiệt được bao lâu.`,
      likes: Math.max(1, Math.round((isInitialUpload ? 140 : 280) * commentLikeScale)),
      createdAt: now - 2000,
      storyTimeLabel: clockLabel,
    },
    {
      id: `sb_mc_${now}_4`,
      authorName: 'Minh Khoa Mixing',
      authorHandle: '@khoa_mixmaster',
      tone: 'critic',
      badgeLabel: 'Producer',
      text: `Phần phối khí ${release.genre} xử lý vocal gọn, nhịp chuyển đoạn mượt. Nếu ${release.artistName} giữ phong độ này vài sản phẩm nữa sẽ kéo tệp sub tự nhiên rất tốt.`,
      likes: Math.max(3, Math.round((isInitialUpload ? 420 : 880) * commentLikeScale)),
      createdAt: now - 1000,
      storyTimeLabel: clockLabel,
    },
  ];

  if (knownNpc) {
    comments.push({
      id: `sb_mc_${now}_5`,
      authorName: knownNpc.name,
      authorHandle: knownNpc.handle,
      tone: 'npc',
      badgeLabel: knownNpc.role || 'Quen biết',
      text: `Chúc mừng ra mắt "${release.title}" nhé ${release.artistName}! Nghe xong là nhớ ngay không khí hôm trước luôn.`,
      likes: Math.max(6, Math.round((isInitialUpload ? 1400 : 2600) * commentLikeScale)),
      createdAt: now,
      storyTimeLabel: clockLabel,
    });
  }

  const earnedTrendingRank =
    fame.canEnterTopTrending || totalAfter >= 65_000
      ? Math.max(
          fame.maxMainTrendingRank,
          Math.min(20, release.trendingRank ? release.trendingRank - 1 : fame.maxMainTrendingRank + 3),
        )
      : undefined;

  return {
    comments,
    deltaViews,
    deltaLikes,
    deltaShares,
    deltaYoutubeSubs,
    deltaInstaFollowers,
    trendingRank: earnedTrendingRank,
    buzzSummary: isLowFame
      ? `Phản hồi ban đầu tích cực từ nhóm khán giả mới lúc ${clockLabel} (+${formatCompactMediaCount(deltaViews)} view, +${formatCompactMediaCount(deltaYoutubeSubs)} sub YT).`
      : `Lượng tương tác tăng trưởng tự nhiên lúc ${clockLabel}: +${formatCompactMediaCount(deltaViews)} lượt xem, +${formatCompactMediaCount(deltaYoutubeSubs)} sub YT.`,
  };
}

export async function generateMusicFanReactionsWithAi(
  state: ArkState,
  phone: ShowbizPhoneState,
  release: ShowbizMusicRelease,
  options?: { isInitialUpload?: boolean },
): Promise<{
  ok: boolean;
  newComments: ShowbizMusicComment[];
  deltaViews: number;
  deltaLikes: number;
  deltaShares: number;
  deltaYoutubeSubs: number;
  deltaInstaFollowers: number;
  trendingRank?: number;
  fanBuzzSummary: string;
  usedAi: boolean;
}> {
  const isInitialUpload = Boolean(options?.isInitialUpload);
  const runtime = resolveShowbizPhoneRuntimeSummary(state.config);
  const clockLabel = getStoryClockCompactLabel(state);
  const now = Date.now();
  const fame = evaluateMainShowbizFame(state, phone);
  const protectedMainKeys = buildShowbizProtectedMainKeys(state);
  const extraWorkTitleKeys = buildShowbizWorkTitleKeys(phone);

  if (!runtime.isReady) {
    const fb = buildFallbackMusicComments(state, phone, release, isInitialUpload);
    return {
      ok: true,
      newComments: fb.comments,
      deltaViews: fb.deltaViews,
      deltaLikes: fb.deltaLikes,
      deltaShares: fb.deltaShares,
      deltaYoutubeSubs: fb.deltaYoutubeSubs,
      deltaInstaFollowers: fb.deltaInstaFollowers,
      trendingRank: fb.trendingRank,
      fanBuzzSummary: fb.buzzSummary,
      usedAi: false,
    };
  }

  try {
    const effectiveState = buildShowbizPhoneEffectiveState(state);
    const context = buildCompactStoryContext(state, phone);
    const existingPreview = (release.comments || [])
      .slice(0, 6)
      .map((c) => `- ${c.authorName} [${c.tone}]: ${c.text}`)
      .join('\n');
    const [minV, maxV] = isInitialUpload ? fame.initialViewsRange : fame.refreshViewsRange;

    const prompt = [
      `Nghệ sĩ ${release.artistName} (${release.artistHandle}) vừa ${isInitialUpload ? 'UPLOAD MỚI' : 'CẬP NHẬT TƯƠNG TÁC THỜI GIAN THỰC CHO'} sản phẩm âm nhạc sau:`,
      `- Tên bài: "${release.title}" (${release.releaseType.toUpperCase()})`,
      `- Thể loại / Phong cách: ${release.genre}`,
      `- Mô tả / Lời / Concept: ${release.description || '(không ghi thêm)'}`,
      `- Fame thực tế của chủ kênh: ${fame.tierLabel} (${formatCompactMediaCount(fame.youtubeSubscribers)} sub YouTube · ${formatCompactMediaCount(fame.instaFollowers)} follow Insta)`,
      `- Chỉ số bài hiện tại: ${release.viewsCount} lượt xem · ${release.likesCount} tim · ${release.sharesCount} chia sẻ`,
      `- Khoảng tăng lượt xem hợp lý cho đợt này: khoảng ${minV.toLocaleString('en-US')} đến ${maxV.toLocaleString('en-US')} lượt xem (TUYỆT ĐỐI KHÔNG bơm view/tim ảo vượt xa tầm fame hiện tại; nếu chủ kênh còn mới thì đặt "trendingRank": null).`,
      existingPreview ? `Bình luận trước đó (không lặp lại nguyên văn):\n${existingPreview}` : '',
      ``,
      `Hãy tạo 5–6 bình luận thời gian thực chân thực đúng tầm fame của kênh (nếu là kênh mới thì khán giả qua đường, người nghe indie, góp ý chuyên môn và 1 NPC quen biết; nếu đã nổi tiếng thì thêm stan/fan cứng, anti-fan).`,
      `TUYỆT ĐỐI KHÔNG dùng tên rác (ngày thứ như "Chủ nhật", nhân vật anime như "Naruto", sân vận động hay công cụ như "Colab", "AI Studio") làm tên người bình luận.`,
      `Chỉ trả về JSON thuần theo đúng cấu trúc:`,
      `{"deltaViews":${Math.round((minV + maxV) / 2)},"deltaLikes":${Math.round(((minV + maxV) / 2) * fame.likeRate)},"deltaShares":${Math.round(((minV + maxV) / 2) * fame.shareRate)},"trendingRank":${fame.canEnterTopTrending ? Math.max(fame.maxMainTrendingRank, 5) : 'null'},"fanBuzzSummary":"Tóm tắt 1 câu ngắn phản ứng cộng đồng mạng hiện tại","comments":[{"authorName":"...","authorHandle":"@...","tone":"stan|fan|netizen|hater|critic|npc","badgeLabel":"Người nghe|Fan cứng|CĐM|Anti-fan|Producer|Đồng nghiệp","text":"Nội dung bình luận tự nhiên","likes":42}]}`,
      ``,
      context,
    ]
      .filter(Boolean)
      .join('\n');

    const res = await callAiJsonOrTextDetailed(effectiveState, prompt, {
      systemPrompt: `Bạn là hệ thống mô phỏng phản ứng khán giả & bình luận YouTube/âm nhạc chân thực theo đúng tầm danh tiếng thật trong save. Không bơm view ảo. ${SHOWBIZ_BOUNDARY_RULE}`,
      taskSlot: 'showbizPhone',
      timeoutMs: 45000,
      maxTokens: 1500,
      logPrefix: '[ShowbizMusic:FanReactions]',
    });

    if (!res.ok || !res.text) {
      const fb = buildFallbackMusicComments(state, phone, release, isInitialUpload);
      return {
        ok: true,
        newComments: fb.comments,
        deltaViews: fb.deltaViews,
        deltaLikes: fb.deltaLikes,
        deltaShares: fb.deltaShares,
        deltaYoutubeSubs: fb.deltaYoutubeSubs,
        deltaInstaFollowers: fb.deltaInstaFollowers,
        trendingRank: fb.trendingRank,
        fanBuzzSummary: fb.buzzSummary,
        usedAi: false,
      };
    }

    const parsed = tryParseJsonPayload<{
      deltaViews?: number;
      deltaLikes?: number;
      deltaShares?: number;
      trendingRank?: number | null;
      fanBuzzSummary?: string;
      comments?: Array<Record<string, unknown>>;
    }>(res.text);

    const validTones = new Set<ShowbizFanCommentTone>([
      'fan',
      'stan',
      'netizen',
      'hater',
      'critic',
      'npc',
    ]);
    const isLowFame = fame.tier === 'unknown' || fame.tier === 'rookie';
    const rawComments = Array.isArray(parsed?.comments) ? parsed.comments : [];
    const newComments: ShowbizMusicComment[] = rawComments
      .map((c, idx): ShowbizMusicComment | null => {
        const text = typeof c.text === 'string' ? c.text.trim().slice(0, 360) : '';
        if (!text) return null;
        const rawTone = String(c.tone || 'fan').trim().toLowerCase() as ShowbizFanCommentTone;
        const tone: ShowbizFanCommentTone = validTones.has(rawTone) ? rawTone : 'fan';
        const authorName =
          typeof c.authorName === 'string' && c.authorName.trim()
            ? c.authorName.trim().slice(0, 56)
            : 'Khán giả nghe nhạc';
        const authorHandle =
          typeof c.authorHandle === 'string' && c.authorHandle.trim()
            ? c.authorHandle.trim().startsWith('@')
              ? c.authorHandle.trim().slice(0, 36)
              : `@${c.authorHandle.trim().slice(0, 35)}`
            : makeShowbizHandle(authorName, idx + 1);

        if (
          isJunkShowbizSocialAuthor(authorName, authorHandle, {
            isMc: false,
            protectedMainKeys,
            extraWorkTitleKeys,
            allowMediaOrFanAccount: tone !== 'npc',
          })
        ) {
          return null;
        }

        const maxCommentLikes = isLowFame ? 180 : fame.tier === 'rising' ? 2_200 : 35_000;
        const rawLikes =
          typeof c.likes === 'number' && Number.isFinite(c.likes)
            ? Math.max(1, Math.round(c.likes))
            : Math.max(2, Math.round((isLowFame ? 38 : 640) / (idx + 1)));

        return {
          id: `sb_mc_ai_${now}_${idx}`,
          authorName,
          authorHandle,
          tone,
          badgeLabel:
            typeof c.badgeLabel === 'string' && c.badgeLabel.trim()
              ? c.badgeLabel.trim().slice(0, 28)
              : undefined,
          text,
          likes: Math.min(maxCommentLikes, rawLikes),
          createdAt: now - (rawComments.length - idx) * 1000,
          storyTimeLabel: clockLabel,
        };
      })
      .filter((x): x is ShowbizMusicComment => Boolean(x))
      .slice(0, 10);

    if (!newComments.length) {
      const fb = buildFallbackMusicComments(state, phone, release, isInitialUpload);
      return {
        ok: true,
        newComments: fb.comments,
        deltaViews: fb.deltaViews,
        deltaLikes: fb.deltaLikes,
        deltaShares: fb.deltaShares,
        deltaYoutubeSubs: fb.deltaYoutubeSubs,
        deltaInstaFollowers: fb.deltaInstaFollowers,
        trendingRank: fb.trendingRank,
        fanBuzzSummary: fb.buzzSummary,
        usedAi: false,
      };
    }

    const rawDeltaViews =
      typeof parsed?.deltaViews === 'number' && Number.isFinite(parsed.deltaViews)
        ? Math.round(parsed.deltaViews)
        : Math.round((minV + maxV) / 2);
    const deltaViews = Math.max(
      Math.round(minV * 0.6),
      Math.min(fame.hardViewsCapPerWave, rawDeltaViews),
    );
    const rawDeltaLikes =
      typeof parsed?.deltaLikes === 'number' && Number.isFinite(parsed.deltaLikes)
        ? Math.round(parsed.deltaLikes)
        : Math.round(deltaViews * fame.likeRate);
    const deltaLikes = Math.max(
      Math.max(8, Math.round(deltaViews * 0.04)),
      Math.min(Math.round(deltaViews * 0.24), rawDeltaLikes),
    );
    const rawDeltaShares =
      typeof parsed?.deltaShares === 'number' && Number.isFinite(parsed.deltaShares)
        ? Math.round(parsed.deltaShares)
        : Math.round(deltaViews * fame.shareRate);
    const deltaShares = Math.max(
      Math.max(1, Math.round(deltaViews * 0.008)),
      Math.min(Math.round(deltaLikes * 0.35), rawDeltaShares),
    );

    const deltaYoutubeSubs = Math.max(
      3,
      Math.round(deltaViews * fame.subConversionRate),
    );
    const deltaInstaFollowers = Math.max(
      5,
      Math.round(deltaViews * fame.instaConversionRate),
    );
    const totalAfter = release.viewsCount + deltaViews;
    const canRankNow = fame.canEnterTopTrending || totalAfter >= 65_000;
    const parsedRank =
      typeof parsed?.trendingRank === 'number' && Number.isFinite(parsed.trendingRank)
        ? Math.max(fame.maxMainTrendingRank, Math.min(30, Math.round(parsed.trendingRank)))
        : undefined;
    const trendingRank = canRankNow ? parsedRank ?? release.trendingRank : undefined;

    return {
      ok: true,
      newComments,
      deltaViews,
      deltaLikes,
      deltaShares,
      deltaYoutubeSubs,
      deltaInstaFollowers,
      trendingRank,
      fanBuzzSummary:
        typeof parsed?.fanBuzzSummary === 'string' && parsed.fanBuzzSummary.trim()
          ? parsed.fanBuzzSummary.trim().slice(0, 190)
          : `Lượt nghe tăng thêm +${formatCompactMediaCount(deltaViews)} lúc ${clockLabel}.`,
      usedAi: true,
    };
  } catch {
    const fb = buildFallbackMusicComments(state, phone, release, isInitialUpload);
    return {
      ok: true,
      newComments: fb.comments,
      deltaViews: fb.deltaViews,
      deltaLikes: fb.deltaLikes,
      deltaShares: fb.deltaShares,
      deltaYoutubeSubs: fb.deltaYoutubeSubs,
      deltaInstaFollowers: fb.deltaInstaFollowers,
      trendingRank: fb.trendingRank,
      fanBuzzSummary: fb.buzzSummary,
      usedAi: false,
    };
  }
}

export function buildYoutubeMilestoneStoryBridgePrompt(
  sync: YoutubeLeaderboardSyncResult,
  mcName: string,
): string {
  const rankText = sync.mainRankInTop20
    ? `đang xếp hạng #${sync.mainRankInTop20}/20 trên BXH Sub YouTube`
    : `chưa lọt Top 20 BXH Sub YouTube (cần thêm khoảng ${formatCompactMediaCount(sync.subsNeededForNextRank)} sub để vượt mốc #20)`;
  const nextLine = sync.nextTargetChannel
    ? `Mục tiêu leo tháp kế tiếp: vượt qua kênh #${sync.nextTargetChannel.rank} ${sync.nextTargetChannel.name} (${formatCompactMediaCount(sync.nextTargetChannel.subscribers)} sub, còn thiếu ${formatCompactMediaCount(sync.subsNeededForNextRank)} sub).`
    : `Hiện đã vươn lên vị trí số 1 trên BXH Sub YouTube toàn bảng!`;

  return [
    `${mcName} mở ứng dụng ShowbizTube kiểm tra số liệu kênh cá nhân (${sync.mainEntry.name} ${sync.mainEntry.handle}): hiện đạt ${formatCompactMediaCount(sync.creatorStats.youtubeSubscribers)} lượt đăng ký YouTube (${sync.mainEntry.tierLabel || 'Tân binh'}) và ${formatCompactMediaCount(sync.creatorStats.instaFollowers)} lượt theo dõi Instagram, ${rankText}.`,
    nextLine,
    `Hãy đưa cột mốc phát triển kênh và lộ trình leo tháp sự nghiệp này vào mạch truyện chính một cách tự nhiên, đúng tầm danh tiếng thực tế hiện tại của ${mcName}.`,
  ].join('\n\n');
}

function buildFallbackNewsArticles(
  state: ArkState,
  phone: ShowbizPhoneState,
): ShowbizNewsArticle[] {
  const mc = getShowbizMcProfile(state);
  const clockLabel = getStoryClockCompactLabel(state);
  const now = Date.now();
  const articles: ShowbizNewsArticle[] = [];

  const latestTurn = (state.turns || []).length
    ? state.turns[state.turns.length - 1]
    : null;
  const latestSceneText = latestTurn
    ? stripStoryPlanningAndMeta(latestTurn.assistant || '').replace(/\s+/g, ' ').trim()
    : '';
  const dramaPost = (phone.posts || []).find((p) => p.isDrama) || (phone.posts || [])[0];
  const latestRelease = (phone.musicReleases || [])[0];
  const topNpc = (phone.contacts || [])[0];

  if (latestRelease) {
    articles.push({
      id: `sb_news_rel_${latestRelease.id}`,
      headline: `${latestRelease.artistName} gây sốt với "${latestRelease.title}": Phản ứng fan vượt kỳ vọng`,
      subheadline: `Ngay sau khi ra mắt bản ${latestRelease.releaseType.toUpperCase()} mang màu sắc ${latestRelease.genre}, lượng thảo luận trên MXH đã tăng vọt.`,
      category: 'music',
      sourceOutlet: 'Billboard Showbiz VN',
      authorByline: 'Ban Âm Nhạc',
      publishedLabel: clockLabel,
      readMinutes: 3,
      bodyParagraphs: [
        `Không cần chiêu trò ồn ào, "${latestRelease.title}" của ${latestRelease.artistName} (${latestRelease.artistHandle}) nhanh chóng thu về ${formatCompactMediaCount(latestRelease.viewsCount)} lượt xem cùng hàng nghìn bình luận sôi nổi ngay trong ngày phát hành.`,
        latestRelease.description || `Bản thu mang đậm dấu ấn cá nhân với cách xử lý giai điệu hiện đại, dễ chạm cảm xúc khán giả trẻ.`,
        latestRelease.fanBuzzSummary || `Nhiều người nghe đánh giá đây là bước chuyển mình đáng chú ý, mở ra khả năng công phá các bảng xếp hạng âm nhạc trong tuần tới.`,
      ],
      relatedCharacters: [latestRelease.artistName, mc.realName].filter(Boolean),
      quoteHighlight: `"Khán giả tìm thấy đúng chất riêng không lẫn vào đâu được trong từng đoạn điệp khúc của ${latestRelease.artistName}."`,
      thumbnailData: latestRelease.coverAvatarData || mc.avatarData,
      accentGradient: NEWS_GRADIENTS.music,
      viewsCount: Math.max(84_000, Math.round(latestRelease.viewsCount * 0.45)),
      isBreaking: true,
      createdAt: now,
    });
  }

  if (dramaPost) {
    articles.push({
      id: `sb_news_post_${dramaPost.id}`,
      headline: dramaPost.isDrama
        ? `CĐM dậy sóng trước động thái mới của ${dramaPost.authorName} trên MXH`
        : `Bài đăng mới của ${dramaPost.authorName} thu hút bão tương tác từ giới giải trí`,
      subheadline: dramaPost.content.slice(0, 150),
      category: dramaPost.isDrama ? 'drama' : 'industry',
      sourceOutlet: 'Dispatch Entertainment',
      authorByline: 'Phóng viên Hiện trường',
      publishedLabel: clockLabel,
      readMinutes: 4,
      bodyParagraphs: [
        `Vào thời điểm ${clockLabel}, tài khoản ${dramaPost.authorName} (${dramaPost.authorHandle}) bất ngờ đăng tải nội dung khiến cộng đồng mạng lập tức chia làm nhiều luồng tranh luận: "${dramaPost.content.slice(0, 220)}".`,
        `Chỉ trong thời gian ngắn, bài viết đã ghi nhận ${formatCompactMediaCount(dramaPost.likes)} lượt thích và ${dramaPost.comments?.length || 0} bình luận nổi bật từ cả fan lẫn các tài khoản giải trí.`,
        `Giới quan sát nhận định diễn biến này có thể kéo theo những màn đáp trả hoặc động thái bất ngờ tiếp theo từ các nhân vật liên quan.`,
      ],
      relatedCharacters: [dramaPost.authorName, mc.name].filter(Boolean),
      quoteHighlight: `"Một bài đăng tưởng như vu vơ lại đủ sức xoay chuyển toàn bộ cục diện dư luận tối nay."`,
      thumbnailData: dramaPost.imageData || dramaPost.authorAvatarData,
      accentGradient: dramaPost.isDrama ? NEWS_GRADIENTS.drama : NEWS_GRADIENTS.industry,
      viewsCount: Math.max(62_000, dramaPost.likes * 6 + 18_000),
      isBreaking: Boolean(dramaPost.isDrama),
      createdAt: now - 1000,
    });
  }

  articles.push({
    id: `sb_news_story_${now}`,
    headline: topNpc
      ? `Phỏng vấn độc quyền: ${topNpc.name} nói gì về lịch trình gần đây cùng ${mc.name}?`
      : `Tiêu điểm Showbiz: Lịch trình kín tiếng và bước đi tiếp theo của ${mc.name}`,
    subheadline: latestSceneText
      ? `${latestSceneText.slice(0, 155)}...`
      : `Giới truyền thông đồng loạt đổ dồn sự chú ý vào những chuyển động mới nhất xoay quanh ${mc.name}.`,
    category: 'interview',
    sourceOutlet: 'StarVibe Magazine',
    authorByline: 'Biên tập viên Văn hóa',
    publishedLabel: clockLabel,
    readMinutes: 5,
    bodyParagraphs: [
      `Trong buổi trò chuyện nhanh bên lề sự kiện lúc ${clockLabel}, những câu chuyện xoay quanh ${mc.name}${topNpc ? ` và ${topNpc.name}` : ''} tiếp tục trở thành tâm điểm được giới phóng viên săn đón.`,
      latestSceneText
        ? `Theo ghi nhận từ những diễn biến mới nhất: ${latestSceneText.slice(0, 320)}`
        : `Dù giữ lịch trình khá kín tiếng, mỗi lần xuất hiện của ${mc.name} đều nhanh chóng lọt top chủ đề nóng trên các diễn đàn giải trí.`,
      `PV: "Kế hoạch lớn tiếp theo trong thời gian tới là gì?" — Đại diện ekip cho biết mọi bất ngờ đang được chuẩn bị kỹ lưỡng và sẽ sớm công bố với người hâm mộ.`,
    ],
    relatedCharacters: [mc.name, topNpc?.name || ''].filter(Boolean),
    quoteHighlight: `"Áp lực dư luận luôn ở đó, nhưng sản phẩm và bản lĩnh trên sân khấu mới là câu trả lời thuyết phục nhất."`,
    thumbnailData: resolveBestThumbnailFromSave(state, phone, [topNpc?.name || '', mc.name]),
    accentGradient: NEWS_GRADIENTS.interview,
    viewsCount: 54_800,
    createdAt: now - 2000,
  });

  articles.push({
    id: `sb_news_fashion_${now}`,
    headline: `Góc thời trang & ống kính paparazzi: Gu ăn mặc nổi bật của dàn sao tuần này`,
    subheadline: `Phong cách tối giản pha chất đường phố cao cấp đang phủ sóng từ phòng thu đến thảm đỏ sự kiện.`,
    category: 'fashion',
    sourceOutlet: 'Vogue Street Insider',
    authorByline: 'Stylist Desk',
    publishedLabel: clockLabel,
    readMinutes: 3,
    bodyParagraphs: [
      `Bên cạnh âm nhạc và drama hậu trường, phong cách xuất hiện đời thường của ${mc.name} cùng giới nghệ sĩ trẻ đang tạo nên làn sóng tìm kiếm phụ kiện trên các nền tảng mua sắm.`,
      `Các thương hiệu lớn cũng bắt đầu theo sát độ thảo luận tự nhiên của từng nghệ sĩ để chuẩn bị cho mùa chiến dịch quảng bá sắp tới.`,
    ],
    relatedCharacters: [mc.name],
    thumbnailData: mc.avatarData,
    accentGradient: NEWS_GRADIENTS.fashion,
    viewsCount: 31_400,
    createdAt: now - 3000,
  });

  return articles;
}

export async function refreshShowbizNewsWithAi(
  state: ArkState,
  phone: ShowbizPhoneState,
): Promise<{ ok: boolean; articles: ShowbizNewsArticle[]; usedAi: boolean; note: string }> {
  const runtime = resolveShowbizPhoneRuntimeSummary(state.config);
  const clockLabel = getStoryClockCompactLabel(state);
  const now = Date.now();

  if (!runtime.isReady) {
    const fallback = buildFallbackNewsArticles(state, phone);
    return {
      ok: true,
      articles: fallback,
      usedAi: false,
      note: 'Đã tổng hợp bản tin Showbiz từ diễn biến truyện và MXH hiện tại.',
    };
  }

  try {
    const effectiveState = buildShowbizPhoneEffectiveState(state);
    const context = buildCompactStoryContext(state, phone);
    const prompt = [
      `Hãy đóng vai tòa soạn báo giải trí chuyên nghiệp và tổng hợp 5–6 bài báo "Tin tức Showbiz" mới nhất vào thời điểm ${clockLabel}, dựa TRỰC TIẾP trên diễn biến câu chuyện chính, bài đăng/drama MXH, sản phẩm âm nhạc và các nhân vật trong save.`,
      `Yêu cầu đa dạng thể loại: ít nhất 1 bài drama/tin nóng (category:"drama"), 1–2 bài phỏng vấn nghệ sĩ có hỏi-đáp ngắn (category:"interview"), 1 bài âm nhạc/sản phẩm (category:"music"), và tin hậu trường/thời trang (category:"fashion" hoặc "industry").`,
      `Mỗi bài cần có tiêu đề sắc nét kiểu báo showbiz, sapo ngắn, 3–4 đoạn nội dung chi tiết đọc đã mắt, 1 câu trích dẫn đắt giá (quoteHighlight), danh sách nhân vật liên quan (relatedCharacters) để tự khớp ảnh đại diện/thumbnail, và 1 gợi ý ảnh ngắn tiếng Anh (thumbnailPrompt).`,
      `Chỉ trả về JSON thuần theo cấu trúc:`,
      `{"articles":[{"headline":"...","subheadline":"...","category":"drama|interview|music|fashion|industry","sourceOutlet":"Dispatch Showbiz|StarDaily|Vibe Magazine|Billboard Insider","authorByline":"Tên phóng viên","publishedLabel":"${clockLabel}","readMinutes":3,"bodyParagraphs":["Đoạn 1...","Đoạn 2...","Đoạn 3..."],"relatedCharacters":["Tên NV 1"],"quoteHighlight":"Câu trích dẫn nổi bật","thumbnailPrompt":"editorial press photo of ...","viewsCount":95000,"isBreaking":true}]}`,
      ``,
      context,
    ].join('\n');

    const res = await callAiJsonOrTextDetailed(effectiveState, prompt, {
      systemPrompt: `Bạn là Tổng biên tập ứng dụng Tin tức Showbiz hiện đại. Tổng hợp chính xác sự kiện từ truyện chính và MXH thành bài báo chân thực, hấp dẫn, không bịa yếu tố siêu nhiên hay cổ trang. ${SHOWBIZ_BOUNDARY_RULE}`,
      taskSlot: 'showbizPhone',
      timeoutMs: 48000,
      maxTokens: 2200,
      logPrefix: '[ShowbizNews:Synthesize]',
    });

    if (!res.ok || !res.text) {
      const fallback = buildFallbackNewsArticles(state, phone);
      return {
        ok: true,
        articles: fallback,
        usedAi: false,
        note: `Đã tổng hợp tin cục bộ (${res.errorMessage || 'AI không phản hồi'}).`,
      };
    }

    const parsed = tryParseJsonPayload<{ articles?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>>(res.text);
    const rawList = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.articles)
        ? parsed.articles
        : [];

    if (!rawList.length) {
      const fallback = buildFallbackNewsArticles(state, phone);
      return {
        ok: true,
        articles: fallback,
        usedAi: false,
        note: 'Đã tổng hợp bản tin từ dữ liệu truyện & MXH hiện tại.',
      };
    }

    const validCats = new Set<ShowbizNewsCategory>([
      'drama',
      'interview',
      'music',
      'fashion',
      'industry',
    ]);

    const articles: ShowbizNewsArticle[] = rawList
      .map((raw, idx): ShowbizNewsArticle | null => {
        const headline =
          typeof raw.headline === 'string' ? raw.headline.trim().slice(0, 160) : '';
        if (!headline) return null;
        const rawCat = String(raw.category || 'drama').trim().toLowerCase() as ShowbizNewsCategory;
        const category: ShowbizNewsCategory = validCats.has(rawCat) ? rawCat : 'drama';
        const relatedCharacters = Array.isArray(raw.relatedCharacters)
          ? raw.relatedCharacters
              .map((c) => (typeof c === 'string' ? c.trim().slice(0, 48) : ''))
              .filter(Boolean)
              .slice(0, 6)
          : [];
        const bodyParagraphs = Array.isArray(raw.bodyParagraphs)
          ? raw.bodyParagraphs
              .map((p) => (typeof p === 'string' ? p.trim().slice(0, 600) : ''))
              .filter(Boolean)
              .slice(0, 10)
          : [];
        const subheadline =
          typeof raw.subheadline === 'string'
            ? raw.subheadline.trim().slice(0, 240)
            : bodyParagraphs[0]?.slice(0, 180) || headline;

        const thumbnailData = resolveBestThumbnailFromSave(state, phone, [
          ...relatedCharacters,
          headline,
        ]);

        return {
          id: `sb_news_ai_${now}_${idx}`,
          headline,
          subheadline,
          category,
          sourceOutlet:
            typeof raw.sourceOutlet === 'string' && raw.sourceOutlet.trim()
              ? raw.sourceOutlet.trim().slice(0, 56)
              : 'Showbiz Daily',
          authorByline:
            typeof raw.authorByline === 'string' && raw.authorByline.trim()
              ? raw.authorByline.trim().slice(0, 64)
              : undefined,
          publishedLabel:
            typeof raw.publishedLabel === 'string' && raw.publishedLabel.trim()
              ? raw.publishedLabel.trim().slice(0, 48)
              : clockLabel,
          readMinutes:
            typeof raw.readMinutes === 'number' && Number.isFinite(raw.readMinutes)
              ? Math.max(1, Math.min(15, Math.round(raw.readMinutes)))
              : 3,
          bodyParagraphs: bodyParagraphs.length ? bodyParagraphs : [subheadline],
          relatedCharacters,
          quoteHighlight:
            typeof raw.quoteHighlight === 'string' && raw.quoteHighlight.trim()
              ? raw.quoteHighlight.trim().slice(0, 260)
              : undefined,
          ...(thumbnailData ? { thumbnailData } : {}),
          ...(typeof raw.thumbnailPrompt === 'string' && raw.thumbnailPrompt.trim()
            ? { thumbnailPrompt: raw.thumbnailPrompt.trim().slice(0, 340) }
            : {}),
          accentGradient: NEWS_GRADIENTS[category],
          viewsCount:
            typeof raw.viewsCount === 'number' && Number.isFinite(raw.viewsCount)
              ? Math.max(1_500, Math.round(raw.viewsCount))
              : Math.round(115_000 / (idx + 1) + 12_000),
          isBreaking: Boolean(raw.isBreaking || idx === 0),
          createdAt: now - idx * 1000,
        };
      })
      .filter((x): x is ShowbizNewsArticle => Boolean(x))
      .slice(0, 10);

    return {
      ok: true,
      articles: articles.length ? articles : buildFallbackNewsArticles(state, phone),
      usedAi: articles.length > 0,
      note: `AI đã tổng hợp ${articles.length} tin tức Showbiz mới nhất theo truyện & MXH.`,
    };
  } catch {
    const fallback = buildFallbackNewsArticles(state, phone);
    return {
      ok: true,
      articles: fallback,
      usedAi: false,
      note: 'Đã tổng hợp bản tin Showbiz từ diễn biến hiện tại.',
    };
  }
}

export async function generateNewsThumbnailWithAi(
  state: ArkState,
  article: ShowbizNewsArticle,
): Promise<{ ok: boolean; thumbnailData?: string; note: string }> {
  const prompt =
    article.thumbnailPrompt ||
    `Editorial entertainment press photography representing modern showbiz headline: ${article.headline}, cinematic press lighting, magazine cover quality, 4:3 horizontal framing, realistic modern setting, no text, no watermark`;
  const gen = await renderImageWithConfiguredProvider(
    state,
    prompt,
    '1024x768',
    '[ShowbizNews:Thumbnail]',
  );
  if (!gen.ok || !gen.imageUrl) {
    return {
      ok: false,
      note: gen.error || 'Chưa tạo được ảnh thumbnail cho bài báo.',
    };
  }
  const compressed = await compressMusicCoverAvatar(gen.imageUrl, {
    maxEdge: 420,
    quality: 0.72,
  });
  return {
    ok: true,
    thumbnailData: compressed.ok && compressed.imageData ? compressed.imageData : gen.imageUrl,
    note: `Đã tạo ảnh thumbnail báo chí (~${compressed.approxKb || 32} KB).`,
  };
}

export function buildMusicReleaseStoryBridgePrompt(
  release: ShowbizMusicRelease,
  mcName: string,
  focus: 'release' | 'comments' = 'release',
): string {
  const topComments = (release.comments || [])
    .slice(0, 3)
    .map((c) => `- ${c.authorName} (${c.badgeLabel || c.tone}): "${c.text}"`)
    .join('\n');

  if (focus === 'comments') {
    return [
      `${mcName} mở ứng dụng Video & Âm nhạc trên điện thoại xem luồng bình luận thời gian thực của fan MXH idol dưới sản phẩm "${release.title}" (${release.releaseType.toUpperCase()} · ${release.genre}, hiện đạt ${formatCompactMediaCount(release.viewsCount)} lượt xem và ${formatCompactMediaCount(release.likesCount)} lượt thích).`,
      release.fanBuzzSummary ? `Tình hình dư luận: ${release.fanBuzzSummary}` : '',
      topComments ? `Một số bình luận nổi bật của fan & cộng đồng mạng:\n${topComments}` : '',
      `Hãy tiếp diễn mạch truyện chính theo bối cảnh hiện tại của ${mcName}, khắc họa phản ứng tự nhiên của ${mcName} và những người xung quanh trước làn sóng bình luận này.`,
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  return [
    `${mcName} (tài khoản ${release.artistName} ${release.artistHandle}) vừa đăng tải sản phẩm âm nhạc mới "${release.title}" (${release.releaseType.toUpperCase()} · thể loại ${release.genre}) lên nền tảng Video & Âm nhạc.`,
    release.description ? `Nội dung / concept bài nhạc: ${release.description.slice(0, 260)}` : '',
    `Hiện sản phẩm đang đạt ${formatCompactMediaCount(release.viewsCount)} lượt xem, ${formatCompactMediaCount(release.likesCount)} tim${release.trendingRank ? `, giữ hạng #${release.trendingRank} Top Trending` : ''}.`,
    topComments ? `Phản ứng ban đầu từ fan MXH idol:\n${topComments}` : '',
    `Hãy diễn giải sự kiện ra mắt sản phẩm âm nhạc này và dư âm thực tế của nó vào thẳng mạch truyện chính, bám sát bối cảnh và nhân vật đang có mặt quanh ${mcName}.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function buildTrendingStoryBridgePrompt(
  item: ShowbizTrendingItem,
  mcName: string,
): string {
  return [
    `${mcName} lướt bảng Top Trending Video & Âm nhạc trên điện thoại và chú ý tới video đang đứng #${item.rank} Thịnh hành: "${item.title}" từ kênh ${item.channelName} (${item.channelHandle}) với ${formatCompactMediaCount(item.viewsCount)} lượt xem.`,
    item.summary ? `Tóm tắt nội dung: ${item.summary}` : '',
    item.storyReason ? `Lý do gây bão: ${item.storyReason}` : '',
    `Hãy đưa diễn biến Top Trending này vào mạch truyện chính một cách tự nhiên, bám sát vị trí, cảm xúc và mối quan hệ hiện tại của ${mcName}.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export function buildNewsArticleStoryBridgePrompt(
  article: ShowbizNewsArticle,
  mcName: string,
): string {
  return [
    `${mcName} đọc được bài báo mới trên ứng dụng Tin tức Showbiz (${article.sourceOutlet} · ${article.publishedLabel}): "${article.headline}".`,
    article.subheadline ? `Tóm tắt: ${article.subheadline}` : '',
    article.quoteHighlight ? `Trích dẫn gây chú ý: ${article.quoteHighlight}` : '',
    `Hãy tiếp diễn mạch truyện chính khi thông tin từ bài báo này lan truyền và tác động thực tế tới ${mcName} cùng các nhân vật liên quan trong bối cảnh hiện tại.`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

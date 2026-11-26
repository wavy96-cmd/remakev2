import React, { useMemo, useState } from 'react';
import {
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Bitcoin,
  Disc3,
  Flame,
  Music2,
  Plus,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type {
  ArkState,
  ShowbizBankAccountMode,
  ShowbizEconomyState,
  ShowbizMarketAsset,
  ShowbizMusicChartBoard,
  ShowbizMusicChartEntry,
  ShowbizPhoneState,
} from '../types/ark';
import {
  addTrackToShowbizChart,
  computeShowbizNetWorthSummary,
  executeShowbizMarketTrade,
  formatSignedPct,
  formatUsd,
  refreshShowbizChartsAndMarket,
} from '../utils/showbizEconomy';
import { getShowbizMcProfile } from '../utils/showbizPhone';

type MarketSubTab = 'billboard' | 'melon' | 'stock' | 'crypto';

interface ShowbizChartsMarketAppProps {
  state: ArkState;
  phone: ShowbizPhoneState;
  economy: ShowbizEconomyState;
  onUpdateEconomy: (
    updater: (prev: ShowbizEconomyState) => ShowbizEconomyState,
  ) => void;
  onBridgeToStory: (storyPrompt: string) => void;
  onShowBanner?: (text: string, type?: 'info' | 'err') => void;
}

const MiniSparkline: React.FC<{ points: number[]; positive: boolean }> = React.memo(({
  points,
  positive,
}) => {
  const safe = points.length >= 2 ? points : [1, 1];
  const min = Math.min(...safe);
  const max = Math.max(...safe);
  const span = max - min || 1;
  const w = 64;
  const h = 24;
  const coords = safe
    .map((val, idx) => {
      const x = (idx / (safe.length - 1)) * w;
      const y = h - 3 - ((val - min) / span) * (h - 6);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const stroke = positive ? '#34d399' : '#fb7185';
  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      fill="none"
      aria-hidden="true"
      className="shrink-0 overflow-visible"
    >
      <polyline
        points={coords}
        fill="none"
        stroke={stroke}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
});

export const ShowbizChartsMarketApp: React.FC<ShowbizChartsMarketAppProps> = React.memo(({
  state,
  phone,
  economy,
  onUpdateEconomy,
  onBridgeToStory,
  onShowBanner,
}) => {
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
  const [subTab, setSubTab] = useState<MarketSubTab>('billboard');

  // Release track form
  const [releaseOpen, setReleaseOpen] = useState(false);
  const [trackTitle, setTrackTitle] = useState('');
  const [trackArtist, setTrackArtist] = useState(mc.name);
  const [trackNote, setTrackNote] = useState('');

  // Trade ticket state
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [tradeSide, setTradeSide] = useState<'buy' | 'sell'>('buy');
  const [tradeAccount, setTradeAccount] =
    useState<ShowbizBankAccountMode>('personal');
  const [tradeQtyDraft, setTradeQtyDraft] = useState<string>('10');

  const netWorth = useMemo(
    () => computeShowbizNetWorthSummary(economy),
    [economy],
  );

  const holdingsByAssetId = useMemo(() => {
    const map = new Map(economy.holdings.map((h) => [h.assetId, h]));
    return map;
  }, [economy.holdings]);

  const activeChartEntries: ShowbizMusicChartEntry[] =
    subTab === 'billboard'
      ? economy.billboard
      : subTab === 'melon'
        ? economy.melon
        : [];

  const filteredAssets: ShowbizMarketAsset[] = useMemo(() => {
    if (subTab === 'stock') {
      return economy.marketAssets.filter((a) => a.kind === 'stock');
    }
    if (subTab === 'crypto') {
      return economy.marketAssets.filter((a) => a.kind === 'crypto');
    }
    return [];
  }, [economy.marketAssets, subTab]);

  const handleRefresh = () => {
    const scope =
      subTab === 'billboard' || subTab === 'melon' ? 'charts' : 'market';
    onUpdateEconomy(() => refreshShowbizChartsAndMarket(state, phone, scope));
    onShowBanner?.(
      scope === 'charts'
        ? 'Đã cập nhật BXH âm nhạc theo diễn biến truyện & tương tác MXH.'
        : 'Đã cập nhật bảng giá Chứng khoán & Coin theo nhịp thị trường.',
      'info',
    );
  };

  const handleAddTrack = () => {
    const board: ShowbizMusicChartBoard =
      subTab === 'melon' ? 'melon' : 'billboard';
    const title = trackTitle.trim();
    const artist = (trackArtist.trim() || mc.name).trim();
    if (!title) {
      onShowBanner?.('Hãy nhập tên ca khúc muốn đưa lên BXH.', 'err');
      return;
    }
    onUpdateEconomy((prev) =>
      addTrackToShowbizChart(prev, {
        board,
        title,
        artist,
        storyNote: trackNote.trim() || undefined,
      }),
    );
    setTrackTitle('');
    setTrackNote('');
    setReleaseOpen(false);
    onShowBanner?.(
      `Đã đưa "${title}" (${artist}) lên ${board === 'billboard' ? 'Billboard Hot 100' : 'Melon Top 100'}.`,
      'info',
    );
  };

  const handleSelectAsset = (asset: ShowbizMarketAsset) => {
    if (selectedAssetId === asset.id) {
      setSelectedAssetId(null);
      return;
    }
    setSelectedAssetId(asset.id);
    setTradeSide('buy');
    const defaultQty =
      asset.priceUsd >= 10000
        ? '0.1'
        : asset.priceUsd >= 500
          ? '2'
          : asset.priceUsd >= 50
            ? '10'
            : '50';
    setTradeQtyDraft(defaultQty);
  };

  const handleExecuteTrade = (asset: ShowbizMarketAsset) => {
    const qty = Number(tradeQtyDraft);
    const res = executeShowbizMarketTrade(economy, {
      assetId: asset.id,
      side: tradeSide,
      quantity: qty,
      account: tradeAccount,
    });
    if (!res.ok) {
      onShowBanner?.(res.error, 'err');
      return;
    }
    onUpdateEconomy(() => res.nextEconomy);
    onShowBanner?.(res.message, 'info');
  };

  const handleBridgeChartEntry = (entry: ShowbizMusicChartEntry) => {
    const boardName =
      entry.board === 'billboard' ? 'Billboard Hot 100' : 'Melon Top 100';
    onBridgeToStory(
      `[Cập nhật từ Điện thoại Showbiz — ${boardName}]\nCa khúc "${entry.title}" của ${entry.artist} hiện đang giữ hạng #${entry.rank} (${entry.streamsLabel}, đỉnh #${entry.peakRank}). ${entry.storyNote ? `Ghi nhận: ${entry.storyNote}. ` : ''}Hãy đưa diễn biến bảng xếp hạng này vào mạch truyện hiện tại một cách tự nhiên.`,
    );
  };

  const handleBridgeAsset = (asset: ShowbizMarketAsset) => {
    const holding = holdingsByAssetId.get(asset.id);
    const holdingNote = holding
      ? ` Hiện đang nắm giữ ${holding.quantity} ${asset.symbol} (giá trị khoảng ${formatUsd(holding.quantity * asset.priceUsd)}).`
      : '';
    onBridgeToStory(
      `[Cập nhật từ Điện thoại Showbiz — Thị trường ${asset.kind === 'crypto' ? 'Coin' : 'Chứng khoán'}]\nMã ${asset.symbol} (${asset.name}) đang giao dịch ở mức ${formatUsd(asset.priceUsd)} (${formatSignedPct(asset.changePct)}).${holdingNote} ${asset.storyDriver ? `Bối cảnh: ${asset.storyDriver}. ` : ''}Hãy lồng ghép thông tin thị trường này vào nhịp truyện nếu phù hợp.`,
    );
  };

  const isChartsTab = subTab === 'billboard' || subTab === 'melon';

  return (
    <div className="space-y-2.5">
      {/* Header & Refresh */}
      <div className="rounded-2xl border border-white/[0.08] bg-[#101829]/95 p-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <BarChart3 className="h-4 w-4 shrink-0 text-emerald-300" />
              <h3 className="truncate text-[13px] font-bold text-slate-50">
                BXH Âm nhạc &amp; Thị trường
              </h3>
            </div>
            <p className="mt-0.5 truncate text-[10.5px] text-slate-400">
              {isChartsTab
                ? economy.lastChartSummary ||
                  'Thứ hạng phản ứng theo sức nóng nghệ sĩ & diễn biến truyện.'
                : economy.lastMarketSummary ||
                  'Giá cổ phiếu giải trí & Coin đồng bộ theo nhịp cốt truyện.'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {isChartsTab && (
              <button
                type="button"
                onClick={() => {
                  setTrackArtist(mc.name);
                  setReleaseOpen((v) => !v);
                }}
                className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-fuchsia-500/18 px-2.5 text-[11.5px] font-semibold text-fuchsia-100 ring-1 ring-inset ring-fuchsia-400/35 transition-colors hover:bg-fuchsia-500/28 whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span>Ra mắt bài</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleRefresh}
              className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-emerald-500/18 px-2.5 text-[11.5px] font-semibold text-emerald-100 ring-1 ring-inset ring-emerald-400/35 transition-colors hover:bg-emerald-500/28 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5 shrink-0" />
              <span>Làm mới</span>
            </button>
          </div>
        </div>

        {/* Sub-tab Segmented Control */}
        <div className="mt-2 grid grid-cols-4 gap-1 rounded-xl bg-[#090f1d] p-1 ring-1 ring-inset ring-white/[0.06]">
          {(
            [
              { id: 'billboard', label: 'Billboard', icon: Flame },
              { id: 'melon', label: 'Melon', icon: Music2 },
              { id: 'stock', label: 'Cổ phiếu', icon: TrendingUp },
              { id: 'crypto', label: 'Coin', icon: Bitcoin },
            ] as const
          ).map((t) => {
            const active = subTab === t.id;
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubTab(t.id)}
                className={`flex min-h-[36px] min-w-0 items-center justify-center gap-1 rounded-lg px-1.5 text-[11px] font-semibold transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-sky-500/22 text-sky-100 ring-1 ring-inset ring-sky-400/40'
                    : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{t.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* MUSIC CHARTS VIEW */}
      {isChartsTab && (
        <div className="space-y-2.5">
          {releaseOpen && (
            <div className="space-y-2.5 rounded-2xl border border-fuchsia-400/25 bg-[#12192c] p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-100">
                  Đưa ca khúc mới lên{' '}
                  {subTab === 'billboard'
                    ? 'Billboard Hot 100'
                    : 'Melon Top 100'}
                </span>
                <button
                  type="button"
                  onClick={() => setReleaseOpen(false)}
                  className="text-[11px] font-medium text-slate-400 hover:text-slate-200"
                >
                  Đóng
                </button>
              </div>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <input
                  type="text"
                  value={trackTitle}
                  onChange={(e) => setTrackTitle(e.target.value)}
                  placeholder="Tên ca khúc (VD: Midnight Encore)"
                  className="min-h-[40px] w-full rounded-xl bg-[#0a1020] px-3 text-xs text-slate-100 placeholder:text-slate-500 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-fuchsia-400/50"
                />
                <input
                  type="text"
                  value={trackArtist}
                  onChange={(e) => setTrackArtist(e.target.value)}
                  placeholder="Nghệ sĩ thể hiện"
                  className="min-h-[40px] w-full rounded-xl bg-[#0a1020] px-3 text-xs text-slate-100 placeholder:text-slate-500 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-fuchsia-400/50"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={trackNote}
                  onChange={(e) => setTrackNote(e.target.value)}
                  placeholder="Ghi chú hiệu ứng (VD: Debut #1 sau đêm concert...)"
                  className="min-h-[40px] min-w-0 flex-1 rounded-xl bg-[#0a1020] px-3 text-xs text-slate-100 placeholder:text-slate-500 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-fuchsia-400/50"
                />
                <button
                  type="button"
                  onClick={handleAddTrack}
                  className="inline-flex min-h-[40px] shrink-0 items-center gap-1.5 rounded-xl bg-fuchsia-500/28 px-4 text-xs font-semibold text-fuchsia-50 ring-1 ring-inset ring-fuchsia-400/45 hover:bg-fuchsia-500/38 whitespace-nowrap"
                >
                  <Disc3 className="h-3.5 w-3.5 shrink-0" />
                  <span>Phát hành</span>
                </button>
              </div>
            </div>
          )}

          <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#101829]/95">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-3.5 py-2.5 text-[11px] font-semibold text-slate-400">
              <span>
                {subTab === 'billboard'
                  ? 'Billboard Hot 100 · Toàn cầu & Save'
                  : 'Melon Top 100 · Thời gian thực'}
              </span>
              <span className="tabular-nums">
                {activeChartEntries.length} ca khúc
              </span>
            </div>
            <div className="divide-y divide-white/[0.05]">
              {activeChartEntries.map((entry) => {
                const delta = entry.prevRank - entry.rank;
                const isUp = delta > 0;
                const isDown = delta < 0;
                return (
                  <div
                    key={entry.id}
                    className={`flex items-center gap-2.5 px-3 py-2 transition-colors hover:bg-white/[0.03] ${
                      entry.isStoryArtist ? 'bg-sky-500/[0.06]' : ''
                    }`}
                  >
                    {/* Rank + Movement */}
                    <div className="flex w-10 shrink-0 flex-col items-center justify-center text-center">
                      <span
                        className={`text-base font-bold leading-none tabular-nums ${
                          entry.rank === 1
                            ? 'text-amber-300'
                            : entry.rank <= 3
                              ? 'text-sky-200'
                              : 'text-slate-200'
                        }`}
                      >
                        {entry.rank}
                      </span>
                      <span
                        className={`mt-1 text-[10px] font-semibold tabular-nums ${
                          isUp
                            ? 'text-emerald-400'
                            : isDown
                              ? 'text-rose-400'
                              : 'text-slate-500'
                        }`}
                      >
                        {isUp
                          ? `▲ ${delta}`
                          : isDown
                            ? `▼ ${Math.abs(delta)}`
                            : '—'}
                      </span>
                    </div>

                    {/* Track & Artist */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-[13px] font-bold text-slate-50">
                          {entry.title}
                        </span>
                        {entry.isStoryArtist && (
                          <span className="shrink-0 text-[10px] font-bold text-sky-300">
                            ★ Trong save
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-slate-400">
                        <span className="truncate font-medium text-slate-200">
                          {entry.artist}
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">{entry.streamsLabel}</span>
                        <span>·</span>
                        <span className="tabular-nums">
                          Đỉnh #{entry.peakRank}
                        </span>
                        <span>·</span>
                        <span className="tabular-nums">
                          {entry.weeksOnChart} tuần
                        </span>
                      </div>
                      {entry.storyNote && (
                        <p className="mt-0.5 truncate text-[10.5px] text-sky-300/90">
                          {entry.storyNote}
                        </p>
                      )}
                    </div>

                    {/* Story Bridge Trigger */}
                    <button
                      type="button"
                      onClick={() => handleBridgeChartEntry(entry)}
                      title="Đưa thứ hạng ca khúc này vào mạch truyện"
                      className="inline-flex min-h-[38px] min-w-[38px] shrink-0 items-center justify-center rounded-xl bg-white/[0.05] px-2.5 text-[11px] font-semibold text-slate-200 ring-1 ring-inset ring-white/[0.08] transition-colors hover:bg-emerald-500/20 hover:text-emerald-100 hover:ring-emerald-400/35"
                    >
                      <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* STOCKS & CRYPTO VIEW */}
      {!isChartsTab && (
        <div className="space-y-2.5">
          {/* Compact Portfolio Strip */}
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            <div className="rounded-2xl border border-white/[0.07] bg-[#101829]/95 p-3">
              <div className="text-[11px] font-medium text-slate-400">
                Giá trị danh mục
              </div>
              <div className="mt-1 text-base font-bold text-slate-50 tabular-nums">
                {formatUsd(netWorth.portfolioValueUsd)}
              </div>
              <div
                className={`mt-0.5 text-[11px] font-semibold tabular-nums ${
                  netWorth.portfolioPnlUsd >= 0
                    ? 'text-emerald-400'
                    : 'text-rose-400'
                }`}
              >
                Lãi/lỗ: {formatUsd(netWorth.portfolioPnlUsd, { signed: true })}
              </div>
            </div>
            <div className="rounded-2xl border border-white/[0.07] bg-[#101829]/95 p-3">
              <div className="text-[11px] font-medium text-slate-400">
                Tiền mặt Cá nhân
              </div>
              <div className="mt-1 text-base font-bold text-sky-100 tabular-nums">
                {formatUsd(economy.personalBalanceUsd)}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-slate-400">
                Sẵn sàng khớp lệnh
              </div>
            </div>
            <div className="col-span-2 rounded-2xl border border-white/[0.07] bg-[#101829]/95 p-3 sm:col-span-1">
              <div className="text-[11px] font-medium text-slate-400">
                Quỹ Công ty
              </div>
              <div className="mt-1 text-base font-bold text-amber-100 tabular-nums">
                {formatUsd(economy.companyBalanceUsd)}
              </div>
              <div className="mt-0.5 truncate text-[11px] text-slate-400">
                {economy.companyName}
              </div>
            </div>
          </div>

          {/* Asset Ticker Board */}
          <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#101829]/95">
            <div className="flex items-center justify-between border-b border-white/[0.06] px-3.5 py-2.5 text-[11px] font-semibold text-slate-400">
              <span>
                {subTab === 'stock'
                  ? 'Cổ phiếu Giải trí, Thương hiệu & Công ty trong save'
                  : 'Thị trường Coin / Tài sản số'}
              </span>
              <span className="tabular-nums">Chạm mã để Mua / Bán</span>
            </div>
            <div className="divide-y divide-white/[0.05]">
              {filteredAssets.map((asset) => {
                const isUp = asset.changePct >= 0;
                const holding = holdingsByAssetId.get(asset.id);
                const expanded = selectedAssetId === asset.id;
                const holdingValue = holding
                  ? holding.quantity * asset.priceUsd
                  : 0;
                const holdingPnl = holding
                  ? (asset.priceUsd - holding.avgCostUsd) * holding.quantity
                  : 0;

                const parsedQty = Math.max(0, Number(tradeQtyDraft) || 0);
                const orderTotal = parsedQty * asset.priceUsd;
                const activeBalance =
                  tradeAccount === 'company'
                    ? economy.companyBalanceUsd
                    : economy.personalBalanceUsd;

                return (
                  <div
                    key={asset.id}
                    className={
                      asset.isStoryLinked ? 'bg-amber-500/[0.045]' : ''
                    }
                  >
                    <button
                      type="button"
                      onClick={() => handleSelectAsset(asset)}
                      className="flex min-h-[60px] w-full items-center justify-between gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-white/[0.035]"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="text-[13px] font-bold tracking-tight text-slate-50">
                            {asset.symbol}
                          </span>
                          <span className="truncate text-[11.5px] text-slate-400">
                            {asset.name}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10.5px] text-slate-400">
                          <span>{asset.sector}</span>
                          {holding && (
                            <>
                              <span>·</span>
                              <span className="font-semibold text-sky-300 tabular-nums">
                                Đang giữ: {holding.quantity} (
                                {formatUsd(holdingValue)})
                              </span>
                            </>
                          )}
                        </div>
                        {asset.storyDriver && (
                          <p className="mt-0.5 truncate text-[10.5px] text-amber-200/85">
                            {asset.storyDriver}
                          </p>
                        )}
                      </div>

                      <div className="hidden sm:block">
                        <MiniSparkline points={asset.history} positive={isUp} />
                      </div>

                      <div className="shrink-0 text-right">
                        <div className="text-[13px] font-bold text-slate-50 tabular-nums">
                          {formatUsd(asset.priceUsd)}
                        </div>
                        <div
                          className={`mt-0.5 inline-flex items-center gap-0.5 text-[11px] font-semibold tabular-nums ${
                            isUp ? 'text-emerald-400' : 'text-rose-400'
                          }`}
                        >
                          {isUp ? (
                            <TrendingUp className="h-3 w-3 shrink-0" />
                          ) : (
                            <TrendingDown className="h-3 w-3 shrink-0" />
                          )}
                          <span>{formatSignedPct(asset.changePct)}</span>
                        </div>
                      </div>
                    </button>

                    {/* Inline Buy / Sell Ticket */}
                    {expanded && (
                      <div className="space-y-2.5 border-t border-white/[0.06] bg-[#0b1220] px-3.5 py-3">
                        {holding && (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                            <span className="tabular-nums">
                              Vị thế: <strong>{holding.quantity}</strong>{' '}
                              {asset.symbol} · Giá vốn{' '}
                              <strong>{formatUsd(holding.avgCostUsd)}</strong>
                            </span>
                            <span
                              className={`font-semibold tabular-nums ${
                                holdingPnl >= 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                              }`}
                            >
                              P/L: {formatUsd(holdingPnl, { signed: true })}
                            </span>
                          </div>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="inline-flex rounded-xl bg-[#070c17] p-1 ring-1 ring-inset ring-white/[0.07]">
                            <button
                              type="button"
                              onClick={() => setTradeSide('buy')}
                              className={`min-h-[34px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                                tradeSide === 'buy'
                                  ? 'bg-emerald-500/26 text-emerald-100 ring-1 ring-inset ring-emerald-400/45'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Mua vào
                            </button>
                            <button
                              type="button"
                              onClick={() => setTradeSide('sell')}
                              className={`min-h-[34px] rounded-lg px-3.5 text-xs font-semibold transition-colors ${
                                tradeSide === 'sell'
                                  ? 'bg-rose-500/26 text-rose-100 ring-1 ring-inset ring-rose-400/45'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Bán ra
                            </button>
                          </div>

                          <div className="inline-flex items-center gap-1 rounded-xl bg-[#070c17] p-1 ring-1 ring-inset ring-white/[0.07]">
                            <Wallet className="ml-1.5 h-3.5 w-3.5 text-slate-400" />
                            <button
                              type="button"
                              onClick={() => setTradeAccount('personal')}
                              className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-semibold ${
                                tradeAccount === 'personal'
                                  ? 'bg-sky-500/24 text-sky-100'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Cá nhân
                            </button>
                            <button
                              type="button"
                              onClick={() => setTradeAccount('company')}
                              className={`min-h-[32px] rounded-lg px-2.5 text-[11px] font-semibold ${
                                tradeAccount === 'company'
                                  ? 'bg-amber-500/24 text-amber-100'
                                  : 'text-slate-400 hover:text-slate-200'
                              }`}
                            >
                              Công ty
                            </button>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={tradeQtyDraft}
                            onChange={(e) => setTradeQtyDraft(e.target.value)}
                            placeholder="Số lượng"
                            className="min-h-[40px] w-28 rounded-xl bg-[#101829] px-3 text-xs font-semibold text-slate-100 tabular-nums ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-sky-400/50"
                          />
                          <div className="flex flex-wrap items-center gap-1">
                            {tradeSide === 'buy' ? (
                              [0.1, 0.25, 0.5].map((ratio) => {
                                const q = Number(
                                  (
                                    (activeBalance * ratio) /
                                    asset.priceUsd
                                  ).toFixed(asset.priceUsd >= 1000 ? 4 : 2),
                                );
                                return (
                                  <button
                                    key={ratio}
                                    type="button"
                                    onClick={() =>
                                      setTradeQtyDraft(String(Math.max(0, q)))
                                    }
                                    className="min-h-[34px] rounded-lg bg-white/[0.05] px-2 text-[11px] font-semibold text-slate-300 hover:bg-white/[0.1] tabular-nums"
                                  >
                                    {Math.round(ratio * 100)}%
                                  </button>
                                );
                              })
                            ) : (
                              [0.25, 0.5, 1].map((ratio) => {
                                const q = holding
                                  ? Number(
                                      (holding.quantity * ratio).toFixed(6),
                                    )
                                  : 0;
                                return (
                                  <button
                                    key={ratio}
                                    type="button"
                                    disabled={!holding}
                                    onClick={() => setTradeQtyDraft(String(q))}
                                    className="min-h-[34px] rounded-lg bg-white/[0.05] px-2 text-[11px] font-semibold text-slate-300 hover:bg-white/[0.1] disabled:opacity-40 tabular-nums"
                                  >
                                    {ratio === 1
                                      ? 'Bán hết'
                                      : `${Math.round(ratio * 100)}%`}
                                  </button>
                                );
                              })
                            )}
                          </div>
                          <div className="ml-auto text-right text-[11px] text-slate-300 tabular-nums">
                            Tổng:{' '}
                            <strong className="text-slate-50">
                              {formatUsd(orderTotal)}
                            </strong>
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                          <button
                            type="button"
                            onClick={() => handleBridgeAsset(asset)}
                            className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-white/[0.05] px-3 text-xs font-semibold text-slate-200 ring-1 ring-inset ring-white/[0.08] hover:bg-white/[0.1]"
                          >
                            <ArrowUpRight className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                            <span>Đưa vào truyện</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleExecuteTrade(asset)}
                            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-4 text-xs font-bold ring-1 ring-inset transition-colors ${
                              tradeSide === 'buy'
                                ? 'bg-emerald-500/26 text-emerald-50 ring-emerald-400/45 hover:bg-emerald-500/36'
                                : 'bg-rose-500/26 text-rose-50 ring-rose-400/45 hover:bg-rose-500/36'
                            }`}
                          >
                            {tradeSide === 'buy' ? (
                              <ArrowDownRight className="h-3.5 w-3.5 shrink-0" />
                            ) : (
                              <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                            )}
                            <span>
                              {tradeSide === 'buy'
                                ? `Xác nhận Mua ${asset.symbol}`
                                : `Xác nhận Bán ${asset.symbol}`}
                            </span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
});

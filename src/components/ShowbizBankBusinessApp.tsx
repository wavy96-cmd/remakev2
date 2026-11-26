import React, { useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  Briefcase,
  Building2,
  Car,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Disc3,
  Home,
  Landmark,
  Plus,
  ReceiptText,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type {
  ArkState,
  PersonalGarageVehicle,
  PersonalRealEstateItem,
  PersonalStudioEquipmentItem,
  ShowbizBankAccountMode,
  ShowbizBusinessCategory,
  ShowbizBusinessVenture,
  ShowbizEconomyState,
  ShowbizPhoneState,
} from '../types/ark';
import {
  SHOWBIZ_BUSINESS_TEMPLATES,
  SHOWBIZ_GARAGE_MARKET,
  SHOWBIZ_REAL_ESTATE_MARKET,
  addPersonalEquipmentItem,
  buyShowbizGarageVehicle,
  buyShowbizRealEstate,
  computeShowbizNetWorthSummary,
  exitShowbizBusinessVenture,
  formatUsd,
  formatVndApprox,
  getBusinessCategoryLabel,
  launchShowbizBusinessVenture,
  recordShowbizBankTransaction,
  removePersonalEquipmentItem,
  sellShowbizGarageVehicle,
  sellShowbizRealEstate,
  settleShowbizBusinessCycle,
  transferBetweenShowbizAccounts,
} from '../utils/showbizEconomy';
import {
  VEHICLE_TYPE_OPTIONS,
  getVehicleTypeLabel,
} from '../utils/characterPreset';
import { getShowbizMcProfile } from '../utils/showbizPhone';

interface ShowbizBankBusinessAppProps {
  state: ArkState;
  phone: ShowbizPhoneState;
  economy: ShowbizEconomyState;
  onUpdateEconomy: (
    updater: (prev: ShowbizEconomyState) => ShowbizEconomyState,
  ) => void;
  onBridgeToStory: (storyPrompt: string) => void;
  onShowBanner?: (text: string, type?: 'info' | 'err') => void;
}

type BankActionDrawer = 'none' | 'record' | 'transfer' | 'new_venture';
type BankInnerTab = 'ventures' | 'assets' | 'ledger';

export const ShowbizBankBusinessApp: React.FC<ShowbizBankBusinessAppProps> = React.memo(({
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
  const [accountMode, setAccountMode] =
    useState<ShowbizBankAccountMode>('personal');
  const [innerTab, setInnerTab] = useState<BankInnerTab>('ventures');
  const [drawer, setDrawer] = useState<BankActionDrawer>('none');
  const [ledgerFilter, setLedgerFilter] = useState<'all' | 'personal' | 'company'>('all');
  const [ledgerExpanded, setLedgerExpanded] = useState(false);

  // Record income/expense form
  const [txDir, setTxDir] = useState<'in' | 'out'>('in');
  const [txAmount, setTxAmount] = useState('15000');
  const [txTitle, setTxTitle] = useState('');
  const [txNote, setTxNote] = useState('');

  // Internal transfer form
  const [transferAmount, setTransferAmount] = useState('20000');

  // New business venture form (sample investment templates collapsed by default to keep vertical density sleek)
  const [templatesExpanded, setTemplatesExpanded] = useState(false);
  const [ventureCategory, setVentureCategory] =
    useState<ShowbizBusinessCategory>('music_project');
  const [ventureName, setVentureName] = useState('');
  const [ventureCapital, setVentureCapital] = useState('30000');

  // Real Estate / Garage / Equipment quick drawers inside BĐS & Garage tab
  const [assetSubView, setAssetSubView] = useState<'realestate' | 'garage' | 'equipment'>('realestate');
  const [showReMarket, setShowReMarket] = useState(false);
  const [showCarMarket, setShowCarMarket] = useState(false);
  const [carMarketFilter, setCarMarketFilter] = useState<
    'all' | PersonalGarageVehicle['vehicleType']
  >('all');
  const [newEqName, setNewEqName] = useState('');
  const [newEqCat, setNewEqCat] =
    useState<PersonalStudioEquipmentItem['category']>('studio');
  const [newEqValue, setNewEqValue] = useState('15000');

  const netWorth = useMemo(
    () => computeShowbizNetWorthSummary(economy),
    [economy],
  );

  const ownedRealEstate = economy.realEstate || [];
  const ownedGarage = economy.garage || [];
  const ownedEquipment = economy.equipmentCatalog || [];
  const totalAssetItemCount =
    ownedRealEstate.length + ownedGarage.length + ownedEquipment.length;

  const activeBalance =
    accountMode === 'company'
      ? economy.companyBalanceUsd
      : economy.personalBalanceUsd;

  const selectedTemplate = useMemo(
    () =>
      SHOWBIZ_BUSINESS_TEMPLATES.find((t) => t.category === ventureCategory) ||
      SHOWBIZ_BUSINESS_TEMPLATES[0],
    [ventureCategory],
  );

  const visibleTransactions = useMemo(() => {
    if (ledgerFilter === 'all') return economy.transactions;
    return economy.transactions.filter((t) => t.account === ledgerFilter);
  }, [economy.transactions, ledgerFilter]);

  const displayedTransactions = ledgerExpanded
    ? visibleTransactions.slice(0, 40)
    : visibleTransactions.slice(0, 8);

  const handleSelectTemplate = (tpl: (typeof SHOWBIZ_BUSINESS_TEMPLATES)[number]) => {
    setVentureCategory(tpl.category);
    setVentureName(tpl.name);
    setVentureCapital(String(tpl.minCapitalUsd));
    setTemplatesExpanded(false);
  };

  const handleRecordTx = () => {
    const res = recordShowbizBankTransaction(economy, {
      account: accountMode,
      direction: txDir,
      amountUsd: Number(txAmount),
      title: txTitle,
      note: txNote,
      type: txDir === 'in' ? 'income' : 'expense',
    });
    if (!res.ok) {
      onShowBanner?.(res.error, 'err');
      return;
    }
    onUpdateEconomy(() => res.nextEconomy);
    setTxTitle('');
    setTxNote('');
    setDrawer('none');
    onShowBanner?.('Đã ghi nhận giao dịch vào sổ ngân hàng.', 'info');
  };

  const handleTransfer = () => {
    const res = transferBetweenShowbizAccounts(
      economy,
      accountMode,
      Number(transferAmount),
    );
    if (!res.ok) {
      onShowBanner?.(res.error, 'err');
      return;
    }
    onUpdateEconomy(() => res.nextEconomy);
    setDrawer('none');
    onShowBanner?.(
      accountMode === 'personal'
        ? `Đã chuyển ${formatUsd(Number(transferAmount))} sang quỹ ${economy.companyName}.`
        : `Đã rút ${formatUsd(Number(transferAmount))} về Tài khoản cá nhân.`,
      'info',
    );
  };

  const handleLaunchVenture = () => {
    const tpl = SHOWBIZ_BUSINESS_TEMPLATES.find(
      (t) => t.category === ventureCategory,
    );
    const res = launchShowbizBusinessVenture(economy, {
      name: ventureName || tpl?.name || 'Dự án Showbiz mới',
      category: ventureCategory,
      account: accountMode,
      capitalUsd: Number(ventureCapital),
      monthlyYieldPct: tpl?.defaultYieldPct,
      riskLevel: tpl?.riskLevel,
    });
    if (!res.ok) {
      onShowBanner?.(res.error, 'err');
      return;
    }
    onUpdateEconomy(() => res.nextEconomy);
    setVentureName('');
    setTemplatesExpanded(false);
    setDrawer('none');
    setInnerTab('ventures');
    onShowBanner?.(
      `Đã khởi chạy dự án "${res.venture.name}" (${formatUsd(res.venture.investedUsd)}).`,
      'info',
    );
  };

  const handleSettleVenture = (venture: ShowbizBusinessVenture) => {
    const res = settleShowbizBusinessCycle(state, phone, economy, venture.id);
    if (!res.ok) {
      onShowBanner?.(res.error, 'err');
      return;
    }
    onUpdateEconomy(() => res.nextEconomy);
    onShowBanner?.(
      `Chốt kỳ "${venture.name}": ${formatUsd(res.netUsd, { signed: true })} — ${res.impactNote}.`,
      res.netUsd >= 0 ? 'info' : 'err',
    );
  };

  const handleExitVenture = (venture: ShowbizBusinessVenture) => {
    const res = exitShowbizBusinessVenture(economy, venture.id);
    if (!res.ok) {
      onShowBanner?.(res.error, 'err');
      return;
    }
    onUpdateEconomy(() => res.nextEconomy);
    onShowBanner?.(
      `Đã thoái vốn "${venture.name}", thu hồi ${formatUsd(res.payoutUsd)} về tài khoản.`,
      'info',
    );
  };

  const handleBridgeVenture = (venture: ShowbizBusinessVenture) => {
    onBridgeToStory(
      `[Cập nhật từ Điện thoại Showbiz — Ngân hàng & Kinh doanh]\nDự án "${venture.name}" (${getBusinessCategoryLabel(venture.category)}) hiện định giá ${formatUsd(venture.valuationUsd)}, đã chốt ${venture.cyclesSettled} kỳ với tổng lãi/lỗ ${formatUsd(venture.totalProfitUsd, { signed: true })}. ${venture.lastStoryImpact ? `Tình hình gần nhất: ${venture.lastStoryImpact}. ` : ''}Hãy đưa kết quả kinh doanh này vào mạch truyện hiện tại một cách tự nhiên.`,
    );
  };

  const handleBuyMarketRealEstate = (
    item: (typeof SHOWBIZ_REAL_ESTATE_MARKET)[number],
  ) => {
    const res = buyShowbizRealEstate(
      economy,
      {
        name: item.name,
        propertyType: item.propertyType,
        location: item.location,
        priceUsd: item.marketPriceUsd,
        monthlyIncomeUsd: item.monthlyIncomeUsd,
        note: item.note,
      },
      accountMode,
    );
    if (!res.ok || !res.nextEconomy) {
      onShowBanner?.(res.error || 'Không thể mua BĐS.', 'err');
      return;
    }
    onUpdateEconomy(() => res.nextEconomy!);
    setShowReMarket(false);
    onShowBanner?.(
      `Đã mua BĐS "${item.name}" (${formatUsd(item.marketPriceUsd)}).`,
      'info',
    );
  };

  const handleSellRealEstate = (prop: PersonalRealEstateItem) => {
    const res = sellShowbizRealEstate(economy, prop.id, accountMode);
    if (!res.ok || !res.nextEconomy) {
      onShowBanner?.(res.error || 'Không thể bán BĐS.', 'err');
      return;
    }
    onUpdateEconomy(() => res.nextEconomy!);
    onShowBanner?.(
      `Đã bán "${prop.name}", thu về ${formatUsd(res.proceedsUsd || 0)}.`,
      'info',
    );
  };

  const handleBuyMarketCar = (
    car: (typeof SHOWBIZ_GARAGE_MARKET)[number],
  ) => {
    const res = buyShowbizGarageVehicle(
      economy,
      {
        name: car.name,
        brand: car.brand,
        vehicleType: car.vehicleType,
        priceUsd: car.marketPriceUsd,
        color: car.color,
        note: car.note,
      },
      accountMode,
    );
    if (!res.ok || !res.nextEconomy) {
      onShowBanner?.(res.error || 'Không thể mua xe.', 'err');
      return;
    }
    onUpdateEconomy(() => res.nextEconomy!);
    setShowCarMarket(false);
    onShowBanner?.(
      `Đã đưa "${car.name}" vào Garage (${formatUsd(car.marketPriceUsd)}).`,
      'info',
    );
  };

  const handleSellCar = (car: PersonalGarageVehicle) => {
    const res = sellShowbizGarageVehicle(economy, car.id, accountMode);
    if (!res.ok || !res.nextEconomy) {
      onShowBanner?.(res.error || 'Không thể bán xe.', 'err');
      return;
    }
    onUpdateEconomy(() => res.nextEconomy!);
    onShowBanner?.(
      `Đã bán "${car.name}", thu về ${formatUsd(res.proceedsUsd || 0)} (giá thị trường).`,
      'info',
    );
  };

  const handleAddEquipment = () => {
    if (!newEqName.trim()) {
      onShowBanner?.('Nhập tên thiết bị, phòng thu hoặc catalog bản quyền.', 'err');
      return;
    }
    onUpdateEconomy((prev) =>
      addPersonalEquipmentItem(prev, {
        name: newEqName,
        category: newEqCat,
        estimatedValueUsd: Number(newEqValue) || 0,
      }),
    );
    setNewEqName('');
    setNewEqValue('15000');
    onShowBanner?.('Đã thêm vào danh mục Studio / Thiết bị / Catalog.', 'info');
  };

  return (
    <div className="space-y-2.5">
      {/* Compact iOS Bank Card (Personal / Company Toggle + Net Worth Strip) */}
      <div
        className={`relative overflow-hidden rounded-2xl border p-3 shadow-md ${
          accountMode === 'company'
            ? 'border-amber-400/25 bg-gradient-to-br from-[#1f1b14] via-[#171923] to-[#0f172a]'
            : 'border-sky-400/25 bg-gradient-to-br from-[#0e1f3d] via-[#111c33] to-[#0b1220]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl bg-black/35 p-0.5 ring-1 ring-inset ring-white/[0.08]">
            <button
              type="button"
              onClick={() => setAccountMode('personal')}
              className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
                accountMode === 'personal'
                  ? 'bg-sky-500/28 text-sky-50 ring-1 ring-inset ring-sky-400/45'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Wallet className="h-3 w-3 shrink-0" />
              <span>Cá nhân</span>
            </button>
            <button
              type="button"
              onClick={() => setAccountMode('company')}
              className={`inline-flex min-h-[32px] items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition-colors ${
                accountMode === 'company'
                  ? 'bg-amber-500/28 text-amber-50 ring-1 ring-inset ring-amber-400/45'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              <Building2 className="h-3 w-3 shrink-0" />
              <span>Công ty</span>
            </button>
          </div>

          <div className="flex items-center gap-1 text-[10.5px] font-medium text-slate-300 tabular-nums">
            <CreditCard className="h-3 w-3 text-slate-400" />
            <span>•••• {economy.bankCardLast4}</span>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
          <div className="min-w-0">
            <div className="truncate text-[10.5px] font-medium text-slate-400">
              {accountMode === 'company'
                ? `Doanh nghiệp · ${economy.companyName}`
                : `Tài khoản chính · ${mc.name}`}
            </div>
            <div className="text-xl font-bold tracking-tight text-white tabular-nums sm:text-2xl">
              {formatUsd(activeBalance)}
            </div>
          </div>
          <div className="text-[11px] font-medium text-slate-300/85 tabular-nums">
            ≈ {formatVndApprox(activeBalance)}
          </div>
        </div>

        {/* Compact Net Worth Breakdown */}
        <div className="mt-2.5 grid grid-cols-2 gap-x-2.5 gap-y-1.5 border-t border-white/[0.08] pt-2 sm:grid-cols-4">
          <div className="min-w-0">
            <div className="truncate text-[10px] text-slate-400">Tài sản ròng</div>
            <div className="truncate text-[11.5px] font-bold text-emerald-300 tabular-nums">
              {formatUsd(netWorth.totalNetWorthUsd, { compact: true })}
            </div>
          </div>
          <div className="min-w-0">
            <div className="truncate text-[10px] text-slate-400">BĐS · Garage</div>
            <div className="truncate text-[11.5px] font-bold text-violet-200 tabular-nums">
              {formatUsd(netWorth.personalAssetsValueUsd, { compact: true })}
            </div>
          </div>
          <div className="min-w-0">
            <div className="truncate text-[10px] text-slate-400">Cổ phiếu · Coin</div>
            <div className="truncate text-[11.5px] font-bold text-sky-200 tabular-nums">
              {formatUsd(netWorth.portfolioValueUsd, { compact: true })}
            </div>
          </div>
          <div className="min-w-0">
            <div className="truncate text-[10px] text-slate-400">Dự án KD</div>
            <div className="truncate text-[11.5px] font-bold text-amber-200 tabular-nums">
              {formatUsd(netWorth.businessEquityUsd, { compact: true })}
            </div>
          </div>
        </div>
      </div>

      {/* Compact Quick Banking Actions */}
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={() => {
            setTemplatesExpanded(false);
            setDrawer((d) => (d === 'new_venture' ? 'none' : 'new_venture'));
          }}
          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold ring-1 ring-inset transition-colors ${
            drawer === 'new_venture'
              ? 'bg-emerald-500/24 text-emerald-100 ring-emerald-400/45'
              : 'bg-[#11192a] text-slate-200 ring-white/[0.08] hover:bg-[#17233a]'
          }`}
        >
          <Plus className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
          <span className="truncate">Mở dự án</span>
        </button>

        <button
          type="button"
          onClick={() => setDrawer((d) => (d === 'record' ? 'none' : 'record'))}
          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold ring-1 ring-inset transition-colors ${
            drawer === 'record'
              ? 'bg-sky-500/24 text-sky-100 ring-sky-400/45'
              : 'bg-[#11192a] text-slate-200 ring-white/[0.08] hover:bg-[#17233a]'
          }`}
        >
          <Landmark className="h-3.5 w-3.5 shrink-0 text-sky-300" />
          <span className="truncate">Thu / Chi</span>
        </button>

        <button
          type="button"
          onClick={() =>
            setDrawer((d) => (d === 'transfer' ? 'none' : 'transfer'))
          }
          className={`flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-semibold ring-1 ring-inset transition-colors ${
            drawer === 'transfer'
              ? 'bg-amber-500/24 text-amber-100 ring-amber-400/45'
              : 'bg-[#11192a] text-slate-200 ring-white/[0.08] hover:bg-[#17233a]'
          }`}
        >
          <ArrowLeftRight className="h-3.5 w-3.5 shrink-0 text-amber-300" />
          <span className="truncate">Chuyển quỹ</span>
        </button>
      </div>

      {/* Collapsible Drawer: Launch New Showbiz/Modern Business Venture (Templates collapsed by default!) */}
      {drawer === 'new_venture' && (
        <div className="space-y-2.5 rounded-2xl border border-emerald-400/25 bg-[#0f1829] p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <span className="text-xs font-bold text-slate-100">
                Mở dự án mới (quỹ {accountMode === 'company' ? 'Công ty' : 'Cá nhân'})
              </span>
              <div className="text-[10.5px] text-slate-400 tabular-nums">
                Loại: <span className="text-emerald-300">{selectedTemplate.categoryLabel}</span> · ~{selectedTemplate.defaultYieldPct}%/kỳ
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setTemplatesExpanded((v) => !v)}
                className="inline-flex min-h-[32px] items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 text-[11px] font-semibold text-emerald-200 ring-1 ring-inset ring-emerald-400/25 hover:bg-white/[0.1]"
              >
                <span>Gói mẫu ({SHOWBIZ_BUSINESS_TEMPLATES.length})</span>
                {templatesExpanded ? (
                  <ChevronUp className="h-3.5 w-3.5 shrink-0" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5 shrink-0" />
                )}
              </button>
              <button
                type="button"
                onClick={() => setDrawer('none')}
                className="px-1.5 text-[11px] font-medium text-slate-400 hover:text-slate-200"
              >
                Đóng
              </button>
            </div>
          </div>

          {/* Compact category selector strip when full template cards are collapsed */}
          {!templatesExpanded ? (
            <div className="no-scrollbar flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {SHOWBIZ_BUSINESS_TEMPLATES.map((tpl) => {
                const active = ventureCategory === tpl.category;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleSelectTemplate(tpl)}
                    className={`min-h-[32px] shrink-0 rounded-lg px-2.5 text-[11px] font-semibold ring-1 ring-inset transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-emerald-500/20 text-emerald-100 ring-emerald-400/45'
                        : 'bg-[#0a101e] text-slate-300 ring-white/[0.08] hover:bg-white/[0.05]'
                    }`}
                  >
                    {tpl.categoryLabel}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {SHOWBIZ_BUSINESS_TEMPLATES.map((tpl) => {
                const selected = ventureCategory === tpl.category;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => handleSelectTemplate(tpl)}
                    className={`rounded-xl p-2 text-left ring-1 ring-inset transition-colors ${
                      selected
                        ? 'bg-emerald-500/18 ring-emerald-400/45'
                        : 'bg-[#0a101e] ring-white/[0.07] hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-[11.5px] font-bold text-slate-100">
                        {tpl.name}
                      </span>
                      <span className="shrink-0 text-[10px] font-semibold text-emerald-300 tabular-nums">
                        ~{tpl.defaultYieldPct}%
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[10px] text-slate-400 tabular-nums">
                      Vốn {formatUsd(tpl.minCapitalUsd)} · {tpl.summary}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={ventureName}
              onChange={(e) => setVentureName(e.target.value)}
              placeholder={`Tên dự án (VD: ${selectedTemplate.name})`}
              className="min-h-[38px] w-full rounded-xl bg-[#0a101e] px-3 text-xs text-slate-100 placeholder:text-slate-500 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-emerald-400/50"
            />
            <div className="flex items-center gap-1.5">
              <input
                type="number"
                min="1000"
                step="1000"
                value={ventureCapital}
                onChange={(e) => setVentureCapital(e.target.value)}
                placeholder="Vốn (USD)"
                className="min-h-[38px] min-w-0 flex-1 rounded-xl bg-[#0a101e] px-3 text-xs font-semibold text-slate-100 tabular-nums ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-emerald-400/50"
              />
              <button
                type="button"
                onClick={handleLaunchVenture}
                className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-emerald-500/28 px-3.5 text-xs font-bold text-emerald-50 ring-1 ring-inset ring-emerald-400/45 hover:bg-emerald-500/38 whitespace-nowrap"
              >
                <Briefcase className="h-3.5 w-3.5 shrink-0" />
                <span>Giải ngân</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Collapsible Drawer: Manual Income / Expense */}
      {drawer === 'record' && (
        <div className="space-y-2 rounded-2xl border border-sky-400/25 bg-[#0f1829] p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-100">
              Ghi nhận dòng tiền ({accountMode === 'company' ? 'Công ty' : 'Cá nhân'})
            </span>
            <div className="inline-flex rounded-lg bg-[#080d18] p-0.5 ring-1 ring-inset ring-white/[0.08]">
              <button
                type="button"
                onClick={() => setTxDir('in')}
                className={`min-h-[28px] rounded-md px-2 text-[11px] font-semibold ${
                  txDir === 'in'
                    ? 'bg-emerald-500/24 text-emerald-100'
                    : 'text-slate-400'
                }`}
              >
                Tiền vào (+)
              </button>
              <button
                type="button"
                onClick={() => setTxDir('out')}
                className={`min-h-[28px] rounded-md px-2 text-[11px] font-semibold ${
                  txDir === 'out'
                    ? 'bg-rose-500/24 text-rose-100'
                    : 'text-slate-400'
                }`}
              >
                Chi ra (-)
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={txTitle}
              onChange={(e) => setTxTitle(e.target.value)}
              placeholder="Nội dung (VD: Ký đại sứ thương hiệu...)"
              className="min-h-[38px] w-full rounded-xl bg-[#0a101e] px-3 text-xs text-slate-100 placeholder:text-slate-500 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-sky-400/50"
            />
            <input
              type="number"
              min="1"
              step="100"
              value={txAmount}
              onChange={(e) => setTxAmount(e.target.value)}
              placeholder="Số tiền USD"
              className="min-h-[38px] w-full rounded-xl bg-[#0a101e] px-3 text-xs font-semibold text-slate-100 tabular-nums ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-sky-400/50"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="text"
              value={txNote}
              onChange={(e) => setTxNote(e.target.value)}
              placeholder="Ghi chú thêm (tùy chọn)"
              className="min-h-[38px] min-w-0 flex-1 rounded-xl bg-[#0a101e] px-3 text-xs text-slate-100 placeholder:text-slate-500 ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-sky-400/50"
            />
            <button
              type="button"
              onClick={handleRecordTx}
              className="inline-flex min-h-[38px] shrink-0 items-center rounded-xl bg-sky-500/26 px-3.5 text-xs font-bold text-sky-50 ring-1 ring-inset ring-sky-400/45 hover:bg-sky-500/36"
            >
              Xác nhận
            </button>
          </div>
        </div>
      )}

      {/* Collapsible Drawer: Internal Transfer Personal <-> Company */}
      {drawer === 'transfer' && (
        <div className="space-y-2 rounded-2xl border border-amber-400/25 bg-[#0f1829] p-3">
          <div className="text-xs font-bold text-slate-100">
            {accountMode === 'personal'
              ? `Chuyển vốn từ Cá nhân → ${economy.companyName}`
              : `Rút tiền từ ${economy.companyName} → Tài khoản Cá nhân`}
          </div>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min="100"
              step="500"
              value={transferAmount}
              onChange={(e) => setTransferAmount(e.target.value)}
              placeholder="Số tiền USD"
              className="min-h-[38px] min-w-0 flex-1 rounded-xl bg-[#0a101e] px-3 text-xs font-semibold text-slate-100 tabular-nums ring-1 ring-inset ring-white/[0.1] focus:outline-none focus:ring-amber-400/50"
            />
            <button
              type="button"
              onClick={handleTransfer}
              className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl bg-amber-500/26 px-3.5 text-xs font-bold text-amber-50 ring-1 ring-inset ring-amber-400/45 hover:bg-amber-500/36"
            >
              <ArrowLeftRight className="h-3.5 w-3.5 shrink-0" />
              <span>Chuyển ngay</span>
            </button>
          </div>
        </div>
      )}

      {/* Inner Switch: Dự án / BĐS & Garage / Sao kê */}
      <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#090f1d] p-1 ring-1 ring-inset ring-white/[0.07]">
        <button
          type="button"
          onClick={() => setInnerTab('ventures')}
          className={`flex min-h-[38px] items-center justify-center gap-1 rounded-lg px-1.5 text-[11.5px] font-semibold transition-colors ${
            innerTab === 'ventures'
              ? 'bg-sky-500/22 text-sky-100 ring-1 ring-inset ring-sky-400/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Briefcase className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Dự án ({economy.ventures.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setInnerTab('assets')}
          className={`flex min-h-[38px] items-center justify-center gap-1 rounded-lg px-1.5 text-[11.5px] font-semibold transition-colors ${
            innerTab === 'assets'
              ? 'bg-violet-500/24 text-violet-100 ring-1 ring-inset ring-violet-400/45'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <Home className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">BĐS·Xe ({totalAssetItemCount})</span>
        </button>
        <button
          type="button"
          onClick={() => setInnerTab('ledger')}
          className={`flex min-h-[38px] items-center justify-center gap-1 rounded-lg px-1.5 text-[11.5px] font-semibold transition-colors ${
            innerTab === 'ledger'
              ? 'bg-sky-500/22 text-sky-100 ring-1 ring-inset ring-sky-400/40'
              : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          <ReceiptText className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">Sao kê ({economy.transactions.length})</span>
        </button>
      </div>

      {/* PERSONAL ASSETS: BĐS, GARAGE & STUDIO/CATALOG */}
      {innerTab === 'assets' && (
        <div className="space-y-2.5">
          {/* Sub-tabs */}
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#0d1424] p-1 ring-1 ring-inset ring-white/[0.06]">
            <button
              type="button"
              onClick={() => setAssetSubView('realestate')}
              className={`flex min-h-[34px] items-center justify-center gap-1 rounded-lg text-[11px] font-semibold ${
                assetSubView === 'realestate'
                  ? 'bg-emerald-500/22 text-emerald-100 ring-1 ring-inset ring-emerald-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Home className="h-3 w-3 shrink-0" />
              <span>BĐS ({ownedRealEstate.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setAssetSubView('garage')}
              className={`flex min-h-[34px] items-center justify-center gap-1 rounded-lg text-[11px] font-semibold ${
                assetSubView === 'garage'
                  ? 'bg-amber-500/22 text-amber-100 ring-1 ring-inset ring-amber-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Car className="h-3 w-3 shrink-0" />
              <span>Garage ({ownedGarage.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setAssetSubView('equipment')}
              className={`flex min-h-[34px] items-center justify-center gap-1 rounded-lg text-[11px] font-semibold ${
                assetSubView === 'equipment'
                  ? 'bg-sky-500/22 text-sky-100 ring-1 ring-inset ring-sky-400/40'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Disc3 className="h-3 w-3 shrink-0" />
              <span>Studio ({ownedEquipment.length})</span>
            </button>
          </div>

          {/* REAL ESTATE SECTION */}
          {assetSubView === 'realestate' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="text-[11px] text-slate-300">
                  Tổng giá trị BĐS:{' '}
                  <span className="font-bold text-emerald-300 tabular-nums">
                    {formatUsd(netWorth.realEstateValueUsd)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowReMarket((v) => !v)}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-emerald-500/20 px-2.5 text-[11px] font-semibold text-emerald-100 ring-1 ring-inset ring-emerald-400/40 hover:bg-emerald-500/30"
                >
                  <Plus className="h-3 w-3 shrink-0" />
                  <span>{showReMarket ? 'Đóng sàn BĐS' : 'Sàn BĐS thực tế'}</span>
                </button>
              </div>

              {showReMarket && (
                <div className="space-y-1.5 rounded-2xl border border-emerald-400/25 bg-[#0e1a27]/95 p-2.5">
                  <div className="text-[11px] font-semibold text-emerald-200">
                    Bất động sản thị trường (Thanh toán từ {accountMode === 'company' ? 'Quỹ công ty' : 'TK Cá nhân'})
                  </div>
                  {SHOWBIZ_REAL_ESTATE_MARKET.map((mkt) => (
                    <div
                      key={mkt.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-black/25 p-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11.5px] font-bold text-slate-100">
                          {mkt.name}
                        </div>
                        <div className="truncate text-[10px] text-slate-400">
                          {mkt.location} · Thuê ~{formatUsd(mkt.monthlyIncomeUsd)}/tháng
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleBuyMarketRealEstate(mkt)}
                        className="shrink-0 rounded-lg bg-emerald-500/25 px-2.5 py-1.5 text-[10.5px] font-bold text-emerald-100 ring-1 ring-inset ring-emerald-400/40 hover:bg-emerald-500/35 tabular-nums"
                      >
                        Mua {formatUsd(mkt.marketPriceUsd, { compact: true })}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {ownedRealEstate.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.07] bg-[#101829]/95 p-4 text-center text-xs text-slate-400">
                  Chưa sở hữu BĐS nào. Nạp file nhân vật có sẵn BĐS hoặc mở “Sàn BĐS thực tế” để mua.
                </div>
              ) : (
                ownedRealEstate.map((prop) => (
                  <div
                    key={prop.id}
                    className="space-y-1.5 rounded-2xl border border-white/[0.08] bg-[#101829]/95 p-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12px] font-bold text-slate-50">
                          {prop.name}
                        </div>
                        <div className="truncate text-[10.5px] text-slate-400">
                          {prop.location}
                          {prop.monthlyIncomeUsd
                            ? ` · Dòng tiền ${formatUsd(prop.monthlyIncomeUsd)}/tháng`
                            : ''}
                        </div>
                      </div>
                      <div className="shrink-0 text-right text-[12px] font-bold text-emerald-300 tabular-nums">
                        {formatUsd(prop.estimatedValueUsd)}
                      </div>
                    </div>
                    {prop.note && (
                      <p className="text-[10.5px] text-slate-300/85">{prop.note}</p>
                    )}
                    <div className="flex items-center justify-between gap-1.5 border-t border-white/[0.06] pt-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onBridgeToStory(
                            `[Cập nhật từ Showbiz Phone — Tài sản BĐS]\n${mc.name} đang sở hữu "${prop.name}" tại ${prop.location} (định giá thị trường ${formatUsd(prop.estimatedValueUsd)}). Hãy lồng ghép bối cảnh/sinh hoạt liên quan đến bất động sản này vào mạch truyện hiện tại một cách tự nhiên.`,
                          )
                        }
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-white/[0.05] px-2 text-[10.5px] font-semibold text-slate-200 ring-1 ring-inset ring-white/[0.08] hover:bg-white/[0.1]"
                      >
                        <ArrowUpRight className="h-3 w-3 text-emerald-300" />
                        <span>Đưa vào truyện</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSellRealEstate(prop)}
                        className="inline-flex min-h-[30px] items-center rounded-lg bg-rose-500/15 px-2.5 text-[10.5px] font-semibold text-rose-200 ring-1 ring-inset ring-rose-400/30 hover:bg-rose-500/25"
                      >
                        Bán lại
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* GARAGE SECTION */}
          {assetSubView === 'garage' && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2 px-0.5">
                <div className="text-[11px] text-slate-300">
                  Tổng giá trị Garage:{' '}
                  <span className="font-bold text-amber-300 tabular-nums">
                    {formatUsd(netWorth.garageValueUsd)}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowCarMarket((v) => !v)}
                  className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 text-[11px] font-semibold text-amber-100 ring-1 ring-inset ring-amber-400/40 hover:bg-amber-500/30"
                >
                  <Plus className="h-3 w-3 shrink-0" />
                  <span>{showCarMarket ? 'Đóng Showroom' : 'Showroom xe'}</span>
                </button>
              </div>

              {showCarMarket && (
                <div className="space-y-2 rounded-2xl border border-amber-400/25 bg-[#1b1812]/95 p-2.5">
                  <div className="text-[11px] font-semibold text-amber-200">
                    Web Bán Xe / Showroom giá thị trường thực tế
                  </div>
                  <div className="no-scrollbar flex items-center gap-1 overflow-x-auto pb-0.5">
                    <button
                      type="button"
                      onClick={() => setCarMarketFilter('all')}
                      className={`shrink-0 rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                        carMarketFilter === 'all'
                          ? 'bg-amber-500/28 text-amber-50 ring-1 ring-inset ring-amber-400/50'
                          : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                      }`}
                    >
                      Tất cả ({SHOWBIZ_GARAGE_MARKET.length})
                    </button>
                    {VEHICLE_TYPE_OPTIONS.filter(
                      (opt) =>
                        opt.value === 'luxury_coupe' ||
                        SHOWBIZ_GARAGE_MARKET.some((c) => c.vehicleType === opt.value),
                    ).map((opt) => {
                      const count = SHOWBIZ_GARAGE_MARKET.filter(
                        (c) => c.vehicleType === opt.value,
                      ).length;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setCarMarketFilter(opt.value)}
                          className={`shrink-0 rounded-lg px-2 py-1 text-[10.5px] font-semibold transition-colors ${
                            carMarketFilter === opt.value
                              ? 'bg-amber-500/28 text-amber-50 ring-1 ring-inset ring-amber-400/50'
                              : 'bg-white/[0.04] text-slate-300 hover:bg-white/[0.08]'
                          }`}
                        >
                          {opt.label} ({count})
                        </button>
                      );
                    })}
                  </div>
                  {SHOWBIZ_GARAGE_MARKET.filter(
                    (car) =>
                      carMarketFilter === 'all' ||
                      car.vehicleType === carMarketFilter,
                  ).map((car) => (
                    <div
                      key={car.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.06] bg-black/25 p-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11.5px] font-bold text-slate-100">
                          {car.name}
                        </div>
                        <div className="truncate text-[10px] text-slate-400">
                          {getVehicleTypeLabel(car.vehicleType)} · {car.brand} · {car.color}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleBuyMarketCar(car)}
                        className="shrink-0 rounded-lg bg-amber-500/25 px-2.5 py-1.5 text-[10.5px] font-bold text-amber-100 ring-1 ring-inset ring-amber-400/40 hover:bg-amber-500/35 tabular-nums"
                      >
                        Mua {formatUsd(car.marketPriceUsd, { compact: true })}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {ownedGarage.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.07] bg-[#101829]/95 p-4 text-center text-xs text-slate-400">
                  Garage đang trống. Nạp file nhân vật có sẵn xe hoặc mở “Showroom xe” để mua.
                </div>
              ) : (
                ownedGarage.map((car) => (
                  <div
                    key={car.id}
                    className="space-y-1.5 rounded-2xl border border-white/[0.08] bg-[#101829]/95 p-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[12px] font-bold text-slate-50">
                          {car.name}
                        </div>
                        <div className="truncate text-[10.5px] text-slate-400">
                          {getVehicleTypeLabel(car.vehicleType)} · {car.brand}
                          {car.color ? ` · ${car.color}` : ''}
                          {car.plateNumber ? ` · Biển ${car.plateNumber}` : ''}
                        </div>
                      </div>
                      <div className="shrink-0 text-right text-[12px] font-bold text-amber-300 tabular-nums">
                        {formatUsd(car.estimatedValueUsd)}
                      </div>
                    </div>
                    {car.note && (
                      <p className="text-[10.5px] text-slate-300/85">{car.note}</p>
                    )}
                    <div className="flex items-center justify-between gap-1.5 border-t border-white/[0.06] pt-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onBridgeToStory(
                            `[Cập nhật từ Showbiz Phone — Garage]\n${mc.name} lấy chiếc ${car.name}${car.color ? ` màu ${car.color}` : ''} từ garage riêng để di chuyển cho lịch trình tiếp theo. Hãy đưa chi tiết này vào mạch truyện tự nhiên.`,
                          )
                        }
                        className="inline-flex min-h-[30px] items-center gap-1 rounded-lg bg-white/[0.05] px-2 text-[10.5px] font-semibold text-slate-200 ring-1 ring-inset ring-white/[0.08] hover:bg-white/[0.1]"
                      >
                        <ArrowUpRight className="h-3 w-3 text-amber-300" />
                        <span>Đưa vào truyện</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSellCar(car)}
                        className="inline-flex min-h-[30px] items-center rounded-lg bg-rose-500/15 px-2.5 text-[10.5px] font-semibold text-rose-200 ring-1 ring-inset ring-rose-400/30 hover:bg-rose-500/25"
                      >
                        Sang nhượng
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* STUDIO / EQUIPMENT / CATALOG SECTION */}
          {assetSubView === 'equipment' && (
            <div className="space-y-2">
              <div className="rounded-2xl border border-white/[0.08] bg-[#101829]/95 p-2.5 space-y-2">
                <div className="text-[11px] font-semibold text-sky-200">
                  Thêm Thiết bị / Studio / Catalog bản quyền
                </div>
                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                  <input
                    type="text"
                    value={newEqName}
                    onChange={(e) => setNewEqName(e.target.value)}
                    placeholder="VD: Phòng thu Neve 88R, Catalog 12 Master..."
                    className="sm:col-span-2 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder-slate-500 focus:border-sky-400/50 focus:outline-none"
                  />
                  <select
                    value={newEqCat}
                    onChange={(e) =>
                      setNewEqCat(
                        e.target.value as PersonalStudioEquipmentItem['category'],
                      )
                    }
                    className="rounded-lg border border-white/10 bg-[#0b1322] px-2 py-1.5 text-[11px] text-slate-100 focus:border-sky-400/50 focus:outline-none"
                  >
                    <option value="studio">Studio</option>
                    <option value="equipment">Thiết bị</option>
                    <option value="catalog">Catalog nhạc</option>
                    <option value="instrument">Nhạc cụ</option>
                    <option value="rights">Bản quyền</option>
                    <option value="other">Khác</option>
                  </select>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    value={newEqValue}
                    onChange={(e) => setNewEqValue(e.target.value)}
                    placeholder="Giá trị ước tính (USD)"
                    className="flex-1 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-[11.5px] text-slate-100 placeholder-slate-500 focus:border-sky-400/50 focus:outline-none tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleAddEquipment}
                    className="inline-flex min-h-[34px] shrink-0 items-center gap-1 rounded-lg bg-sky-500/24 px-3 text-[11px] font-bold text-sky-100 ring-1 ring-inset ring-sky-400/40 hover:bg-sky-500/35"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Thêm</span>
                  </button>
                </div>
              </div>

              {ownedEquipment.length === 0 ? (
                <div className="rounded-2xl border border-white/[0.07] bg-[#101829]/95 p-4 text-center text-xs text-slate-400">
                  Chưa có thiết bị / phòng thu / catalog nào được khai báo.
                </div>
              ) : (
                ownedEquipment.map((eq) => (
                  <div
                    key={eq.id}
                    className="flex items-center justify-between gap-2 rounded-2xl border border-white/[0.08] bg-[#101829]/95 p-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[12px] font-bold text-slate-100">
                        {eq.name}
                      </div>
                      <div className="text-[10.5px] text-slate-400 tabular-nums">
                        {eq.category.toUpperCase()} · {formatUsd(eq.estimatedValueUsd)}
                        {eq.note ? ` · ${eq.note}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateEconomy((prev) =>
                          removePersonalEquipmentItem(prev, eq.id),
                        )
                      }
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-500/15 hover:text-rose-300"
                      title="Xóa mục này"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}

      {/* COMPACT VENTURES LIST */}
      {innerTab === 'ventures' && (
        <div className="space-y-2">
          {economy.ventures.length === 0 ? (
            <div className="rounded-2xl border border-white/[0.07] bg-[#101829]/95 p-4 text-center text-xs text-slate-400">
              Chưa có dự án nào. Bấm “Mở dự án” để khởi tạo MV, thương hiệu thời trang, studio hoặc sự kiện.
            </div>
          ) : (
            economy.ventures.map((v) => {
              const isExited = v.status === 'exited';
              const profitPos = v.totalProfitUsd >= 0;
              return (
                <div
                  key={v.id}
                  className={`space-y-2 rounded-2xl border p-2.5 sm:p-3 ${
                    isExited
                      ? 'border-white/[0.06] bg-[#0d1422]/80 opacity-75'
                      : 'border-white/[0.08] bg-[#101829]/95'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <h4 className="truncate text-[12.5px] font-bold text-slate-50">
                          {v.name}
                        </h4>
                        <span className="text-[10px] font-medium text-sky-300">
                          {getBusinessCategoryLabel(v.category)}
                        </span>
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[10.5px] text-slate-400 tabular-nums">
                        <span>{v.account === 'company' ? 'Công ty' : 'Cá nhân'}</span>
                        <span>·</span>
                        <span>Vốn {formatUsd(v.investedUsd, { compact: true })}</span>
                        <span>·</span>
                        <span>{v.cyclesSettled} kỳ</span>
                      </div>
                    </div>

                    <div className="shrink-0 text-right tabular-nums">
                      <div className="text-[12.5px] font-bold text-slate-50">
                        {formatUsd(v.valuationUsd)}
                      </div>
                      <div
                        className={`inline-flex items-center gap-0.5 text-[10.5px] font-semibold ${
                          profitPos ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {profitPos ? (
                          <TrendingUp className="h-3 w-3 shrink-0" />
                        ) : (
                          <TrendingDown className="h-3 w-3 shrink-0" />
                        )}
                        <span>
                          {formatUsd(v.totalProfitUsd, { signed: true })}
                        </span>
                      </div>
                    </div>
                  </div>

                  {v.lastStoryImpact && (
                    <p className="truncate text-[10.5px] text-slate-300/90">
                      {v.lastStoryImpact}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-1.5 border-t border-white/[0.06] pt-2">
                    <button
                      type="button"
                      onClick={() => handleBridgeVenture(v)}
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-white/[0.05] px-2.5 text-[11px] font-semibold text-slate-200 ring-1 ring-inset ring-white/[0.08] hover:bg-white/[0.1]"
                    >
                      <ArrowUpRight className="h-3 w-3 shrink-0 text-emerald-300" />
                      <span>Đưa vào truyện</span>
                    </button>

                    {!isExited ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleExitVenture(v)}
                          className="inline-flex min-h-[34px] items-center rounded-xl bg-white/[0.05] px-2.5 text-[11px] font-semibold text-slate-300 ring-1 ring-inset ring-white/[0.08] hover:bg-rose-500/20 hover:text-rose-100"
                        >
                          Thoái vốn
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSettleVenture(v)}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-xl bg-emerald-500/22 px-2.5 text-[11px] font-bold text-emerald-100 ring-1 ring-inset ring-emerald-400/40 hover:bg-emerald-500/32"
                        >
                          <Sparkles className="h-3 w-3 shrink-0" />
                          <span>Chốt kỳ thu tiền</span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] font-semibold text-slate-400">
                        Đã thoái vốn
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* COMPACT TRANSACTION LEDGER */}
      {innerTab === 'ledger' && (
        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#101829]/95">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-3 py-2">
            <span className="text-[11px] font-semibold text-slate-400">
              Lịch sử giao dịch
            </span>
            <div className="inline-flex items-center gap-1">
              {(
                [
                  { id: 'all', label: 'Tất cả' },
                  { id: 'personal', label: 'Cá nhân' },
                  { id: 'company', label: 'Công ty' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setLedgerFilter(f.id)}
                  className={`min-h-[26px] rounded-lg px-2 text-[10.5px] font-semibold ${
                    ledgerFilter === f.id
                      ? 'bg-sky-500/22 text-sky-100'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-white/[0.05]">
            {displayedTransactions.length === 0 ? (
              <div className="p-4 text-center text-xs text-slate-400">
                Chưa có giao dịch nào trong mục này.
              </div>
            ) : (
              displayedTransactions.map((tx) => {
                const isIn = tx.amountUsd >= 0;
                return (
                  <div
                    key={tx.id}
                    className="flex items-center justify-between gap-2 px-3 py-2"
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2">
                      <div
                        className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${
                          isIn
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-rose-500/15 text-rose-300'
                        }`}
                      >
                        {isIn ? (
                          <ArrowDownLeft className="h-3.5 w-3.5" />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11.5px] font-semibold text-slate-100">
                          {tx.title}
                        </div>
                        <div className="flex items-center gap-1 text-[10px] text-slate-400">
                          <span className="shrink-0">
                            {tx.account === 'company' ? 'Công ty' : 'Cá nhân'}
                          </span>
                          {tx.note && (
                            <>
                              <span>·</span>
                              <span className="truncate">{tx.note}</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div
                      className={`shrink-0 text-right text-[11.5px] font-bold tabular-nums ${
                        isIn ? 'text-emerald-400' : 'text-rose-300'
                      }`}
                    >
                      {formatUsd(tx.amountUsd, { signed: true })}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {visibleTransactions.length > 8 && (
            <button
              type="button"
              onClick={() => setLedgerExpanded((v) => !v)}
              className="flex min-h-[36px] w-full items-center justify-center gap-1 border-t border-white/[0.06] bg-white/[0.02] text-[11px] font-semibold text-sky-300 transition-colors hover:bg-white/[0.05]"
            >
              <span>
                {ledgerExpanded
                  ? 'Thu gọn sao kê'
                  : `Xem thêm ${Math.min(40, visibleTransactions.length) - 8} giao dịch`}
              </span>
              {ledgerExpanded ? (
                <ChevronUp className="h-3.5 w-3.5" />
              ) : (
                <ChevronDown className="h-3.5 w-3.5" />
              )}
            </button>
          )}
        </div>
      )}
    </div>
  );
});

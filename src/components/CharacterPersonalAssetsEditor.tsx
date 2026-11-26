import React, { useMemo, useState } from 'react';
import {
  Car,
  ChevronDown,
  ChevronUp,
  Disc3,
  Home,
  Plus,
  Trash2,
  Wallet,
} from 'lucide-react';
import type {
  CharacterPersonalAssets,
  PersonalGarageVehicle,
  PersonalRealEstateItem,
  PersonalStudioEquipmentItem,
} from '../types/ark';
import {
  VEHICLE_TYPE_OPTIONS,
  computePersonalAssetsTotals,
  formatUsdShort,
  getVehicleTypeLabel,
} from '../utils/characterPreset';

interface CharacterPersonalAssetsEditorProps {
  value: CharacterPersonalAssets;
  onChange: (next: CharacterPersonalAssets) => void;
  defaultExpanded?: boolean;
  compact?: boolean;
}

export const CharacterPersonalAssetsEditor: React.FC<
  CharacterPersonalAssetsEditorProps
> = React.memo(({ value, onChange, defaultExpanded = false, compact = false }) => {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [activeTab, setActiveTab] = useState<'realestate' | 'garage' | 'equipment'>(
    'realestate',
  );

  // Quick add Real Estate
  const [reName, setReName] = useState('');
  const [reLocation, setReLocation] = useState('');
  const [reType, setReType] =
    useState<PersonalRealEstateItem['propertyType']>('penthouse');
  const [rePrice, setRePrice] = useState('1500000');

  // Quick add Vehicle
  const [carName, setCarName] = useState('');
  const [carBrand, setCarBrand] = useState('');
  const [carType, setCarType] =
    useState<PersonalGarageVehicle['vehicleType']>('luxury_sedan');
  const [carPrice, setCarPrice] = useState('220000');
  const [carColor, setCarColor] = useState('');

  // Quick add Studio/Equipment/Catalog
  const [eqName, setEqName] = useState('');
  const [eqCat, setEqCat] =
    useState<PersonalStudioEquipmentItem['category']>('studio');
  const [eqPrice, setEqPrice] = useState('50000');

  const totals = useMemo(() => computePersonalAssetsTotals(value), [value]);

  const handleCashChange = (raw: string) => {
    const num = Math.max(0, Number(raw.replace(/[^0-9.]/g, '')) || 0);
    onChange({
      ...value,
      cashUsd: num,
    });
  };

  const handleNetWorthOverrideChange = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) {
      const next = { ...value };
      delete next.netWorthUsd;
      onChange(next);
      return;
    }
    const num = Math.max(0, Number(trimmed.replace(/[^0-9.]/g, '')) || 0);
    onChange({
      ...value,
      netWorthUsd: num > 0 ? num : undefined,
    });
  };

  const handleAddRealEstate = () => {
    if (!reName.trim()) return;
    const item: PersonalRealEstateItem = {
      id: `re_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: reName.trim().slice(0, 96),
      propertyType: reType,
      location: reLocation.trim().slice(0, 96) || 'Trung tâm thành phố',
      estimatedValueUsd: Math.max(0, Number(rePrice) || 0),
      acquiredAt: Date.now(),
    };
    onChange({
      ...value,
      realEstate: [item, ...(value.realEstate || [])],
    });
    setReName('');
    setReLocation('');
  };

  const handleRemoveRealEstate = (id: string) => {
    onChange({
      ...value,
      realEstate: (value.realEstate || []).filter((item) => item.id !== id),
    });
  };

  const handleAddVehicle = () => {
    if (!carName.trim()) return;
    const item: PersonalGarageVehicle = {
      id: `veh_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: carName.trim().slice(0, 96),
      brand:
        carBrand.trim().slice(0, 48) ||
        carName.trim().split(/\s+/)[0] ||
        'Custom',
      vehicleType: carType,
      estimatedValueUsd: Math.max(0, Number(carPrice) || 0),
      ...(carColor.trim() ? { color: carColor.trim().slice(0, 40) } : {}),
      acquiredAt: Date.now(),
    };
    onChange({
      ...value,
      garage: [item, ...(value.garage || [])],
    });
    setCarName('');
    setCarBrand('');
    setCarColor('');
  };

  const handleRemoveVehicle = (id: string) => {
    onChange({
      ...value,
      garage: (value.garage || []).filter((item) => item.id !== id),
    });
  };

  const handleAddEquipment = () => {
    if (!eqName.trim()) return;
    const item: PersonalStudioEquipmentItem = {
      id: `eq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: eqName.trim().slice(0, 96),
      category: eqCat,
      estimatedValueUsd: Math.max(0, Number(eqPrice) || 0),
    };
    onChange({
      ...value,
      equipmentCatalog: [item, ...(value.equipmentCatalog || [])],
    });
    setEqName('');
  };

  const handleRemoveEquipment = (id: string) => {
    onChange({
      ...value,
      equipmentCatalog: (value.equipmentCatalog || []).filter(
        (item) => item.id !== id,
      ),
    });
  };

  return (
    <div className="rounded-xl border border-emerald-500/20 bg-emerald-950/15 overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left hover:bg-emerald-500/5 transition-colors"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Wallet className="w-4 h-4 text-emerald-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-emerald-200 truncate">
              Tài sản riêng (Tiền mặt · BĐS · Garage · Studio/Catalog)
            </div>
            <div className="text-[11px] text-slate-400 truncate tabular-nums">
              Ròng ~{formatUsdShort(totals.displayNetWorthUsd)} · Tiền mặt{' '}
              {formatUsdShort(totals.cashUsd)} · {value.realEstate.length} BĐS ·{' '}
              {value.garage.length} xe · {value.equipmentCatalog.length} thiết bị
            </div>
          </div>
        </div>
        {expanded ? (
          <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
        ) : (
          <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
        )}
      </button>

      {expanded && (
        <div
          className={`border-t border-emerald-500/15 space-y-3 ${
            compact ? 'p-2.5' : 'p-3'
          }`}
        >
          {/* Cash & Net Worth */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Tiền mặt ban đầu (USD)
              </label>
              <input
                type="number"
                min={0}
                value={value.cashUsd || ''}
                onChange={(e) => handleCashChange(e.target.value)}
                placeholder="VD: 150000"
                className="w-full px-2.5 py-2 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-400 tabular-nums"
              />
            </div>
            <div>
              <label className="block text-[11px] font-medium text-slate-300 mb-1">
                Tổng tài sản ròng (USD · để trống tự cộng)
              </label>
              <input
                type="number"
                min={0}
                value={value.netWorthUsd ?? ''}
                onChange={(e) => handleNetWorthOverrideChange(e.target.value)}
                placeholder={`Tự tính: ${Math.round(totals.computedTotalUsd).toLocaleString('en-US')}`}
                className="w-full px-2.5 py-2 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-400 tabular-nums"
              />
            </div>
          </div>

          {/* Sub-tabs */}
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-[#0a0f1a] p-1 border border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('realestate')}
              className={`flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${
                activeTab === 'realestate'
                  ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-500/35'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Home className="w-3 h-3 shrink-0" />
              <span>BĐS ({value.realEstate.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('garage')}
              className={`flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${
                activeTab === 'garage'
                  ? 'bg-amber-500/20 text-amber-200 border border-amber-500/35'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Car className="w-3 h-3 shrink-0" />
              <span>Garage ({value.garage.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('equipment')}
              className={`flex items-center justify-center gap-1 py-1.5 rounded-md text-[11px] font-semibold transition-colors ${
                activeTab === 'equipment'
                  ? 'bg-sky-500/20 text-sky-200 border border-sky-500/35'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Disc3 className="w-3 h-3 shrink-0" />
              <span>Studio ({value.equipmentCatalog.length})</span>
            </button>
          </div>

          {/* Real Estate Tab */}
          {activeTab === 'realestate' && (
            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={reName}
                  onChange={(e) => setReName(e.target.value)}
                  placeholder="Tên BĐS (VD: Penthouse Beverly Hills)"
                  className="px-2.5 py-1.5 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-400"
                />
                <input
                  type="text"
                  value={reLocation}
                  onChange={(e) => setReLocation(e.target.value)}
                  placeholder="Địa điểm (VD: Los Angeles / Seoul)"
                  className="px-2.5 py-1.5 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-400"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={reType}
                  onChange={(e) =>
                    setReType(
                      e.target.value as PersonalRealEstateItem['propertyType'],
                    )
                  }
                  className="px-2 py-1.5 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 focus:outline-none"
                >
                  <option value="penthouse">Penthouse</option>
                  <option value="villa">Biệt thự</option>
                  <option value="apartment">Căn hộ</option>
                  <option value="studio_building">Tòa nhà Studio</option>
                  <option value="commercial">Mặt bằng KD</option>
                  <option value="land">Đất nền</option>
                  <option value="other">Khác</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={rePrice}
                  onChange={(e) => setRePrice(e.target.value)}
                  placeholder="Giá trị USD"
                  className="flex-1 min-w-[110px] px-2.5 py-1.5 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 focus:outline-none tabular-nums"
                />
                <button
                  type="button"
                  onClick={handleAddRealEstate}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-semibold text-emerald-200"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm BĐS</span>
                </button>
              </div>
              {value.realEstate.length > 0 && (
                <div className="space-y-1.5">
                  {value.realEstate.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0b111d] border border-slate-800 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-100 truncate">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate tabular-nums">
                          {item.location} · {formatUsdShort(item.estimatedValueUsd)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveRealEstate(item.id)}
                        className="p-1 text-slate-400 hover:text-rose-300"
                        title="Xóa BĐS"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Garage Tab */}
          {activeTab === 'garage' && (
            <div className="space-y-2">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <input
                  type="text"
                  value={carName}
                  onChange={(e) => setCarName(e.target.value)}
                  placeholder="Tên xe (VD: Porsche 911 GT3, Maybach S580)"
                  className="px-2.5 py-1.5 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
                <input
                  type="text"
                  value={carBrand}
                  onChange={(e) => setCarBrand(e.target.value)}
                  placeholder="Hãng xe / Màu sắc (VD: Porsche)"
                  className="px-2.5 py-1.5 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-amber-400"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={carType}
                  onChange={(e) =>
                    setCarType(
                      e.target.value as PersonalGarageVehicle['vehicleType'],
                    )
                  }
                  className="px-2 py-1.5 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 focus:outline-none"
                >
                  {VEHICLE_TYPE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  value={carColor}
                  onChange={(e) => setCarColor(e.target.value)}
                  placeholder="Màu (tuỳ chọn)"
                  className="w-28 px-2 py-1.5 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 placeholder-slate-500 focus:outline-none"
                />
                <input
                  type="number"
                  min={0}
                  value={carPrice}
                  onChange={(e) => setCarPrice(e.target.value)}
                  placeholder="Giá USD"
                  className="flex-1 min-w-[96px] px-2.5 py-1.5 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 focus:outline-none tabular-nums"
                />
                <button
                  type="button"
                  onClick={handleAddVehicle}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-xs font-semibold text-amber-200"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm xe</span>
                </button>
              </div>
              {value.garage.length > 0 && (
                <div className="space-y-1.5">
                  {value.garage.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0b111d] border border-slate-800 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-100 truncate">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate tabular-nums">
                          {getVehicleTypeLabel(item.vehicleType)} · {item.brand}
                          {item.color ? ` · ${item.color}` : ''} ·{' '}
                          {formatUsdShort(item.estimatedValueUsd)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveVehicle(item.id)}
                        className="p-1 text-slate-400 hover:text-rose-300"
                        title="Xóa xe"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Studio / Equipment / Catalog Tab */}
          {activeTab === 'equipment' && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={eqName}
                  onChange={(e) => setEqName(e.target.value)}
                  placeholder="VD: Home Studio Dolby Atmos, Bản quyền 8 Master..."
                  className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-sky-400"
                />
                <select
                  value={eqCat}
                  onChange={(e) =>
                    setEqCat(
                      e.target.value as PersonalStudioEquipmentItem['category'],
                    )
                  }
                  className="px-2 py-1.5 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 focus:outline-none"
                >
                  <option value="studio">Studio</option>
                  <option value="equipment">Thiết bị</option>
                  <option value="catalog">Catalog nhạc</option>
                  <option value="instrument">Nhạc cụ</option>
                  <option value="rights">Bản quyền</option>
                  <option value="other">Khác</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={eqPrice}
                  onChange={(e) => setEqPrice(e.target.value)}
                  placeholder="USD"
                  className="w-24 px-2 py-1.5 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 focus:outline-none tabular-nums"
                />
                <button
                  type="button"
                  onClick={handleAddEquipment}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-semibold text-sky-200"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Thêm</span>
                </button>
              </div>
              {value.equipmentCatalog.length > 0 && (
                <div className="space-y-1.5">
                  {value.equipmentCatalog.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#0b111d] border border-slate-800 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-slate-100 truncate">
                          {item.name}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate tabular-nums">
                          {item.category.toUpperCase()} ·{' '}
                          {formatUsdShort(item.estimatedValueUsd)}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRemoveEquipment(item.id)}
                        className="p-1 text-slate-400 hover:text-rose-300"
                        title="Xóa mục"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Notes */}
          <div>
            <input
              type="text"
              value={value.assetNotes || ''}
              onChange={(e) =>
                onChange({
                  ...value,
                  assetNotes: e.target.value,
                })
              }
              placeholder="Ghi chú nguồn thu / tài sản (VD: Tự chủ bản quyền master, cổ phần studio...)"
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0d121d] border border-slate-700/80 text-xs text-slate-100 placeholder-slate-500 focus:outline-none focus:border-emerald-400"
            />
          </div>
        </div>
      )}
    </div>
  );
});

CharacterPersonalAssetsEditor.displayName = 'CharacterPersonalAssetsEditor';

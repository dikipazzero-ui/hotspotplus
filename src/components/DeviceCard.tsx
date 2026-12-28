import {
  Bell,
  CheckCircle2,
  Cpu,
  Edit3,
  Laptop,
  Shield,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { detectVendorFromMac } from '../data/ouiDatabase';
import type { ConnectedDevice } from '../types/hotspot';
import { formatBytesFromMB, formatDuration, formatSpeed } from '../utils/formatters';

interface DeviceCardProps {
  device: ConnectedDevice;
  alias?: string;
  limitMB: number;
  totalGlobalMB: number;
  isMonitoring: boolean;
  onEditAlias: (ip: string, mac: string) => void;
  onEditLimit: (mac: string, displayName: string) => void;
}

export function DeviceCard({
  device,
  alias,
  limitMB,
  totalGlobalMB,
  isMonitoring,
  onEditAlias,
  onEditLimit,
}: DeviceCardProps) {
  const vendor = detectVendorFromMac(device.mac);
  const displayName = alias || vendor.brand;
  const isReachable = device.status === 'REACHABLE';

  const devTotalMB = device.dlMB + device.ulMB;
  const sharePercent = Math.min(100, Math.round((devTotalMB / Math.max(0.1, totalGlobalMB)) * 100));
  const devTotalFmt = formatBytesFromMB(devTotalMB);
  const devDlFmt = formatBytesFromMB(device.dlMB);
  const devUlFmt = formatBytesFromMB(device.ulMB);
  const devDlSpd = formatSpeed(isMonitoring ? device.dlSpeedMBs : 0);
  const devUlSpd = formatSpeed(isMonitoring ? device.ulSpeedMBs : 0);

  const isOverLimit = limitMB > 0 && devTotalMB >= limitMB;

  const cardBorder = isOverLimit
    ? 'border-rose-500/60 bg-rose-950/15'
    : 'border-slate-800/90 bg-slate-900/90';

  const barColor = isOverLimit
    ? 'bg-rose-500'
    : device.isProxyMode
      ? 'bg-gradient-to-r from-cyan-400 to-emerald-400'
      : 'bg-amber-400';

  const renderVendorIcon = () => {
    const className = `w-5 h-5 ${vendor.color}`;
    if (vendor.type === 'laptop') return <Laptop className={className} />;
    if (vendor.type === 'shield') return <Shield className={className} />;
    if (vendor.type === 'cpu') return <Cpu className={className} />;
    return <Smartphone className={className} />;
  };

  return (
    <article
      className={`${cardBorder} hover:bg-slate-900 border rounded-2xl p-3.5 transition-all space-y-3 shadow-md`}
    >
      {/* Baris Atas: Identitas Perangkat & Badge Mode */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-slate-950 border border-slate-800 flex items-center justify-center shrink-0 relative">
            {renderVendorIcon()}
            <span className="absolute -bottom-0.5 -right-0.5 p-0.5 bg-slate-950 rounded-full">
              <span
                className={`block w-2 h-2 rounded-full ${
                  isReachable ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
                title={device.status}
              />
            </span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <h3 className="text-sm font-semibold text-white truncate">{displayName}</h3>
              <button
                type="button"
                onClick={() => onEditAlias(device.ip, device.mac)}
                className="p-1 text-slate-400 hover:text-cyan-400 rounded-md transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                title="Ganti Nama Perangkat"
                aria-label={`Ganti nama alias ${displayName}`}
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-[11px] text-slate-400 truncate">
              {alias ? (
                <>
                  <span className="text-cyan-400/90">{vendor.brand}</span>
                  <span className="mx-1.5">•</span>
                </>
              ) : null}
              Aktif {formatDuration(device.connectedSeconds)}
            </p>
          </div>
        </div>

        <div className="flex flex-col items-end gap-1 shrink-0">
          {device.isProxyMode ? (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 whitespace-nowrap"
              title="Terhubung via Proxy Port 8080"
            >
              <CheckCircle2 className="w-2.5 h-2.5" />
              Akurat (Proxy)
            </span>
          ) : (
            <span
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30 whitespace-nowrap"
              title="Proxy belum diset di klien, menggunakan estimasi proporsional"
            >
              <Sparkles className="w-2.5 h-2.5" />
              Estimasi
            </span>
          )}
          <button
            type="button"
            onClick={() => onEditLimit(device.mac, displayName)}
            className={`inline-flex items-center gap-1 text-[10px] font-mono whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 rounded ${
              limitMB > 0
                ? isOverLimit
                  ? 'text-rose-400 font-bold'
                  : 'text-amber-300'
                : 'text-slate-400 hover:text-cyan-400'
            }`}
          >
            <Bell className="w-3 h-3" />
            {limitMB > 0 ? `Batas: ${limitMB}MB` : 'Set Batas'}
          </button>
        </div>
      </div>

      {/* Kotak Statistik Konsumsi Data & Kecepatan Per-Perangkat */}
      <div className="bg-slate-950/80 border border-slate-800/80 rounded-xl p-2.5 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-[10px] uppercase tracking-wider text-slate-500 block">
              Total Terpakai
            </span>
            <div className="flex items-baseline gap-1 tabular-nums">
              <span
                className={`text-base font-bold font-mono ${
                  isOverLimit ? 'text-rose-400' : 'text-white'
                }`}
              >
                {devTotalFmt.val}
              </span>
              <span className="text-[11px] font-semibold text-cyan-400">{devTotalFmt.unit}</span>
              <span className="text-[10px] font-mono text-slate-400 ml-1">({sharePercent}%)</span>
            </div>
          </div>

          {/* Rincian DL / UL & Kecepatan Live Perangkat */}
          <div className="text-right font-mono text-[11px] space-y-0.5 tabular-nums">
            <div className="flex items-center justify-end gap-2">
              <span className="text-emerald-400">
                ↓ {devDlFmt.val}
                {devDlFmt.unit}
              </span>
              <span className="text-cyan-400">
                ↑ {devUlFmt.val}
                {devUlFmt.unit}
              </span>
            </div>
            <div className="text-[10px] text-slate-400">
              Speed:{' '}
              <span className="text-slate-200">
                {devDlSpd.val} {devDlSpd.unit}
              </span>{' '}
              /{' '}
              <span className="text-slate-300">
                {devUlSpd.val} {devUlSpd.unit}
              </span>
            </div>
          </div>
        </div>

        {/* Progress Bar Porsi Kuota */}
        <div className="w-full h-1.5 bg-slate-800 rounded-full overflow-hidden">
          <div
            className={`${barColor} h-full rounded-full transition-all duration-500`}
            style={{ width: `${sharePercent}%` }}
          />
        </div>
      </div>

      {/* Footer IP & MAC */}
      <div className="flex items-center justify-between text-[11px] font-mono pt-0.5 gap-2">
        <div className="flex items-center gap-1.5 text-slate-300 min-w-0">
          <span className="text-slate-500">IP:</span>
          <span className="text-cyan-300 font-medium truncate">{device.ip}</span>
        </div>
        <div className="flex items-center gap-1.5 text-slate-400 min-w-0">
          <span className="text-slate-500">MAC:</span>
          <span className="truncate">{device.mac}</span>
        </div>
      </div>
    </article>
  );
}

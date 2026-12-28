/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Code2,
  Copy,
  Gauge,
  Pencil,
  Play,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Square,
  Wifi,
} from 'lucide-react';
import { DeviceCard } from './components/DeviceCard';
import { AliasModal, LimitModal, SsidModal } from './components/Modals';
import { NativeCodeTab } from './components/NativeCodeTab';
import { TrafficChart } from './components/TrafficChart';
import { detectVendorFromMac } from './data/ouiDatabase';
import type {
  ActiveTab,
  ConnectedDevice,
  DeviceFilter,
  NativeDeviceRecord,
  NativeHotspotInfo,
  NativeTrafficStats,
} from './types/hotspot';
import { copyToClipboard, formatBytesFromMB, formatSpeed } from './utils/formatters';

const MAX_HISTORY = 60;

const INITIAL_DEVICES: ConnectedDevice[] = [
  {
    ip: '192.168.43.14',
    mac: '24:F5:AA:81:9C:12',
    status: 'REACHABLE',
    isProxyMode: true,
    dlMB: 245.8,
    ulMB: 31.4,
    dlSpeedMBs: 0.85,
    ulSpeedMBs: 0.11,
    connectedSeconds: 2740,
  },
  {
    ip: '192.168.43.89',
    mac: '64:CC:2E:44:1B:09',
    status: 'REACHABLE',
    isProxyMode: true,
    dlMB: 118.5,
    ulMB: 22.1,
    dlSpeedMBs: 0.34,
    ulSpeedMBs: 0.05,
    connectedSeconds: 1325,
  },
  {
    ip: '192.168.43.102',
    mac: 'F0:18:98:7D:33:E1',
    status: 'REACHABLE',
    isProxyMode: false,
    dlMB: 38.4,
    ulMB: 7.9,
    dlSpeedMBs: 0.14,
    ulSpeedMBs: 0.02,
    connectedSeconds: 615,
  },
  {
    ip: '192.168.43.211',
    mac: 'A4:3B:FA:19:02:88',
    status: 'STALE',
    isProxyMode: false,
    dlMB: 15.5,
    ulMB: 3.0,
    dlSpeedMBs: 0.0,
    ulSpeedMBs: 0.0,
    connectedSeconds: 5120,
  },
];

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [isMonitoring, setIsMonitoring] = useState(true);
  const [hasToggledMonitor, setHasToggledMonitor] = useState(false);
  const [currentFilter, setCurrentFilter] = useState<DeviceFilter>('ALL');
  const [isScanning, setIsScanning] = useState(false);
  const [isNativeApp] = useState<boolean>(
    () => typeof window !== 'undefined' && Boolean(window.AndroidHotspot)
  );
  const [hotspotInfo, setHotspotInfo] = useState<NativeHotspotInfo>({
    gatewayIp: '192.168.43.1',
    interfaceName: 'hotspot',
    proxyPort: 8080,
    proxyRunning: true,
    hotspotDetected: true,
    usageStatsGranted: true,
    androidSdk: 0,
  });

  const [savedSsid, setSavedSsid] = useState<string>(() => {
    try {
      return window.localStorage.getItem('hotspot_ssid') || 'Galaxy_Hotspot_5G';
    } catch {
      return 'Galaxy_Hotspot_5G';
    }
  });

  const [deviceAliases, setDeviceAliases] = useState<Record<string, string>>(() =>
    readJsonStorage<Record<string, string>>('hotspot_device_aliases', {})
  );

  const [deviceQuotaLimits, setDeviceQuotaLimits] = useState<Record<string, number>>(() =>
    readJsonStorage<Record<string, number>>('hotspot_device_limits', {})
  );

  const [connectedDevices, setConnectedDevices] = useState<ConnectedDevice[]>(INITIAL_DEVICES);
  const [totalDownloadMB, setTotalDownloadMB] = useState(418.2);
  const [totalUploadMB, setTotalUploadMB] = useState(64.4);
  const [liveDlSpeedMBs, setLiveDlSpeedMBs] = useState(1.33);
  const [liveUlSpeedMBs, setLiveUlSpeedMBs] = useState(0.18);

  const [dlHistory, setDlHistory] = useState<number[]>(() =>
    Array.from({ length: MAX_HISTORY }, () => +(Math.random() * 1.4 + 0.2).toFixed(2))
  );
  const [ulHistory, setUlHistory] = useState<number[]>(() =>
    Array.from({ length: MAX_HISTORY }, () => +(Math.random() * 0.35 + 0.05).toFixed(2))
  );

  // Modals state
  const [isSsidModalOpen, setIsSsidModalOpen] = useState(false);
  const [aliasTarget, setAliasTarget] = useState<{ ip: string; mac: string } | null>(null);
  const [limitTarget, setLimitTarget] = useState<{ mac: string; name: string } | null>(null);

  // Toast state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  // Mutable refs for telemetry loop & Android bridge deltas
  const lastNativeRxRef = useRef<number | null>(null);
  const lastNativeTxRef = useRef<number | null>(null);
  const prevNativeClientBytesRef = useRef<Record<string, { rx: number; tx: number }>>({});
  const alertedDevicesRef = useRef<Record<string, boolean>>({});
  const devicesRef = useRef<ConnectedDevice[]>(connectedDevices);
  const totalDownloadRef = useRef(totalDownloadMB);
  const totalUploadRef = useRef(totalUploadMB);
  const aliasesRef = useRef(deviceAliases);
  const limitsRef = useRef(deviceQuotaLimits);

  useEffect(() => {
    devicesRef.current = connectedDevices;
  }, [connectedDevices]);

  useEffect(() => {
    totalDownloadRef.current = totalDownloadMB;
  }, [totalDownloadMB]);

  useEffect(() => {
    totalUploadRef.current = totalUploadMB;
  }, [totalUploadMB]);

  useEffect(() => {
    aliasesRef.current = deviceAliases;
  }, [deviceAliases]);

  useEffect(() => {
    limitsRef.current = deviceQuotaLimits;
  }, [deviceQuotaLimits]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage(null);
      toastTimerRef.current = null;
    }, 2400);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Over-limit warning check
  useEffect(() => {
    for (const dev of connectedDevices) {
      const limitMB = deviceQuotaLimits[dev.mac] || 0;
      const devTotalMB = dev.dlMB + dev.ulMB;
      if (limitMB > 0 && devTotalMB >= limitMB && !alertedDevicesRef.current[dev.mac]) {
        alertedDevicesRef.current[dev.mac] = true;
        const displayName = deviceAliases[dev.mac] || detectVendorFromMac(dev.mac).brand;
        showToast(`Peringatan: ${displayName} melewati batas ${limitMB} MB!`);
      }
    }
  }, [connectedDevices, deviceQuotaLimits, deviceAliases, showToast]);

  // Real-time 1-second telemetry loop (Android bridge or Web simulation)
  useEffect(() => {
    if (!isMonitoring) return;

    const tick = () => {
      let dlSpeedMBs = 0;
      let ulSpeedMBs = 0;
      let nextTotalDl = totalDownloadRef.current;
      let nextTotalUl = totalUploadRef.current;
      let nextDevices: ConnectedDevice[] = devicesRef.current;

      if (window.AndroidHotspot && typeof window.AndroidHotspot.getTrafficStatsJson === 'function') {
        try {
          if (typeof window.AndroidHotspot.getHotspotInfoJson === 'function') {
            const info = JSON.parse(
              window.AndroidHotspot.getHotspotInfoJson()
            ) as NativeHotspotInfo;
            setHotspotInfo(info);
          }

          const stats = JSON.parse(
            window.AndroidHotspot.getTrafficStatsJson()
          ) as NativeTrafficStats;
          if (stats.mobileRxBytes !== undefined && stats.mobileTxBytes !== undefined) {
            if (lastNativeRxRef.current !== null && lastNativeTxRef.current !== null) {
              dlSpeedMBs = Math.max(
                0,
                (stats.mobileRxBytes - lastNativeRxRef.current) / (1024 * 1024)
              );
              ulSpeedMBs = Math.max(
                0,
                (stats.mobileTxBytes - lastNativeTxRef.current) / (1024 * 1024)
              );
            }
            lastNativeRxRef.current = stats.mobileRxBytes;
            lastNativeTxRef.current = stats.mobileTxBytes;
          }
          if (stats.totalRxBytes !== undefined && stats.totalTxBytes !== undefined) {
            nextTotalDl = stats.totalRxBytes / (1024 * 1024);
            nextTotalUl = stats.totalTxBytes / (1024 * 1024);
          }

          if (typeof window.AndroidHotspot.getConnectedDevicesJson === 'function') {
            const nativeDevices = JSON.parse(
              window.AndroidHotspot.getConnectedDevicesJson()
            ) as NativeDeviceRecord[];
            if (Array.isArray(nativeDevices)) {
              let proxySumRx = 0;
              let proxySumTx = 0;
              nativeDevices.forEach((nd) => {
                if (nd.isProxyMode) {
                  proxySumRx += nd.rxBytes || 0;
                  proxySumTx += nd.txBytes || 0;
                }
              });

              const nonProxyDevices = nativeDevices.filter(
                (nd) => !nd.isProxyMode && nd.status === 'REACHABLE'
              );
              const remainingDlMB = Math.max(0, nextTotalDl - proxySumRx / (1024 * 1024));
              const remainingUlMB = Math.max(0, nextTotalUl - proxySumTx / (1024 * 1024));

              nextDevices = nativeDevices.map((nd) => {
                const existing = devicesRef.current.find((d) => d.mac === nd.mac);
                const prevBytes = prevNativeClientBytesRef.current[nd.ip] || {
                  rx: nd.rxBytes || 0,
                  tx: nd.txBytes || 0,
                };

                let devDlMB = 0;
                let devUlMB = 0;
                let devDlSpd = 0;
                let devUlSpd = 0;

                if (nd.isProxyMode) {
                  devDlMB = (nd.rxBytes || 0) / (1024 * 1024);
                  devUlMB = (nd.txBytes || 0) / (1024 * 1024);
                  devDlSpd = Math.max(0, ((nd.rxBytes || 0) - prevBytes.rx) / (1024 * 1024));
                  devUlSpd = Math.max(0, ((nd.txBytes || 0) - prevBytes.tx) / (1024 * 1024));
                } else if (nonProxyDevices.length > 0 && nd.status === 'REACHABLE') {
                  devDlMB = remainingDlMB / nonProxyDevices.length;
                  devUlMB = remainingUlMB / nonProxyDevices.length;
                  devDlSpd = dlSpeedMBs / nonProxyDevices.length;
                  devUlSpd = ulSpeedMBs / nonProxyDevices.length;
                }

                prevNativeClientBytesRef.current[nd.ip] = {
                  rx: nd.rxBytes || 0,
                  tx: nd.txBytes || 0,
                };

                return {
                  ip: nd.ip,
                  mac: nd.mac,
                  status: nd.status,
                  isProxyMode: Boolean(nd.isProxyMode),
                  dlMB: devDlMB,
                  ulMB: devUlMB,
                  dlSpeedMBs: devDlSpd,
                  ulSpeedMBs: devUlSpd,
                  connectedSeconds: existing ? existing.connectedSeconds + 1 : 1,
                };
              });
            }
          }
        } catch (err) {
          console.error('Bridge error:', err);
        }
      } else {
        // Mode Simulasi Web Browser
        let tickTotalDl = 0;
        let tickTotalUl = 0;

        nextDevices = devicesRef.current.map((dev) => {
          if (dev.status === 'REACHABLE') {
            const factor = dev.isProxyMode ? (dev.ip.endsWith('.14') ? 1.35 : 0.65) : 0.3;
            const dSpd = +(Math.random() * 0.75 * factor + 0.04).toFixed(2);
            const uSpd = +(Math.random() * 0.16 * factor + 0.01).toFixed(2);
            tickTotalDl += dSpd;
            tickTotalUl += uSpd;
            return {
              ...dev,
              connectedSeconds: dev.connectedSeconds + 1,
              dlSpeedMBs: dSpd,
              ulSpeedMBs: uSpd,
              dlMB: dev.dlMB + dSpd,
              ulMB: dev.ulMB + uSpd,
            };
          }
          return {
            ...dev,
            connectedSeconds: dev.connectedSeconds + 1,
            dlSpeedMBs: 0,
            ulSpeedMBs: 0,
          };
        });

        dlSpeedMBs = tickTotalDl;
        ulSpeedMBs = tickTotalUl;
        nextTotalDl = nextDevices.reduce((sum, d) => sum + d.dlMB, 0);
        nextTotalUl = nextDevices.reduce((sum, d) => sum + d.ulMB, 0);
      }

      setConnectedDevices(nextDevices);
      setTotalDownloadMB(nextTotalDl);
      setTotalUploadMB(nextTotalUl);
      setLiveDlSpeedMBs(dlSpeedMBs);
      setLiveUlSpeedMBs(ulSpeedMBs);
      setDlHistory((prev) => [...prev.slice(1), dlSpeedMBs]);
      setUlHistory((prev) => [...prev.slice(1), ulSpeedMBs]);
    };

    const intervalId = window.setInterval(tick, 1000);
    return () => window.clearInterval(intervalId);
  }, [isMonitoring]);

  const handleToggleMonitoring = () => {
    setHasToggledMonitor(true);
    setIsMonitoring((prev) => {
      const next = !prev;
      if (next) {
        if (window.AndroidHotspot && typeof window.AndroidHotspot.startProxy === 'function') {
          window.AndroidHotspot.startProxy();
        }
        showToast('Pemantauan real-time dilanjutkan');
      } else {
        if (window.AndroidHotspot && typeof window.AndroidHotspot.stopProxy === 'function') {
          window.AndroidHotspot.stopProxy();
        }
        setLiveDlSpeedMBs(0);
        setLiveUlSpeedMBs(0);
        showToast('Pemantauan dijeda');
      }
      return next;
    });
  };

  const handleResetTrafficCounter = () => {
    setTotalDownloadMB(0);
    setTotalUploadMB(0);
    setLiveDlSpeedMBs(0);
    setLiveUlSpeedMBs(0);
    alertedDevicesRef.current = {};
    setConnectedDevices((prev) =>
      prev.map((dev) => ({
        ...dev,
        dlMB: 0,
        ulMB: 0,
        dlSpeedMBs: 0,
        ulSpeedMBs: 0,
      }))
    );
    if (window.AndroidHotspot && typeof window.AndroidHotspot.resetProxyCounters === 'function') {
      window.AndroidHotspot.resetProxyCounters();
    }
    setDlHistory(Array(MAX_HISTORY).fill(0));
    setUlHistory(Array(MAX_HISTORY).fill(0));
    showToast('Statistik kuota global & per-perangkat di-reset');
  };

  const handleScanDevicesNow = () => {
    if (isScanning) return;
    setIsScanning(true);
    window.setTimeout(() => {
      setIsScanning(false);
      if (!window.AndroidHotspot) {
        setConnectedDevices((prev) =>
          prev.map((dev) =>
            dev.mac === 'A4:3B:FA:19:02:88'
              ? { ...dev, status: dev.status === 'STALE' ? 'REACHABLE' : 'STALE' }
              : dev
          )
        );
      }
      showToast('Tabel ARP (ip neigh) diperbarui');
    }, 600);
  };

  const handleQuickCopy = async (text: string, label: string) => {
    await copyToClipboard(text);
    showToast(`${label} (${text}) disalin`);
  };

  const handleSaveSsid = (val: string) => {
    if (val) {
      setSavedSsid(val);
      try {
        window.localStorage.setItem('hotspot_ssid', val);
      } catch {
        // Ignore storage errors
      }
      showToast('Nama SSID diperbarui');
    }
    setIsSsidModalOpen(false);
  };

  const handleSaveAlias = (mac: string, val: string) => {
    setDeviceAliases((prev) => {
      const next = { ...prev };
      if (val) {
        next[mac] = val;
      } else {
        delete next[mac];
      }
      try {
        window.localStorage.setItem('hotspot_device_aliases', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    setAliasTarget(null);
    showToast('Nama alias perangkat disimpan');
  };

  const handleSaveQuotaLimit = (mac: string, limitMB: number | null) => {
    setDeviceQuotaLimits((prev) => {
      const next = { ...prev };
      if (limitMB !== null && limitMB > 0) {
        next[mac] = limitMB;
        delete alertedDevicesRef.current[mac];
        showToast(`Batas peringatan diatur ke ${limitMB} MB`);
      } else {
        delete next[mac];
        delete alertedDevicesRef.current[mac];
        showToast('Batas kuota perangkat dinonaktifkan');
      }
      try {
        window.localStorage.setItem('hotspot_device_limits', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
    setLimitTarget(null);
  };

  // Formatted global summary metrics
  const totalCombinedMB = totalDownloadMB + totalUploadMB;
  const totalFmt = formatBytesFromMB(totalCombinedMB);
  const dlFmt = formatBytesFromMB(totalDownloadMB);
  const ulFmt = formatBytesFromMB(totalUploadMB);

  const displayedDlSpeed = isMonitoring ? liveDlSpeedMBs : 0;
  const displayedUlSpeed = isMonitoring ? liveUlSpeedMBs : 0;
  const totalSpeedFmt = formatSpeed(displayedDlSpeed + displayedUlSpeed);
  const dlSpeedFmt = formatSpeed(displayedDlSpeed);
  const ulSpeedFmt = formatSpeed(displayedUlSpeed);

  const activeDeviceCount = useMemo(
    () => connectedDevices.filter((d) => d.status === 'REACHABLE').length,
    [connectedDevices]
  );

  const filteredAndSortedDevices = useMemo(() => {
    const filtered = connectedDevices.filter((dev) => {
      if (currentFilter === 'ALL') return true;
      if (currentFilter === 'PROXY') return dev.isProxyMode;
      return dev.status === currentFilter;
    });
    return [...filtered].sort((a, b) => b.dlMB + b.ulMB - (a.dlMB + a.ulMB));
  }, [connectedDevices, currentFilter]);

  const statusBadgeText = !isMonitoring
    ? 'Monitor Dijeda'
    : hasToggledMonitor
      ? 'Tethering Aktif'
      : 'Non-Root • Proxy/VPN Mode';

  return (
    <div className="min-h-screen flex flex-col items-center bg-slate-950 text-slate-100 font-sans pb-24">
      {/* App Container: Mobile-first max-w-md matching source, expanding cleanly on desktop */}
      <div className="w-full max-w-md lg:max-w-4xl min-h-screen bg-slate-950 flex flex-col relative shadow-2xl border-x border-slate-800/60">
        {/* 1. HEADER & STATUS HOTSPOT */}
        <header className="sticky top-0 z-30 bg-slate-950/90 backdrop-blur-md border-b border-slate-800/80 px-4 lg:px-6 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              {/* Status Indicator Pulse */}
              <div className="relative flex items-center justify-center w-10 h-10 rounded-xl bg-slate-900 border border-slate-800 shrink-0">
                {isMonitoring && (
                  <span className="absolute w-7 h-7 rounded-full bg-emerald-500/30 animate-pulse-ring" />
                )}
                <Wifi
                  className={`w-5 h-5 relative z-10 ${
                    isMonitoring ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h1 className="font-bold text-base tracking-tight text-white truncate">
                    {savedSsid}
                  </h1>
                  <button
                    type="button"
                    onClick={() => setIsSsidModalOpen(true)}
                    className="p-1 text-slate-400 hover:text-cyan-400 rounded-lg transition-colors shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    title="Ubah Nama SSID"
                    aria-label="Ubah nama SSID"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <span
                    className={`inline-flex items-center gap-1 font-medium whitespace-nowrap ${
                      isMonitoring ? 'text-emerald-400' : 'text-slate-400'
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        isMonitoring ? 'bg-emerald-400' : 'bg-slate-500'
                      }`}
                    />
                    {statusBadgeText}
                  </span>
                  <span className="text-slate-600 hidden sm:inline">•</span>
                  <span className="font-mono text-slate-400 text-[11px] hidden sm:inline">
                    {hotspotInfo.gatewayIp}
                  </span>
                </div>
              </div>
            </div>

            {/* Start / Stop Monitoring Toggle */}
            <button
              type="button"
              onClick={handleToggleMonitoring}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold border active:scale-95 transition-all whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 ${
                isMonitoring
                  ? 'bg-rose-500/15 text-rose-400 border-rose-500/30 hover:bg-rose-500/25 focus-visible:ring-rose-400'
                  : 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/25 focus-visible:ring-emerald-400'
              }`}
            >
              {isMonitoring ? (
                <>
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Stop</span>
                </>
              ) : (
                <>
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Start</span>
                </>
              )}
            </button>
          </div>
        </header>

        {/* NAVIGATION TABS (Dashboard vs Panduan & Kode Kotlin) */}
        <div className="px-4 lg:px-6 pt-3">
          <div className="grid grid-cols-2 p-1 bg-slate-900 rounded-xl border border-slate-800/80">
            <button
              type="button"
              onClick={() => setActiveTab('dashboard')}
              className={`flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
                activeTab === 'dashboard'
                  ? 'bg-gradient-to-r from-cyan-500/20 to-emerald-500/20 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Activity className="w-4 h-4 shrink-0" />
              <span>Monitor Hotspot</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('native')}
              className={`flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded-lg transition-all whitespace-nowrap ${
                activeTab === 'native'
                  ? 'bg-gradient-to-r from-cyan-500/20 to-emerald-500/20 text-cyan-300 border border-cyan-500/30'
                  : 'text-slate-400 hover:text-slate-200 border border-transparent'
              }`}
            >
              <Code2 className="w-4 h-4 shrink-0" />
              <span>Kode APK (Kotlin)</span>
            </button>
          </div>
        </div>

        {/* TAB 1: DASHBOARD PEMANTAUAN */}
        {activeTab === 'dashboard' ? (
          <main className="flex-1 px-4 lg:px-6 py-4 space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Panel Panduan Pengaturan Proxy Klien (Untuk Pengukuran Akurat Non-Root) */}
              <section className="lg:col-span-5 p-3.5 rounded-2xl bg-gradient-to-br from-cyan-950/50 via-slate-900 to-emerald-950/30 border border-cyan-500/30 flex flex-col justify-between gap-2.5 shadow-lg">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-lg bg-cyan-500/20 border border-cyan-500/30 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-4 h-4 text-cyan-400" />
                    </div>
                    <div>
                      <h2 className="text-xs font-bold text-cyan-300">
                        Mode Akurat Per-Perangkat (Tanpa Root)
                      </h2>
                      <p className="text-[11px] text-slate-400">
                        Atur Wi-Fi Proxy manual di HP klien ke alamat di bawah:
                      </p>
                    </div>
                  </div>
                </div>

                {/* IP Gateway & Port Copy Boxes */}
                <div className="grid grid-cols-2 gap-2 pt-0.5">
                  <button
                    type="button"
                    onClick={() => handleQuickCopy(hotspotInfo.gatewayIp, 'IP Proxy Gateway')}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-950/90 hover:bg-slate-950 border border-slate-800 hover:border-cyan-500/50 transition-all group active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  >
                    <div className="text-left min-w-0">
                      <span className="block text-[10px] text-slate-500 uppercase font-semibold">
                        Host / Gateway
                      </span>
                      <span className="font-mono text-xs font-bold text-cyan-300 block truncate">
                        {hotspotInfo.gatewayIp}
                      </span>
                    </div>
                    <Copy className="w-3.5 h-3.5 text-slate-400 group-hover:text-cyan-400 shrink-0 ml-1" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleQuickCopy(String(hotspotInfo.proxyPort), 'Port Proxy')}
                    className="flex items-center justify-between px-3 py-2 rounded-xl bg-slate-950/90 hover:bg-slate-950 border border-slate-800 hover:border-emerald-500/50 transition-all group active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                  >
                    <div className="text-left min-w-0">
                      <span className="block text-[10px] text-slate-500 uppercase font-semibold">
                        Port Proxy
                      </span>
                      <span className="font-mono text-xs font-bold text-emerald-400 block truncate">
                        {hotspotInfo.proxyPort}
                      </span>
                    </div>
                    <Copy className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-400 shrink-0 ml-1" />
                  </button>
                </div>

                {isNativeApp && !hotspotInfo.usageStatsGranted && (
                  <button
                    type="button"
                    onClick={() => window.AndroidHotspot?.openUsageAccessSettings?.()}
                    className="w-full px-3 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-300 text-[11px] font-semibold transition-colors"
                  >
                    Aktifkan Izin Usage Access untuk Kuota Global
                  </button>
                )}

                <p className="text-[10px] text-slate-400 leading-relaxed">
                  <span className="text-emerald-400 font-semibold">Catatan:</span> Klien dengan Proxy
                  aktif dihitung <span className="text-slate-200 font-medium">100% Akurat</span> via{' '}
                  <code className="font-mono text-cyan-300">LocalProxyService</code>. Klien tanpa
                  proxy memakai <span className="text-amber-400 font-medium">Estimasi Proporsional</span>.
                </p>
              </section>

              {/* 2. RINGKASAN PEMAKAIAN TOTAL HOTSPOT & SPEED METER */}
              <section className="lg:col-span-7 bg-slate-900/90 border border-slate-800 rounded-2xl p-4 shadow-lg flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between mb-3 gap-2">
                    <div className="flex items-center gap-2">
                      <Gauge className="w-4 h-4 text-cyan-400 shrink-0" />
                      <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        Ringkasan Trafik Global
                      </h2>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/20 px-2 py-0.5 rounded-md whitespace-nowrap">
                        {activeDeviceCount} Aktif
                      </span>
                      <button
                        type="button"
                        onClick={handleResetTrafficCounter}
                        className="text-[11px] text-slate-400 hover:text-cyan-400 flex items-center gap-1 transition-colors whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" /> Reset
                      </button>
                    </div>
                  </div>

                  {/* Grid Total Data & Kecepatan Live */}
                  <div className="grid grid-cols-2 gap-3 mb-3">
                    <div className="bg-slate-950/90 border border-slate-800/80 rounded-xl p-3">
                      <span className="text-[10px] uppercase tracking-wider text-slate-500 block mb-1">
                        Total Kuota Hotspot
                      </span>
                      <div className="flex items-baseline gap-1 tabular-nums">
                        <span className="text-xl font-bold font-mono text-white">
                          {totalFmt.val}
                        </span>
                        <span className="text-xs font-semibold text-cyan-400">{totalFmt.unit}</span>
                      </div>
                      <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 mt-1.5 text-[10px] font-mono tabular-nums">
                        <span className="text-emerald-400">
                          ↓ {dlFmt.val} {dlFmt.unit}
                        </span>
                        <span className="text-cyan-400">
                          ↑ {ulFmt.val} {ulFmt.unit}
                        </span>
                      </div>
                    </div>

                    <div className="bg-slate-950/90 border border-slate-800/80 rounded-xl p-3">
                      <span className="text-[10px] uppercase tracking-wider text-slate-500 block mb-1">
                        Kecepatan Real-Time
                      </span>
                      <div className="flex items-baseline gap-1 tabular-nums">
                        <span className="text-xl font-bold font-mono text-emerald-400">
                          {totalSpeedFmt.val}
                        </span>
                        <span className="text-xs font-semibold text-slate-300">
                          {totalSpeedFmt.unit}
                        </span>
                      </div>
                      <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 mt-1.5 text-[10px] font-mono tabular-nums">
                        <span className="text-emerald-400">
                          ↓ {dlSpeedFmt.val} {dlSpeedFmt.unit}
                        </span>
                        <span className="text-cyan-400">
                          ↑ {ulSpeedFmt.val} {ulSpeedFmt.unit}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Grafik Live 60 Detik */}
                <TrafficChart dlHistory={dlHistory} ulHistory={ulHistory} maxHistory={MAX_HISTORY} />
              </section>
            </div>

            {/* 3. DAFTAR PERANGKAT TERHUBUNG (ARP + PER-DEVICE QUOTA) */}
            <section className="space-y-3 pt-1">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Smartphone className="w-4 h-4 text-emerald-400 shrink-0" />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300 truncate">
                    Konsumsi Per Perangkat (
                    <span className="text-cyan-400 font-mono">{connectedDevices.length}</span>)
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={handleScanDevicesNow}
                  className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700/80 text-xs font-medium text-cyan-400 active:scale-95 transition-all whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isScanning ? 'animate-spin' : ''}`} />
                  <span>Pindai ARP</span>
                </button>
              </div>

              {/* Filter Chips */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {(
                  [
                    { id: 'ALL', label: 'Semua Klien' },
                    { id: 'REACHABLE', label: 'Aktif (REACHABLE)' },
                    { id: 'PROXY', label: 'Hanya Mode Akurat' },
                  ] as const
                ).map((item) => {
                  const active = currentFilter === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setCurrentFilter(item.id)}
                      className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap border transition-colors ${
                        active
                          ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                          : 'bg-slate-900 text-slate-400 border-slate-800 hover:text-slate-200'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              {/* Device List Container */}
              {filteredAndSortedDevices.length === 0 ? (
                <div className="text-center py-8 bg-slate-900/50 border border-slate-800/80 rounded-2xl">
                  <p className="text-xs text-slate-400">
                    Tidak ada perangkat pada kategori filter ini.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  {filteredAndSortedDevices.map((dev) => (
                    <DeviceCard
                      key={dev.mac}
                      device={dev}
                      alias={deviceAliases[dev.mac]}
                      limitMB={deviceQuotaLimits[dev.mac] || 0}
                      totalGlobalMB={totalCombinedMB}
                      isMonitoring={isMonitoring}
                      onEditAlias={(ip, mac) => setAliasTarget({ ip, mac })}
                      onEditLimit={(mac, name) => setLimitTarget({ mac, name })}
                    />
                  ))}
                </div>
              )}
            </section>
          </main>
        ) : (
          /* TAB 2: PANDUAN NON-ROOT & KODE SUMBER KOTLIN (APK) */
          <NativeCodeTab onToast={showToast} />
        )}

        {/* MODALS */}
        <SsidModal
          isOpen={isSsidModalOpen}
          initialSsid={savedSsid}
          onClose={() => setIsSsidModalOpen(false)}
          onSave={handleSaveSsid}
        />

        <AliasModal
          target={aliasTarget}
          initialAlias={aliasTarget ? deviceAliases[aliasTarget.mac] || '' : ''}
          onClose={() => setAliasTarget(null)}
          onSave={handleSaveAlias}
        />

        <LimitModal
          target={limitTarget}
          initialLimit={limitTarget ? deviceQuotaLimits[limitTarget.mac] || 0 : 0}
          onClose={() => setLimitTarget(null)}
          onSave={handleSaveQuotaLimit}
        />

        {/* CUSTOM TOAST MESSAGE BOX */}
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-800 border border-cyan-500/40 text-xs font-medium text-white shadow-xl whitespace-nowrap max-w-[92vw]"
          >
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span className="truncate">{toastMessage}</span>
          </div>
        )}
      </div>
    </div>
  );
}

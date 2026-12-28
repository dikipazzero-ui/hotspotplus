import { useState } from 'react';
import JSZip from 'jszip';
import {
  Check,
  Copy,
  Cpu,
  Download,
  FileCode,
  FileTerminal,
  Loader2,
  Server,
  Wrench,
} from 'lucide-react';
import {
  ANDROID_MANIFEST_XML,
  APP_BUILD_GRADLE_KTS,
  GRADLE_PROPERTIES,
  LOCAL_PROXY_SERVICE_KT,
  MAIN_ACTIVITY_KT,
  PROGUARD_RULES_PRO,
  README_BUILD_APK,
  ROOT_BUILD_GRADLE_KTS,
  SETTINGS_GRADLE_KTS,
  STRINGS_XML,
  THEMES_XML,
} from '../data/nativeCode';
import { copyToClipboard } from '../utils/formatters';

interface NativeCodeTabProps {
  onToast: (message: string) => void;
}

interface CodeBlockProps {
  id: string;
  filename: string;
  icon: 'xml' | 'server' | 'terminal' | 'gradle';
  code: string;
  isCopied: boolean;
  onCopy: (id: string, code: string) => void;
}

function CodeBlock({ id, filename, icon, code, isCopied, onCopy }: CodeBlockProps) {
  const renderIcon = () => {
    if (icon === 'xml') return <FileCode className="w-4 h-4 text-emerald-400 shrink-0" />;
    if (icon === 'server') return <Server className="w-4 h-4 text-emerald-400 shrink-0" />;
    if (icon === 'gradle') return <Wrench className="w-4 h-4 text-amber-400 shrink-0" />;
    return <FileTerminal className="w-4 h-4 text-cyan-400 shrink-0" />;
  };

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
      <div className="flex items-center justify-between px-3.5 py-2.5 bg-slate-850 border-b border-slate-800">
        <div className="flex items-center gap-2 min-w-0">
          {renderIcon()}
          <span className="font-mono text-xs font-semibold text-slate-200 truncate">
            {filename}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onCopy(id, code)}
          className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-medium text-cyan-400 transition-colors whitespace-nowrap shrink-0 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
        >
          {isCopied ? (
            <>
              <Check className="w-3 h-3 text-emerald-400" />
              <span className="text-emerald-400">Disalin</span>
            </>
          ) : (
            <>
              <Copy className="w-3 h-3" />
              <span>Salin</span>
            </>
          )}
        </button>
      </div>
      <pre className="selectable-code p-3.5 text-[11px] font-mono text-slate-300 overflow-x-auto leading-relaxed max-h-96">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function NativeCodeTab({ onToast }: NativeCodeTabProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const handleCopy = async (id: string, code: string) => {
    const ok = await copyToClipboard(code);
    if (ok) {
      setCopiedId(id);
      onToast('Kode berhasil disalin ke clipboard');
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 1800);
    } else {
      onToast('Gagal menyalin kode');
    }
  };

  const handleDownloadAndroidZip = async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const zip = new JSZip();
      const root = zip.folder('HotspotMonitorPro-Android');
      if (!root) throw new Error('Failed to create zip folder');

      root.file('build.gradle.kts', ROOT_BUILD_GRADLE_KTS);
      root.file('settings.gradle.kts', SETTINGS_GRADLE_KTS);
      root.file('gradle.properties', GRADLE_PROPERTIES);
      root.file('README_BUILD_APK.md', README_BUILD_APK);

      const app = root.folder('app');
      app?.file('build.gradle.kts', APP_BUILD_GRADLE_KTS);
      app?.file('proguard-rules.pro', PROGUARD_RULES_PRO);

      const main = app?.folder('src/main');
      main?.file('AndroidManifest.xml', ANDROID_MANIFEST_XML);
      main?.file(
        'java/com/hotspot/monitor/nonroot/MainActivity.kt',
        MAIN_ACTIVITY_KT
      );
      main?.file(
        'java/com/hotspot/monitor/nonroot/LocalProxyService.kt',
        LOCAL_PROXY_SERVICE_KT
      );
      main?.file('res/values/strings.xml', STRINGS_XML);
      main?.file('res/values/themes.xml', THEMES_XML);
      main?.file(
        'assets/README.txt',
        'Salin hasil build web (npx vite build --base=./) dari folder dist/ ke folder ini.'
      );

      const blob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'HotspotMonitorPro-Android.zip';
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      onToast('Proyek Android Studio berhasil diunduh (.zip)');
    } catch {
      onToast('Gagal membuat file ZIP proyek Android');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <main className="flex-1 px-4 lg:px-6 py-4 space-y-4">
      {/* Unduh Proyek Android Studio Siap Build */}
      <section className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/50 via-slate-900 to-cyan-950/40 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-white">Proyek Android Studio (Siap Build APK)</h2>
          <p className="text-xs text-slate-300 leading-relaxed">
            Berisi struktur Gradle lengkap, perbaikan <code className="text-cyan-300 font-mono">LocalProxyService</code> (bukan VpnService kosong), deteksi IP gateway otomatis, dan izin Android 13/14+.
          </p>
        </div>
        <button
          type="button"
          onClick={handleDownloadAndroidZip}
          disabled={isExporting}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-400 hover:bg-emerald-300 disabled:opacity-60 text-slate-950 text-xs font-bold transition-all whitespace-nowrap shrink-0 active:scale-95"
        >
          {isExporting ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Menyiapkan ZIP...</span>
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              <span>Unduh Proyek (.zip)</span>
            </>
          )}
        </button>
      </section>

      {/* Penjelasan Teknis Non-Root Per-Perangkat */}
      <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-2.5">
        <div className="flex items-center gap-2 text-cyan-400">
          <Cpu className="w-4 h-4 shrink-0" />
          <h3 className="text-xs font-bold uppercase tracking-wider">
            Perbaikan Arsitektur APK Non-Root
          </h3>
        </div>
        <ul className="text-xs text-slate-400 space-y-1.5 list-disc pl-4 leading-relaxed">
          <li>
            <strong className="text-slate-200">LocalProxyService.kt:</strong> Sekarang memakai{' '}
            <code className="text-emerald-400 font-mono">Service</code> murni dengan notifikasi
            Android 14+ (<code className="text-cyan-400 font-mono">specialUse</code>), parsing
            header HTTP/HTTPS CONNECT aman, serta rewrite URL absolut &amp; penghapusan{' '}
            <code className="text-cyan-400 font-mono">Proxy-Connection</code>.
          </li>
          <li>
            <strong className="text-slate-200">Deteksi Gateway Otomatis:</strong>{' '}
            <code className="text-cyan-400 font-mono">MainActivity.kt</code> memindai interface
            jaringan (<code className="text-cyan-400 font-mono">ap0</code>,{' '}
            <code className="text-cyan-400 font-mono">wlan1</code>,{' '}
            <code className="text-cyan-400 font-mono">swlan0</code>, dll.) sehingga IP proxy tidak
            lagi terpaku di <code className="text-amber-300 font-mono">192.168.43.1</code>.
          </li>
          <li>
            <strong className="text-slate-200">Tahan Blokir SELinux Android 10+:</strong> Klien
            yang lewat proxy selalu terdeteksi lewat socket masuk, ditambah fallback{' '}
            <code className="text-cyan-400 font-mono">ip neigh</code> dan{' '}
            <code className="text-cyan-400 font-mono">/proc/net/arp</code> bila tersedia.
          </li>
        </ul>
      </div>

      {/* File 1: AndroidManifest.xml */}
      <CodeBlock
        id="manifest"
        filename="app/src/main/AndroidManifest.xml"
        icon="xml"
        code={ANDROID_MANIFEST_XML}
        isCopied={copiedId === 'manifest'}
        onCopy={handleCopy}
      />

      {/* File 2: LocalProxyService.kt */}
      <CodeBlock
        id="proxy"
        filename="app/src/main/java/com/hotspot/monitor/nonroot/LocalProxyService.kt"
        icon="server"
        code={LOCAL_PROXY_SERVICE_KT}
        isCopied={copiedId === 'proxy'}
        onCopy={handleCopy}
      />

      {/* File 3: MainActivity.kt */}
      <CodeBlock
        id="kotlin"
        filename="app/src/main/java/com/hotspot/monitor/nonroot/MainActivity.kt"
        icon="terminal"
        code={MAIN_ACTIVITY_KT}
        isCopied={copiedId === 'kotlin'}
        onCopy={handleCopy}
      />

      {/* File 4: app/build.gradle.kts */}
      <CodeBlock
        id="gradle"
        filename="app/build.gradle.kts"
        icon="gradle"
        code={APP_BUILD_GRADLE_KTS}
        isCopied={copiedId === 'gradle'}
        onCopy={handleCopy}
      />
    </main>
  );
}

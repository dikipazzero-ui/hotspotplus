import { useEffect, useState, type FormEvent } from 'react';
import { X } from 'lucide-react';

interface SsidModalProps {
  isOpen: boolean;
  initialSsid: string;
  onClose: () => void;
  onSave: (ssid: string) => void;
}

export function SsidModal({ isOpen, initialSsid, onClose, onSave }: SsidModalProps) {
  const [value, setValue] = useState(initialSsid);

  useEffect(() => {
    if (isOpen) setValue(initialSsid);
  }, [isOpen, initialSsid]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSave(value.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="ssid-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-sm p-4 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3 id="ssid-modal-title" className="text-sm font-bold text-white">
            Ubah Label SSID Hotspot
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg transition-colors"
            aria-label="Tutup modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div>
          <label htmlFor="ssid-input" className="block text-xs text-slate-400 mb-1.5">
            Nama Jaringan Hotspot (SSID)
          </label>
          <input
            id="ssid-input"
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
            className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-500"
            placeholder="Contoh: Hotspot_Pribadi"
          />
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 transition-colors"
          >
            Batal
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-950 bg-cyan-400 hover:bg-cyan-300 transition-colors"
          >
            Simpan
          </button>
        </div>
      </form>
    </div>
  );
}

interface AliasModalProps {
  target: { ip: string; mac: string } | null;
  initialAlias: string;
  onClose: () => void;
  onSave: (mac: string, alias: string) => void;
}

export function AliasModal({ target, initialAlias, onClose, onSave }: AliasModalProps) {
  const [value, setValue] = useState(initialAlias);

  useEffect(() => {
    if (target) setValue(initialAlias);
  }, [target, initialAlias]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  if (!target) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    onSave(target.mac, value.trim());
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="alias-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-sm p-4 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3 id="alias-modal-title" className="text-sm font-bold text-white">
            Beri Nama Alias Perangkat
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg transition-colors"
            aria-label="Tutup modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 text-xs space-y-1 font-mono">
          <div className="text-slate-400">
            IP: <span className="text-cyan-400">{target.ip}</span>
          </div>
          <div className="text-slate-400">
            MAC: <span className="text-slate-200">{target.mac}</span>
          </div>
        </div>
        <div>
          <label htmlFor="alias-input" className="block text-xs text-slate-400 mb-1.5">
            Nama Pemilik / Perangkat
          </label>
          <input
            id="alias-input"
            type="text"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
            className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm text-white focus:outline-none focus:border-cyan-500"
            placeholder="Contoh: HP Adik / Laptop Kerja"
          />
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 transition-colors"
          >
            Batal
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-950 bg-emerald-400 hover:bg-emerald-300 transition-colors"
          >
            Simpan Alias
          </button>
        </div>
      </form>
    </div>
  );
}

interface LimitModalProps {
  target: { mac: string; name: string } | null;
  initialLimit: number;
  onClose: () => void;
  onSave: (mac: string, limitMB: number | null) => void;
}

export function LimitModal({ target, initialLimit, onClose, onSave }: LimitModalProps) {
  const [value, setValue] = useState(initialLimit > 0 ? String(initialLimit) : '');

  useEffect(() => {
    if (target) setValue(initialLimit > 0 ? String(initialLimit) : '');
  }, [target, initialLimit]);

  useEffect(() => {
    if (!target) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [target, onClose]);

  if (!target) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = parseFloat(value);
    if (!Number.isNaN(parsed) && parsed > 0) {
      onSave(target.mac, parsed);
    } else {
      onSave(target.mac, null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="limit-modal-title"
    >
      <form
        onSubmit={handleSubmit}
        className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-sm p-4 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <h3 id="limit-modal-title" className="text-sm font-bold text-white">
            Batas Peringatan Kuota Klien
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg transition-colors"
            aria-label="Tutup modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="bg-slate-950 p-2.5 rounded-xl border border-slate-800 text-xs space-y-1 font-mono">
          <div className="text-slate-400">
            Perangkat: <span className="text-white font-sans font-semibold">{target.name}</span>
          </div>
          <div className="text-slate-400">
            IP / MAC: <span className="text-cyan-400">{target.mac}</span>
          </div>
        </div>
        <div>
          <label htmlFor="limit-input" className="block text-xs text-slate-400 mb-1.5">
            Batas Kuota Peringatan (dalam MB, 0 = Tanpa Batas)
          </label>
          <div className="flex items-center gap-2">
            <input
              id="limit-input"
              type="number"
              min="0"
              step="50"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              autoFocus
              className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-700 text-sm font-mono text-white focus:outline-none focus:border-amber-500"
              placeholder="Contoh: 500"
            />
            <span className="text-xs font-mono font-bold text-slate-400">MB</span>
          </div>
          <div className="flex items-center gap-1.5 mt-2">
            <button
              type="button"
              onClick={() => setValue('250')}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-slate-300 transition-colors"
            >
              250 MB
            </button>
            <button
              type="button"
              onClick={() => setValue('500')}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-slate-300 transition-colors"
            >
              500 MB
            </button>
            <button
              type="button"
              onClick={() => setValue('1024')}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-slate-300 transition-colors"
            >
              1 GB
            </button>
            <button
              type="button"
              onClick={() => setValue('0')}
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[11px] font-mono text-rose-400 transition-colors"
            >
              Off
            </button>
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 rounded-xl text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 transition-colors"
          >
            Batal
          </button>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-950 bg-amber-400 hover:bg-amber-300 transition-colors"
          >
            Simpan Batas
          </button>
        </div>
      </form>
    </div>
  );
}

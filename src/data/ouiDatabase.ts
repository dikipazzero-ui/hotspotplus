import type { VendorInfo } from '../types/hotspot';

export const OUI_DATABASE: Record<string, VendorInfo> = {
  '24:F5:AA': { brand: 'Samsung', type: 'phone', color: 'text-blue-400' },
  '8C:F5:A3': { brand: 'Samsung', type: 'phone', color: 'text-blue-400' },
  '64:CC:2E': { brand: 'Xiaomi', type: 'phone', color: 'text-orange-400' },
  'AC:C1:EE': { brand: 'Xiaomi', type: 'phone', color: 'text-orange-400' },
  'F0:18:98': { brand: 'Apple iPhone', type: 'phone', color: 'text-slate-200' },
  '3C:22:FB': { brand: 'Apple MacBook', type: 'laptop', color: 'text-slate-200' },
  'A4:3B:FA': { brand: 'OPPO', type: 'phone', color: 'text-emerald-400' },
  '50:2B:73': { brand: 'Vivo', type: 'phone', color: 'text-cyan-400' },
  '00:1A:2B': { brand: 'ASUS', type: 'laptop', color: 'text-indigo-400' },
  'DC:A6:32': { brand: 'Raspberry Pi', type: 'cpu', color: 'text-rose-400' },
};

export function detectVendorFromMac(mac?: string): VendorInfo {
  if (!mac) {
    return { brand: 'Perangkat Tidak Dikenal', type: 'smartphone', color: 'text-slate-400' };
  }
  const prefix = mac.toUpperCase().substring(0, 8);
  if (OUI_DATABASE[prefix]) {
    return OUI_DATABASE[prefix];
  }
  // Cek bit Locally Administered (Randomized MAC pada Android 10+ / iOS 14+)
  const secondChar = mac.charAt(1).toUpperCase();
  if (['2', '6', 'A', 'E'].includes(secondChar)) {
    return { brand: 'Private MAC (Android/iOS)', type: 'shield', color: 'text-purple-400' };
  }
  return { brand: 'Perangkat Jaringan', type: 'smartphone', color: 'text-slate-400' };
}

export type DeviceStatus = 'REACHABLE' | 'STALE' | string;

export type DeviceFilter = 'ALL' | 'REACHABLE' | 'PROXY';

export type ActiveTab = 'dashboard' | 'native';

export interface ConnectedDevice {
  ip: string;
  mac: string;
  status: DeviceStatus;
  isProxyMode: boolean;
  dlMB: number;
  ulMB: number;
  dlSpeedMBs: number;
  ulSpeedMBs: number;
  connectedSeconds: number;
}

export interface VendorInfo {
  brand: string;
  type: 'phone' | 'laptop' | 'cpu' | 'shield' | 'smartphone';
  color: string;
}

export interface NativeTrafficStats {
  mobileRxBytes?: number;
  mobileTxBytes?: number;
  totalRxBytes?: number;
  totalTxBytes?: number;
  usageStatsGranted?: boolean;
  error?: string;
}

export interface NativeDeviceRecord {
  ip: string;
  mac: string;
  status: string;
  rxBytes?: number;
  txBytes?: number;
  isProxyMode?: boolean;
}

export interface NativeHotspotInfo {
  gatewayIp: string;
  interfaceName: string;
  proxyPort: number;
  proxyRunning: boolean;
  hotspotDetected: boolean;
  usageStatsGranted: boolean;
  androidSdk: number;
}

export interface AndroidHotspotBridge {
  getTrafficStatsJson?: () => string;
  getConnectedDevicesJson?: () => string;
  getHotspotInfoJson?: () => string;
  startProxy?: () => void;
  stopProxy?: () => void;
  resetProxyCounters?: () => void;
  openUsageAccessSettings?: () => void;
}

declare global {
  interface Window {
    AndroidHotspot?: AndroidHotspotBridge;
  }
}

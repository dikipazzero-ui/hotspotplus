export interface FormattedValue {
  val: string;
  unit: string;
}

export function formatBytesFromMB(mb: number): FormattedValue {
  if (mb >= 1024) {
    return { val: (mb / 1024).toFixed(2), unit: 'GB' };
  }
  return { val: mb.toFixed(1), unit: 'MB' };
}

export function formatSpeed(mbPerSec: number): FormattedValue {
  if (mbPerSec < 1) {
    return { val: String(Math.round(mbPerSec * 1024)), unit: 'KB/s' };
  }
  return { val: mbPerSec.toFixed(2), unit: 'MB/s' };
}

export function formatDuration(sec: number): string {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  if (h > 0) return `${h}j ${m}m`;
  if (m > 0) return `${m}m ${s}d`;
  return `${s}d`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy
    }
  }
  try {
    const textArea = document.createElement('textarea');
    textArea.value = text;
    textArea.style.position = 'fixed';
    textArea.style.left = '-9999px';
    document.body.appendChild(textArea);
    textArea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textArea);
    return ok;
  } catch {
    return false;
  }
}

import { useEffect, useRef } from 'react';

interface TrafficChartProps {
  dlHistory: number[];
  ulHistory: number[];
  maxHistory?: number;
}

export function TrafficChart({ dlHistory, ulHistory, maxHistory = 60 }: TrafficChartProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const draw = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const w = rect.width;
      const h = rect.height;

      ctx.clearRect(0, 0, w, h);

      // Grid horizontal halus
      ctx.strokeStyle = 'rgba(51, 65, 85, 0.35)';
      ctx.lineWidth = 1;
      for (let i = 1; i <= 3; i++) {
        const y = (h / 4) * i;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      const maxVal = Math.max(2.5, ...dlHistory, ...ulHistory);
      const stepX = w / Math.max(1, maxHistory - 1);

      const plotSeries = (
        data: number[],
        strokeColor: string,
        fillTop: string,
        fillBottom: string
      ) => {
        if (data.length === 0) return;
        ctx.beginPath();
        data.forEach((val, idx) => {
          const x = idx * stepX;
          const y = h - (val / maxVal) * (h - 10) - 4;
          if (idx === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });

        ctx.strokeStyle = strokeColor;
        ctx.lineWidth = 2;
        ctx.stroke();

        // Area fill
        ctx.lineTo((data.length - 1) * stepX, h);
        ctx.lineTo(0, h);
        ctx.closePath();
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, fillTop);
        grad.addColorStop(1, fillBottom);
        ctx.fillStyle = grad;
        ctx.fill();
      };

      // Gambar Download (Emerald) & Upload (Cyan)
      plotSeries(dlHistory, '#34d399', 'rgba(52, 211, 153, 0.25)', 'rgba(52, 211, 153, 0.0)');
      plotSeries(ulHistory, '#22d3ee', 'rgba(34, 211, 238, 0.20)', 'rgba(34, 211, 238, 0.0)');
    };

    draw();

    const observer = new ResizeObserver(() => draw());
    if (containerRef.current) {
      observer.observe(containerRef.current);
    }
    window.addEventListener('resize', draw);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', draw);
    };
  }, [dlHistory, ulHistory, maxHistory]);

  return (
    <div
      ref={containerRef}
      className="relative h-20 w-full bg-slate-950/70 rounded-xl border border-slate-800/60 overflow-hidden"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
      <span className="absolute top-1.5 right-2 text-[9px] font-mono text-slate-500">Live 60d</span>
    </div>
  );
}

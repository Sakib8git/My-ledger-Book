import type { ReactElement, ReactNode } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type BarShapeProps,
  type TooltipContentProps,
} from 'recharts';
import { formatMoney } from '../../lib/money';

/* Chart tokens — validated (dataviz checks, dark mode) against the dark forest card surface.
   Spending (teal-cyan) and income (moss) pass every colour-vision check as a pair;
   savings (forest mint) is only ever drawn as the single series of its chart. */
export const SERIES = {
  spending: '#2a9fb4',
  income: '#8bab4f',
  savings: '#4fb08a',
  muted: '#3d5751',
} as const;
const GRID = 'rgba(214,240,230,0.07)';
const AXIS = 'rgba(214,240,230,0.18)';
const TICK = { fill: '#a3bab0', fontSize: 12, fontFamily: 'Manrope Variable, Inter Variable, sans-serif' };
const SURFACE = '#0f221d';
const REFERENCE = '#a3bab0';

const moneyTick = (value: number) => (value === 0 ? '0' : formatMoney(value, { compact: true }));

/* ───────────────────────────── Shared pieces ───────────────────────────── */

type TooltipArgs = TooltipContentProps;

function ChartTooltip({ active, payload, label }: TooltipArgs) {
  if (!active || !payload?.length) return null;
  return (
    <div className="min-w-[11rem] rounded-xl border border-line-strong bg-elevated/95 px-3.5 py-2.5 shadow-[var(--shadow-pop)] backdrop-blur-xl">
      <p className="mb-1.5 text-xs font-medium text-fg-3">{label}</p>
      <ul className="space-y-1">
        {payload.map((entry) => (
          <li key={String(entry.dataKey)} className="flex items-center gap-2 text-[13px]">
            <span className="h-[3px] w-3 shrink-0 rounded-full" style={{ background: entry.color }} aria-hidden />
            <span className="num font-semibold text-fg">{formatMoney(Number(entry.value ?? 0))}</span>
            <span className="text-fg-2">{entry.name}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const renderTooltip = (props: TooltipArgs) => <ChartTooltip {...props} />;

export function ChartLegend({ items }: { items: { label: string; color: string; kind?: 'bar' | 'line' }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-fg-2">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-1.5">
          <span
            className={item.kind === 'line' ? 'h-[3px] w-3.5 rounded-full' : 'size-2.5 rounded-[3px]'}
            style={{ background: item.color }}
            aria-hidden
          />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** Column whose data end (away from the baseline) has 4px rounded corners. */
function ColumnShape(props: BarShapeProps): ReactElement {
  const { x = 0, y = 0, width = 0, height = 0, fill } = props;
  const raw = (props as { value?: unknown }).value;
  const value = Array.isArray(raw) ? Number(raw[1]) : Number(raw);
  let top = Number(y);
  let h = Number(height);
  const w = Number(width);
  const negative = h < 0 || value < 0;
  if (h < 0) {
    top += h;
    h = -h;
  }
  if (h <= 0 || w <= 0) return <g />;
  const r = Math.min(4, h, w / 2);
  const left = Number(x);
  const d = negative
    ? `M${left},${top} H${left + w} V${top + h - r} Q${left + w},${top + h} ${left + w - r},${top + h} H${left + r} Q${left},${top + h} ${left},${top + h - r} Z`
    : `M${left},${top + h} V${top + r} Q${left},${top} ${left + r},${top} H${left + w - r} Q${left + w},${top} ${left + w},${top + r} V${top + h} Z`;
  return <path d={d} fill={fill} />;
}

/** Horizontal bar with a rounded right end. */
function BarShape(props: BarShapeProps): ReactElement {
  const x = Number(props.x ?? 0);
  const y = Number(props.y ?? 0);
  let w = Number(props.width ?? 0);
  const h = Number(props.height ?? 0);
  let left = x;
  if (w < 0) {
    left += w;
    w = -w;
  }
  if (w <= 0 || h <= 0) return <g />;
  const r = Math.min(4, w, h / 2);
  const d = `M${left},${y} H${left + w - r} Q${left + w},${y} ${left + w},${y + r} V${y + h - r} Q${left + w},${y + h} ${left + w - r},${y + h} H${left} Z`;
  return <path d={d} fill={props.fill} />;
}

function ChartFrame({ label, height, children }: { label: string; height: number; children: ReactNode }) {
  return (
    <figure role="img" aria-label={label} className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        {children as ReactElement}
      </ResponsiveContainer>
    </figure>
  );
}

const xAxisProps = {
  tickLine: false,
  axisLine: { stroke: AXIS },
  tick: TICK,
  tickMargin: 8,
  interval: 'preserveStartEnd' as const,
};
const yAxisProps = {
  tickLine: false,
  axisLine: false,
  tick: TICK,
  tickFormatter: moneyTick,
  width: 56,
};

/* ───────────────────────────── Chart types ───────────────────────────── */

export interface TrendPoint {
  label: string;
  [key: string]: number | string;
}

interface AreaTrendProps {
  data: TrendPoint[];
  dataKey: string;
  name: string;
  color: string;
  label: string;
  height?: number;
  /** Optional dashed reference line, e.g. the average. */
  reference?: { value: number; label: string };
}

/** Single-series line with a light area wash and a crosshair tooltip. */
export function AreaTrendChart({ data, dataKey, name, color, label, height = 260, reference }: AreaTrendProps) {
  const gradientId = `grad-${dataKey}`;
  return (
    <ChartFrame label={label} height={height}>
      <AreaChart data={data} margin={{ top: 16, right: 12, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.22} />
            <stop offset="100%" stopColor={color} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" {...xAxisProps} />
        <YAxis {...yAxisProps} />
        <Tooltip content={renderTooltip} cursor={{ stroke: AXIS, strokeWidth: 1 }} />
        {reference && reference.value > 0 && (
          <ReferenceLine
            y={reference.value}
            stroke={REFERENCE}
            strokeWidth={1.5}
            strokeDasharray="6 4"
            label={{ value: reference.label, position: 'insideTopRight', fill: REFERENCE, fontSize: 11 }}
          />
        )}
        <Area
          type="monotone"
          dataKey={dataKey}
          name={name}
          stroke={color}
          strokeWidth={2}
          fill={`url(#${gradientId})`}
          dot={false}
          activeDot={{ r: 5, fill: color, stroke: SURFACE, strokeWidth: 2 }}
          isAnimationActive={false}
        />
      </AreaChart>
    </ChartFrame>
  );
}

interface ColumnsProps {
  data: TrendPoint[];
  series: { key: string; name: string; color: string }[];
  label: string;
  height?: number;
}

/** Grouped columns (one or more series) sharing a single money axis. */
export function ColumnChart({ data, series, label, height = 260 }: ColumnsProps) {
  return (
    <ChartFrame label={label} height={height}>
      <BarChart data={data} margin={{ top: 16, right: 12, bottom: 0, left: 0 }} barGap={2} barCategoryGap="28%">
        <CartesianGrid vertical={false} stroke={GRID} />
        <XAxis dataKey="label" {...xAxisProps} />
        <YAxis {...yAxisProps} />
        <ReferenceLine y={0} stroke={AXIS} />
        <Tooltip content={renderTooltip} cursor={{ fill: 'rgba(255,255,255,0.035)' }} />
        {series.map((s) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} maxBarSize={24} shape={ColumnShape} isAnimationActive={false} />
        ))}
      </BarChart>
    </ChartFrame>
  );
}

interface HighlightColumnsProps {
  data: { label: string; value: number; highlight: boolean }[];
  name: string;
  label: string;
  height?: number;
}

/** One series; the highlighted column (e.g. the selected month) in the accent, the rest muted. */
export function HighlightColumnChart({ data, name, label, height = 140 }: HighlightColumnsProps) {
  return (
    <ChartFrame label={label} height={height}>
      <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }} barCategoryGap="30%">
        <XAxis dataKey="label" tickLine={false} axisLine={{ stroke: AXIS }} tick={{ ...TICK, fontSize: 11 }} tickMargin={6} />
        <Tooltip content={renderTooltip} cursor={{ fill: 'rgba(255,255,255,0.035)' }} />
        <Bar dataKey="value" name={name} maxBarSize={24} shape={ColumnShape} isAnimationActive={false}>
          {data.map((d) => (
            <Cell key={d.label} fill={d.highlight ? SERIES.spending : SERIES.muted} />
          ))}
        </Bar>
      </BarChart>
    </ChartFrame>
  );
}

interface HorizontalBarsProps {
  data: TrendPoint[];
  series: { key: string; name: string; color: string }[];
  label: string;
}

/** Horizontal grouped bars for category comparison; height grows with the rows. */
export function HorizontalBarChart({ data, series, label }: HorizontalBarsProps) {
  const rowHeight = series.length > 1 ? 44 : 32;
  const height = Math.max(160, data.length * rowHeight + 40);
  return (
    <ChartFrame label={label} height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 0, left: 0 }} barGap={2} barCategoryGap="22%">
        <CartesianGrid horizontal={false} stroke={GRID} />
        <XAxis type="number" tickLine={false} axisLine={{ stroke: AXIS }} tick={TICK} tickFormatter={moneyTick} />
        <YAxis type="category" dataKey="label" tickLine={false} axisLine={false} tick={{ ...TICK, fill: '#c4d6ce' }} width={118} />
        <Tooltip content={renderTooltip} cursor={{ fill: 'rgba(255,255,255,0.035)' }} />
        {series.map((s) => (
          <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} maxBarSize={14} shape={BarShape} isAnimationActive={false} />
        ))}
      </BarChart>
    </ChartFrame>
  );
}

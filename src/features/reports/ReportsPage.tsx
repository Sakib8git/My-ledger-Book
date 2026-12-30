import { ArrowLeftRight, BarChart3, LineChart, RotateCcw } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { AreaTrendChart, ChartLegend, ColumnChart, HorizontalBarChart, SERIES } from '../../components/charts/Charts';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Delta, EmptyState, PageHeader } from '../../components/ui/display';
import { SegmentedControl } from '../../components/ui/fields';
import { MonthPicker } from '../../components/ui/MonthPicker';
import { buildComparison, buildTrend, compareAmounts, isEmptyMonth, type Change } from '../../domain/reports';
import { addMonthsToKey, currentMonthKey, formatMonth, type MonthKey } from '../../lib/date';
import { formatMoney, formatPercent, sumMoney } from '../../lib/money';
import { useFinance } from '../../state/FinanceProvider';
import { ExportPanel } from './ExportPanel';

type Range = '6' | '12';

export function ReportsPage() {
  const { data } = useFinance();
  const thisMonth = currentMonthKey();
  const [base, setBase] = useState<MonthKey>(addMonthsToKey(thisMonth, -1));
  const [compare, setCompare] = useState<MonthKey>(thisMonth);
  const [range, setRange] = useState<Range>('6');

  const comparison = useMemo(() => buildComparison(data, base, compare), [data, base, compare]);
  const endMonth = base > compare ? base : compare;
  const months = Number(range);

  // One extra month so the first row of the table also has a "vs previous month" value.
  const trendWithLead = useMemo(() => buildTrend(data, endMonth, months + 1), [data, endMonth, months]);
  const trend = trendWithLead.slice(1);
  const trendHasData = trend.some((s) => !isEmptyMonth(s));

  const chartData = trend.map((s) => ({
    label: formatMonth(s.month, months > 6 ? 'tiny' : 'short'),
    spent: s.totalSpent,
    income: s.salary,
    savings: s.monthlySavings,
    accumulated: s.accumulatedSavings,
  }));
  // Averages are shown in whole taka; paisa would be false precision here.
  const averageSpent = trend.length ? Math.round(sumMoney(trend.map((s) => s.totalSpent)) / trend.length) : 0;

  const baseLabel = formatMonth(base, 'short');
  const compareLabel = formatMonth(compare, 'short');
  const sameMonth = base === compare;

  const categoryRows = comparison.categories.filter((c) => c.change.previous > 0 || c.change.current > 0);
  const categoryChartData = categoryRows.slice(0, 8).map((c) => ({ label: c.categoryName, base: c.change.previous, compare: c.change.current }));

  return (
    <div className="space-y-6">
      <PageHeader title="Reports" description="How your income, spending and savings change from month to month." />

      <ExportPanel viewedMonth={compare} />

      {/* Filter row: scopes the comparison and trends below */}
      <div className="card flex flex-col gap-4 p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[13px] font-medium text-fg-2">Compare</span>
          <MonthPicker value={base} onChange={setBase} steppers={false} align="left" label="First month" />
          <Button
            variant="ghost"
            size="icon"
            onClick={() => {
              setBase(compare);
              setCompare(base);
            }}
            aria-label="Swap months"
            title="Swap months"
          >
            <ArrowLeftRight className="size-4" />
          </Button>
          <MonthPicker value={compare} onChange={setCompare} steppers={false} align="left" label="Second month" />
          {(base !== addMonthsToKey(thisMonth, -1) || compare !== thisMonth) && (
            <Button
              variant="ghost"
              size="sm"
              icon={<RotateCcw className="size-3.5" />}
              onClick={() => {
                setBase(addMonthsToKey(thisMonth, -1));
                setCompare(thisMonth);
              }}
            >
              This vs last month
            </Button>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[13px] font-medium text-fg-2">Trend</span>
          <SegmentedControl
            label="Trend range"
            value={range}
            onChange={setRange}
            options={[
              { value: '6', label: '6 months' },
              { value: '12', label: '12 months' },
            ]}
          />
        </div>
      </div>

      {sameMonth ? (
        <div className="card p-5 text-sm text-fg-2">Choose two different months to compare.</div>
      ) : (
        <>
          <Headline change={comparison.totalSpent} baseMonth={base} compareMonth={compare} />

          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <MetricCard label="Salary" change={comparison.salary} increaseIs="good" baseLabel={baseLabel} />
            <MetricCard label="Total expenses" change={comparison.totalSpent} increaseIs="bad" baseLabel={baseLabel} />
            <MetricCard label="Monthly savings" change={comparison.monthlySavings} increaseIs="good" baseLabel={baseLabel} hint="Salary − expenses" />
            <MetricCard label="Moved to savings" change={comparison.netSaved} increaseIs="good" baseLabel={baseLabel} />
            <MetricCard label="Transactions" change={comparison.transactionCount} increaseIs="neutral" baseLabel={baseLabel} format="count" />
          </div>

          <Card title="Spending by category" subtitle={`${baseLabel} compared with ${compareLabel}`}>
            {categoryRows.length === 0 ? (
              <EmptyState compact icon={<BarChart3 className="size-5" />} title="No spending in either month" description="Category comparisons appear once either month has expenses." />
            ) : (
              <div className="grid gap-6 xl:grid-cols-[1.1fr_1fr]">
                <div>
                  <div className="mb-3">
                    <ChartLegend
                      items={[
                        { label: formatMonth(base), color: SERIES.muted },
                        { label: formatMonth(compare), color: SERIES.spending },
                      ]}
                    />
                  </div>
                  <HorizontalBarChart
                    data={categoryChartData}
                    series={[
                      { key: 'base', name: formatMonth(base), color: SERIES.muted },
                      { key: 'compare', name: formatMonth(compare), color: SERIES.spending },
                    ]}
                    label={`Spending by category, ${formatMonth(base)} versus ${formatMonth(compare)}`}
                  />
                  {categoryRows.length > 8 && <p className="mt-2 text-xs text-fg-2">Chart shows the 8 largest categories; the table lists all.</p>}
                </div>
                <div className="overflow-x-auto">
                  <table className="num w-full min-w-[420px] text-[13px]">
                    <thead>
                      <tr className="border-b border-line text-left text-[11.5px] font-semibold tracking-wide text-fg-2 uppercase">
                        <th className="py-2 pr-3">Category</th>
                        <th className="px-2 py-2 text-right">{baseLabel}</th>
                        <th className="px-2 py-2 text-right">{compareLabel}</th>
                        <th className="py-2 pl-2 text-right">Change</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line">
                      {categoryRows.map((c) => (
                        <tr key={c.categoryId}>
                          <td className="py-2.5 pr-3 font-medium text-fg">{c.categoryName}</td>
                          <td className="px-2 py-2.5 text-right text-fg-2">{formatMoney(c.change.previous)}</td>
                          <td className="px-2 py-2.5 text-right text-fg">{formatMoney(c.change.current)}</td>
                          <td className="py-2.5 pl-2 text-right">
                            <Delta change={c.change} increaseIs="bad" />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </Card>
        </>
      )}

      <section aria-labelledby="trends-heading" className="space-y-4">
        <div className="flex items-baseline justify-between">
          <h2 id="trends-heading" className="font-display text-[21px] font-semibold tracking-tight text-fg">
            Trends
          </h2>
          <p className="text-[13px] text-fg-2">
            {formatMonth(trend[0]?.month ?? endMonth, 'short')} – {formatMonth(endMonth, 'short')}
          </p>
        </div>
        {!trendHasData ? (
          <div className="card">
            <EmptyState icon={<LineChart className="size-5" />} title="No data in this period" description="Set a salary and record expenses to see trends over time." />
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard title="Monthly spending" subtitle={`Average ${formatMoney(averageSpent)} a month`}>
              <AreaTrendChart
                data={chartData}
                dataKey="spent"
                name="Spent"
                color={SERIES.spending}
                label="Monthly spending trend"
                reference={{ value: averageSpent, label: `Avg ${formatMoney(averageSpent, { compact: true })}` }}
              />
            </ChartCard>
            <ChartCard
              title="Income vs expenses"
              legend={
                <ChartLegend
                  items={[
                    { label: 'Salary', color: SERIES.income },
                    { label: 'Expenses', color: SERIES.spending },
                  ]}
                />
              }
            >
              <ColumnChart
                data={chartData}
                series={[
                  { key: 'income', name: 'Salary', color: SERIES.income },
                  { key: 'spent', name: 'Expenses', color: SERIES.spending },
                ]}
                label="Monthly salary compared with expenses"
              />
            </ChartCard>
            <ChartCard title="Monthly savings" subtitle="Salary − expenses each month">
              <ColumnChart data={chartData} series={[{ key: 'savings', name: 'Monthly savings', color: SERIES.savings }]} label="Monthly savings trend" />
            </ChartCard>
            <ChartCard title="Accumulated savings" subtitle="Total saved at each month end">
              <AreaTrendChart data={chartData} dataKey="accumulated" name="Accumulated" color={SERIES.savings} label="Accumulated savings over time" />
            </ChartCard>
          </div>
        )}
      </section>

      <Card title="Monthly summaries" subtitle="Every figure comes from your recorded transactions" bodyClassName="px-0 sm:px-0 pb-2">
        <div className="overflow-x-auto">
          <table className="num w-full min-w-[860px] text-[13px]">
            <thead>
              <tr className="border-y border-line bg-white/[0.025] text-left text-[11.5px] font-semibold tracking-wide text-fg-2 uppercase">
                <th className="px-5 py-2.5 sm:px-6">Month</th>
                <th className="px-3 py-2.5 text-right">Salary</th>
                <th className="px-3 py-2.5 text-right">Expenses</th>
                <th className="px-3 py-2.5 text-right">vs previous</th>
                <th className="px-3 py-2.5 text-right">Monthly savings</th>
                <th className="px-3 py-2.5 text-right">Rate</th>
                <th className="px-3 py-2.5 text-right">Moved to savings</th>
                <th className="px-3 py-2.5 text-right">Accumulated</th>
                <th className="px-5 py-2.5 text-right sm:px-6">Txns</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {[...trend].reverse().map((s) => {
                const index = trendWithLead.findIndex((t) => t.month === s.month);
                const prev = trendWithLead[index - 1];
                const highlight = s.month === base || s.month === compare;
                return (
                  <tr key={s.month} className={highlight ? 'bg-teal/10' : ''}>
                    <td className="px-5 py-3 font-medium text-fg sm:px-6">
                      {formatMonth(s.month, 'short')}
                      {isEmptyMonth(s) && <span className="ml-2 text-xs font-normal text-fg-3">no activity</span>}
                    </td>
                    <td className="px-3 py-3 text-right text-fg-2">{formatMoney(s.salary)}</td>
                    <td className="px-3 py-3 text-right font-medium text-fg">{formatMoney(s.totalSpent)}</td>
                    <td className="px-3 py-3 text-right">{prev ? <Delta change={compareAmounts(prev.totalSpent, s.totalSpent)} increaseIs="bad" showDifference={false} /> : '—'}</td>
                    <td className={`px-3 py-3 text-right ${s.monthlySavings < 0 ? 'text-negative' : 'text-fg'}`}>{formatMoney(s.monthlySavings)}</td>
                    <td className="px-3 py-3 text-right text-fg-2">{formatPercent(s.savingsRate)}</td>
                    <td className="px-3 py-3 text-right text-fg-2">{formatMoney(s.netSaved)}</td>
                    <td className="px-3 py-3 text-right font-medium text-fg">{formatMoney(s.accumulatedSavings)}</td>
                    <td className="px-5 py-3 text-right text-fg-2 sm:px-6">{s.transactionCount}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}

function Headline({ change, baseMonth, compareMonth }: { change: Change; baseMonth: MonthKey; compareMonth: MonthKey }) {
  const a = formatMonth(baseMonth);
  const b = formatMonth(compareMonth);
  let text: ReactNode;
  if (change.previous === 0 && change.current === 0) text = <>No spending was recorded in either {a} or {b}.</>;
  else if (change.previous === 0) text = <>You spent {formatMoney(change.current)} in {b}. Nothing was recorded in {a}, so there is no percentage change.</>;
  else if (change.direction === 'flat') text = <>You spent exactly the same in {b} as in {a}: {formatMoney(change.current)}.</>;
  else
    text = (
      <>
        You spent <strong>{formatMoney(Math.abs(change.difference))} {change.direction === 'up' ? 'more' : 'less'}</strong> in {b} than in {a} (
        {formatPercent(change.percent, { sign: true })}).
      </>
    );
  return (
    <div className={`rounded-2xl border px-5 py-4 text-[15px] ${change.direction === 'up' && change.previous > 0 ? 'border-negative/30 bg-negative/12 text-negative' : change.direction === 'down' ? 'border-positive/30 bg-positive/12 text-positive' : 'border-line bg-card text-fg-2'}`}>
      {text}
    </div>
  );
}

function MetricCard({
  label,
  change,
  increaseIs,
  baseLabel,
  hint,
  format = 'money',
}: {
  label: string;
  change: Change;
  increaseIs: 'good' | 'bad' | 'neutral';
  baseLabel: string;
  hint?: string;
  format?: 'money' | 'count';
}) {
  const show = (v: number) => (format === 'money' ? formatMoney(v) : v.toLocaleString('en-IN'));
  return (
    <div className="card flex flex-col p-5">
      <p className="text-[13px] font-medium text-fg-2">{label}</p>
      <p className="mt-2 text-[24px] leading-tight font-semibold tracking-tight text-fg">{show(change.current)}</p>
      <p className="mt-1 text-[12.5px] text-fg-2">
        {baseLabel}: {show(change.previous)}
        {hint && <span className="text-fg-3"> · {hint}</span>}
      </p>
      <div className="mt-3 border-t border-line pt-3">
        <Delta change={change} increaseIs={increaseIs} format={format} />
      </div>
    </div>
  );
}

function ChartCard({ title, subtitle, legend, children }: { title: string; subtitle?: string; legend?: ReactNode; children: ReactNode }) {
  return (
    <Card title={title} subtitle={subtitle} action={legend}>
      {children}
    </Card>
  );
}

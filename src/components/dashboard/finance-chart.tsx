'use client';

import { useMemo } from 'react';
import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from 'recharts';
import {
  ChartConfig,
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
} from '@/components/ui/chart';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection } from 'firebase/firestore';
import type { Expense, Sale, Transaction } from '@/lib/types';
import { endOfMonth, format, startOfMonth, subMonths } from 'date-fns';
import { formatMoney } from '@/lib/app-config';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { computePeriodFinanceSummary } from '@/lib/finance-utils';
import { Loader2 } from 'lucide-react';

const chartConfig = {
  income: {
    label: 'Income',
    color: '#10b981',
  },
  expenses: {
    label: 'Expenses',
    color: '#f43f5e',
  },
} satisfies ChartConfig;

export function FinanceChart() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { config: businessConfig } = useBusinessSettings();

  const txQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'transactions') : null),
    [firestore, user]
  );
  const expQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'expenses') : null),
    [firestore, user]
  );
  const salesQuery = useMemoFirebase(
    () => (firestore && user ? collection(firestore, 'sales') : null),
    [firestore, user]
  );

  const { data: transactions, isLoading: loadingTx } = useCollection<Transaction>(txQuery);
  const { data: expenses, isLoading: loadingExp } = useCollection<Expense>(expQuery);
  const { data: sales, isLoading: loadingSales } = useCollection<Sale>(salesQuery);

  const chartData = useMemo(() => {
    const txs = transactions || [];
    const exps = expenses || [];
    const sls = sales || [];
    const now = new Date();
    const rows: { month: string; income: number; expenses: number }[] = [];

    for (let i = 6; i >= 0; i--) {
      const target = subMonths(now, i);
      const from = startOfMonth(target);
      const to = endOfMonth(target);
      const summary = computePeriodFinanceSummary(txs, exps, sls, from, to);
      rows.push({
        month: format(target, 'MMM yy'),
        income: Number(summary.income.toFixed(businessConfig.currency.decimals)),
        expenses: Number(summary.expenses.toFixed(businessConfig.currency.decimals)),
      });
    }

    return rows;
  }, [transactions, expenses, sales, businessConfig.currency.decimals]);

  if (loadingTx || loadingExp || loadingSales) {
    return (
      <div className="min-h-[260px] w-full flex items-center justify-center text-sm text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin mr-2" />
        Loading monthly cash flow...
      </div>
    );
  }

  return (
    <ChartContainer config={chartConfig} className="min-h-[260px] w-full">
      <BarChart accessibilityLayer data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 5 }}>
        <CartesianGrid vertical={false} strokeDasharray="3 3" />
        <XAxis dataKey="month" tickLine={false} tickMargin={10} axisLine={false} />
        <YAxis
          tickLine={false}
          axisLine={false}
          tickMargin={8}
          tickFormatter={(v) => {
            const num = Number(v) || 0;
            if (Math.abs(num) >= 1000) {
              return `${businessConfig.currency.symbol}${(num / 1000).toFixed(1)}k`;
            }
            return `${businessConfig.currency.symbol}${num}`;
          }}
        />
        <ChartTooltip
          cursor={false}
          content={
            <ChartTooltipContent
              formatter={(value, name) => (
                <div className="flex items-center justify-between gap-4 w-full">
                  <span className="text-muted-foreground capitalize">{String(name)}</span>
                  <span className="font-mono font-semibold">
                    {formatMoney(Number(value) || 0, businessConfig)}
                  </span>
                </div>
              )}
            />
          }
        />
        <ChartLegend content={<ChartLegendContent />} />
        <Bar dataKey="income" fill="var(--color-income)" radius={[4, 4, 0, 0]} />
        <Bar dataKey="expenses" fill="var(--color-expenses)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ChartContainer>
  );
}

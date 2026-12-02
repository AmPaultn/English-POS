"use client"

import { Bar, BarChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { useMemo } from 'react';
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where, Timestamp } from 'firebase/firestore';
import type { Sale } from '@/lib/types';
import { subMonths, startOfMonth, format } from 'date-fns';

const chartConfig = {
  revenue: {
    label: "Revenue",
    color: "hsl(var(--chart-1))",
  },
} satisfies ChartConfig

export default function SalesChart() {
    const firestore = useFirestore();
    const { user } = useUser();
    const sevenMonthsAgo = startOfMonth(subMonths(new Date(), 6));

    const salesQuery = useMemoFirebase(() => {
        if (!firestore || !user) return null;
        return query(
            collection(firestore, 'sales'),
            where('timestamp', '>=', Timestamp.fromDate(sevenMonthsAgo))
        );
    }, [firestore, user]);

    const { data: sales, isLoading } = useCollection<Sale>(salesQuery);
    
    const chartData = useMemo(() => {
        if (!sales) return [];

        const monthlyData: { [key: string]: number } = {};

        // Initialize last 7 months
        for (let i = 6; i >= 0; i--) {
            const date = subMonths(new Date(), i);
            const monthKey = format(date, 'MMM yy');
            monthlyData[monthKey] = 0;
        }

        sales.forEach(sale => {
            if (sale.status === 'refunded' || !sale.timestamp) return;
            const saleDate = sale.timestamp.toDate ? sale.timestamp.toDate() : new Date(sale.timestamp);
            const monthKey = format(saleDate, 'MMM yy');
            if (monthKey in monthlyData) {
                monthlyData[monthKey] += sale.amount;
            }
        });

        return Object.keys(monthlyData).map(month => ({ month, revenue: monthlyData[month] }));

    }, [sales]);


  if (isLoading) {
      return <div className="min-h-[200px] w-full flex items-center justify-center"><p>Loading chart data...</p></div>;
  }

  return (
    <ChartContainer config={chartConfig} className="min-h-[200px] w-full">
      <BarChart accessibilityLayer data={chartData} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="month"
          tickLine={false}
          tickMargin={10}
          axisLine={false}
        />
        <YAxis tickLine={false} axisLine={false} tickMargin={10} tickFormatter={(value) => `${value/1000}k TND`} />
        <ChartTooltip
          cursor={false}
          content={<ChartTooltipContent indicator="dot" formatter={(value) => `${Number(value).toFixed(2)} TND`} />}
        />
        <Bar dataKey="revenue" fill="var(--color-revenue)" radius={4} />
      </BarChart>
    </ChartContainer>
  )
}

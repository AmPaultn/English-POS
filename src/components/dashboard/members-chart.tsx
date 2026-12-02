"use client"

import { Line, LineChart, CartesianGrid, XAxis, YAxis } from "recharts"
import { useMemo } from 'react';
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart"
import { useCollection, useFirestore, useUser, useMemoFirebase } from '@/firebase';
import { collection, query, where, Timestamp } from 'firebase/firestore';
import type { Member } from '@/lib/types';
import { subMonths, startOfMonth, format } from 'date-fns';

const chartConfig = {
  members: {
    label: "New Members",
    color: "hsl(var(--chart-2))",
  },
} satisfies ChartConfig

export default function MembersChart() {
    const firestore = useFirestore();
    const { user } = useUser();
    const sevenMonthsAgo = startOfMonth(subMonths(new Date(), 6));

    const membersQuery = useMemoFirebase(() => {
        if (!firestore || !user) return null;
        return query(
            collection(firestore, 'members'),
            where('createdAt', '>=', Timestamp.fromDate(sevenMonthsAgo))
        );
    }, [firestore, user]);

    const { data: members, isLoading } = useCollection<Member>(membersQuery);

    const chartData = useMemo(() => {
        if (!members) return [];

        const monthlyData: { [key: string]: number } = {};

        // Initialize last 7 months
        for (let i = 6; i >= 0; i--) {
            const date = subMonths(new Date(), i);
            const monthKey = format(date, 'MMM yy');
            monthlyData[monthKey] = 0;
        }

        members.forEach(member => {
            if (!member.createdAt) return;
            const createdDate = member.createdAt.toDate ? member.createdAt.toDate() : new Date(member.createdAt);
            const monthKey = format(createdDate, 'MMM yy');
            if (monthKey in monthlyData) {
                monthlyData[monthKey]++;
            }
        });

        return Object.keys(monthlyData).map(month => ({ month, members: monthlyData[month] }));

    }, [members]);

    if (isLoading) {
        return <div className="min-h-[200px] w-full flex items-center justify-center"><p>Loading chart data...</p></div>;
    }


  return (
    <ChartContainer config={chartConfig} className="min-h-[200px] w-full">
      <LineChart accessibilityLayer data={chartData} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
        <CartesianGrid vertical={false} />
        <XAxis
          dataKey="month"
          tickLine={false}
          tickMargin={10}
          axisLine={false}
        />
        <YAxis tickLine={false} axisLine={false} tickMargin={10} allowDecimals={false} />
        <ChartTooltip
          cursor={false}
          content={<ChartTooltipContent indicator="dot" />}
        />
        <Line dataKey="members" type="monotone" stroke="var(--color-members)" strokeWidth={2} dot={false} />
      </LineChart>
    </ChartContainer>
  )
}

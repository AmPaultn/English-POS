'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where, writeBatch, doc } from 'firebase/firestore';
import { format, getYear, subYears, addYears } from 'date-fns';
import { Budget } from '@/lib/types';
import PageHeader from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useToast } from '@/hooks/use-toast';
import { Loader2, ChevronLeft, ChevronRight, Save } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableFooter } from '@/components/ui/table';
import { cn } from '@/lib/utils';

// --- Constants --- //
const revenueCategories = [
    'Membership Revenue', 'Day Pass & Walk-in Revenue', 'Product & Extra Sales'
] as const;

const expenseCategories = [
  'Rent', 'Utilities', 'Salaries', 'Marketing', 'Office Supplies',
  'Food & Snacks', 'Bank Fees', 'Repairs & Maintenance', 'Other Expense',
] as const;

const allBudgetableCategories = [...revenueCategories, ...expenseCategories] as const;
type Category = typeof allBudgetableCategories[number];

const months = Array.from({ length: 12 }, (_, i) => i);

// --- Types --- //
type BudgetData = {
    [category: string]: { [monthIndex: number]: number };
};

// --- Child Components --- //
const BudgetInput = ({ value, onChange }: { value: number, onChange: (value: number) => void }) => {
    const [localValue, setLocalValue] = useState(value.toString());

    useEffect(() => {
        setLocalValue(value.toString());
    }, [value]);

    const handleBlur = () => {
        const newValue = Number(localValue) || 0;
        if (newValue !== value) {
            onChange(newValue);
        }
    };

    return (
        <Input
            type="number"
            step="1"
            className="text-right"
            placeholder="0"
            value={localValue}
            onChange={e => setLocalValue(e.target.value)}
            onBlur={handleBlur}
        />
    );
};

// --- Main Component --- //
export default function BudgetForecastingPage() {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    const [selectedYear, setSelectedYear] = useState(new Date());
    const [isLoading, setIsLoading] = useState(false);
    const [budgetData, setBudgetData] = useState<BudgetData>({});

    const yearString = format(selectedYear, 'yyyy');

    // --- Data Fetching --- //
    const budgetsQuery = useMemoFirebase(() => {
        if (!firestore || !user) return null;
        return query(
            collection(firestore, 'budgets'),
            where('month', '>=', `${yearString}-01`),
            where('month', '<=', `${yearString}-12`)
        );
    }, [firestore, user, yearString]);

    const { data: existingBudgets, isLoading: isLoadingBudgets } = useCollection<Budget>(budgetsQuery);

    // --- State & Memoization --- //
    useEffect(() => {
        const newBudgetData: BudgetData = {};
        existingBudgets?.forEach(budget => {
            if (budget.month && allBudgetableCategories.includes(budget.category as any)) {
                const monthIndex = parseInt(budget.month.split('-')[1], 10) - 1;
                if (!newBudgetData[budget.category]) {
                    newBudgetData[budget.category] = {};
                }
                newBudgetData[budget.category]![monthIndex] = budget.amount;
            }
        });
        setBudgetData(newBudgetData);
    }, [existingBudgets]);

    const handleBudgetChange = useCallback((category: Category, monthIndex: number, amount: number) => {
        setBudgetData(prev => {
            const newBudgets = { ...prev };
            if (!newBudgets[category]) newBudgets[category] = {};
            newBudgets[category]![monthIndex] = amount;
            return newBudgets;
        });
    }, []);

    const calculations = useMemo(() => {
        const annualTotals: { [key in Category]?: number } = {};
        const monthlyTotals: { [key: number]: { revenue: number, expense: number, net: number } } = {};

        for (const cat of allBudgetableCategories) {
            annualTotals[cat] = 0;
            for (const month of months) {
                const amount = budgetData[cat]?.[month] || 0;
                annualTotals[cat]! += amount;
            }
        }

        for (const month of months) {
            const revenue = revenueCategories.reduce((sum, cat) => sum + (budgetData[cat]?.[month] || 0), 0);
            const expense = expenseCategories.reduce((sum, cat) => sum + (budgetData[cat]?.[month] || 0), 0);
            monthlyTotals[month] = { revenue, expense, net: revenue - expense };
        }

        const annualRevenueTotal = revenueCategories.reduce((sum, cat) => sum + (annualTotals[cat] || 0), 0);
        const annualExpenseTotal = expenseCategories.reduce((sum, cat) => sum + (annualTotals[cat] || 0), 0);
        const annualNetTotal = annualRevenueTotal - annualExpenseTotal;

        return { annualTotals, monthlyTotals, annualRevenueTotal, annualExpenseTotal, annualNetTotal };
    }, [budgetData]);

    // --- Actions --- //
    async function handleSave() {
        if (!firestore) return;
        setIsLoading(true);
        try {
            const batch = writeBatch(firestore);
            const year = getYear(selectedYear);

            for (const category of allBudgetableCategories) {
                for (const monthIndex of months) {
                    const amount = budgetData[category]?.[monthIndex] || 0;
                    const month = (monthIndex + 1).toString().padStart(2, '0');
                    const budgetId = `${year}-${month}-${category}`;
                    const budgetRef = doc(firestore, 'budgets', budgetId);
                    batch.set(budgetRef, {
                        category,
                        amount,
                        month: `${year}-${month}`,
                        period: 'monthly'
                    });
                }
            }
            await batch.commit();
            toast({ title: 'Success', description: `Budgets for ${year} have been saved.` });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsLoading(false);
        }
    }
    
    const handleYearChange = (direction: 'prev' | 'next') => {
        setSelectedYear(prev => direction === 'prev' ? subYears(prev, 1) : addYears(prev, 1));
    };

    // --- Render --- //
    const renderTable = (title: string, description: string, categories: readonly Category[], footerTitle: string, monthlyTotalField: 'revenue' | 'expense', annualTotal: number) => (
        <Card>
            <CardHeader><CardTitle>{title}</CardTitle><CardDescription>{description}</CardDescription></CardHeader>
            <CardContent>
                <div className="overflow-x-auto">
                    <Table className='w-full'>
                        <TableHeader>
                            <TableRow>
                                <TableHead className="min-w-[200px] sticky left-0 bg-background z-10">Category</TableHead>
                                {months.map(m => <TableHead key={m} className="text-center min-w-[120px]">{format(new Date(getYear(selectedYear), m), 'MMMM')}</TableHead>)}
                                <TableHead className="text-right min-w-[150px]">Annual Total</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {categories.map(category => (
                                <TableRow key={category}>
                                    <TableCell className="font-medium sticky left-0 bg-background z-10">{category}</TableCell>
                                    {months.map(monthIndex => (
                                        <TableCell key={monthIndex}>
                                            <BudgetInput
                                                value={budgetData[category]?.[monthIndex] || 0}
                                                onChange={(newValue) => handleBudgetChange(category, monthIndex, newValue)}
                                            />
                                        </TableCell>
                                    ))}
                                    <TableCell className="font-semibold text-right">
                                        {(calculations.annualTotals[category] || 0).toFixed(2)} TND
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                        <TableFooter>
                            <TableRow className='bg-muted/50'>
                                <TableCell className="font-bold sticky left-0 bg-muted/50 z-10">{footerTitle}</TableCell>
                                {months.map(monthIndex => (
                                    <TableCell key={monthIndex} className="text-right font-bold">
                                        {(calculations.monthlyTotals[monthIndex]?.[monthlyTotalField] || 0).toFixed(2)} TND
                                    </TableCell>
                                ))}
                                <TableCell className="text-right font-extrabold text-base">
                                    {annualTotal.toFixed(2)} TND
                                </TableCell>
                            </TableRow>
                        </TableFooter>
                    </Table>
                </div>
            </CardContent>
        </Card>
    );

    return (
        <div className="flex flex-col gap-4">
            <PageHeader title={`Budget Forecasting for ${yearString}`}>
                 <div className="flex items-center gap-2">
                    <Button variant="outline" size="icon" onClick={() => handleYearChange('prev')}>{<ChevronLeft className="h-4 w-4" />}</Button>
                    <span className="font-bold">{yearString}</span>
                    <Button variant="outline" size="icon" onClick={() => handleYearChange('next')}>{<ChevronRight className="h-4 w-4" />}</Button>
                </div>
            </PageHeader>
            
            {isLoadingBudgets ? <p>Loading budgets...</p> : (
                <div className="space-y-8">
                    {renderTable('Revenue Forecasting', 'Enter your projected revenue for each month of the year.', revenueCategories, 'Monthly Total Revenue', 'revenue', calculations.annualRevenueTotal)}
                    {renderTable('Annual Expense Budget', 'Enter your projected expenses for each category for each month of the year.', expenseCategories, 'Monthly Total Expenses', 'expense', calculations.annualExpenseTotal)}
                    
                    <Card>
                        <CardHeader><CardTitle>Projected Monthly Net Gain / Loss</CardTitle><CardDescription>This summary shows the projected profit or loss for each month based on your budget.</CardDescription></CardHeader>
                        <CardContent>
                            <div className="overflow-x-auto">
                                <Table>
                                    <TableHeader><TableRow>
                                        <TableHead className="min-w-[200px] sticky left-0 bg-background z-10">Metric</TableHead>
                                        {months.map(m => <TableHead key={m} className="text-center min-w-[120px]">{format(new Date(getYear(selectedYear), m), 'MMMM')}</TableHead>)}
                                        <TableHead className="text-right min-w-[150px]">Annual Total</TableHead>
                                    </TableRow></TableHeader>
                                    <TableBody>
                                        <TableRow>
                                            <TableCell className="font-medium sticky left-0 bg-background z-10">Net Gain/Loss</TableCell>
                                            {months.map(monthIndex => {
                                                const net = calculations.monthlyTotals[monthIndex]?.net || 0;
                                                return (
                                                    <TableCell key={monthIndex} className={cn("text-right font-semibold", net >= 0 ? "text-green-600" : "text-red-500")}>
                                                        {net.toFixed(2)} TND
                                                    </TableCell>
                                                );
                                            })}
                                            <TableCell className={cn("text-right font-extrabold text-base", calculations.annualNetTotal >= 0 ? "text-green-600" : "text-red-500")}>
                                               {calculations.annualNetTotal.toFixed(2)} TND
                                            </TableCell>
                                        </TableRow>
                                    </TableBody>
                                </Table>
                            </div>
                        </CardContent>
                    </Card>

                    <div className="flex justify-end mt-6">
                        <Button onClick={handleSave} disabled={isLoading || isLoadingBudgets}>
                            {isLoading ? <Loader2 className="animate-spin" /> : <Save className='mr-2' />}
                            Save Budgets for {yearString}
                        </Button>
                    </div>
                </div>
            )}
        </div>
    );
}

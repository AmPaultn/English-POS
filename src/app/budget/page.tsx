
'use client';

import { useState, useMemo } from 'react';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import { startOfMonth, endOfMonth, format, addMonths, subMonths } from 'date-fns';
import { Transaction, Budget, TransactionCategory } from '@/lib/types';
import PageHeader from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Button } from '@/components/ui/button';
import { Loader2, ChevronLeft, ChevronRight, Info, DollarSign, ArrowUp } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

const revenueCategories = [
    'Sales', 'Membership Revenue', 'Day Pass & Walk-in Revenue', 'Product & Extra Sales', 'Invoiced Revenue'
] as const;

const budgetableCategories = [
  'Rent', 'Utilities', 'Salaries', 'Marketing', 'Office Supplies',
  'Food & Snacks', 'Bank Fees', 'Repairs & Maintenance',
  'Government Taxes', 'Social Charges (CNSS)', 'Other Expense',
] as const;

// Main Budget Tracking Page Component
export default function BudgetTrackingPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const [currentMonth, setCurrentMonth] = useState(new Date());

  const monthStart = startOfMonth(currentMonth);
  const monthEnd = endOfMonth(currentMonth);

  // Fetch transactions for the current month
  const transactionsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(
      collection(firestore, 'transactions'),
      where('date', '>=', monthStart),
      where('date', '<=', monthEnd)
    );
  }, [firestore, user, currentMonth]);

  // Fetch budgets for the current month
  const budgetsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(
        collection(firestore, 'budgets'),
        where('month', '==', format(currentMonth, 'yyyy-MM'))
    );
  }, [firestore, user, currentMonth]);

  const { data: transactions, isLoading: isLoadingTransactions } = useCollection<Transaction>(transactionsQuery);
  const { data: budgets, isLoading: isLoadingBudgets, error: budgetError } = useCollection<Budget>(budgetsQuery);

  const { expenseData, revenueData } = useMemo(() => {
    const budgetMap = new Map<TransactionCategory, number>();
    budgets?.forEach(b => {
      budgetMap.set(b.category, b.amount);
    });

    // --- Expense Calculation ---
    const expenseActuals = new Map<TransactionCategory, number>();
    transactions?.filter(t => t.type === 'debit').forEach(tx => {
      const category = tx.category as typeof budgetableCategories[number];
      if (budgetableCategories.includes(category)) {
        expenseActuals.set(category, (expenseActuals.get(category) || 0) + tx.amount);
      }
    });

    const expenseData = budgetableCategories.map(category => {
      const budgeted = budgetMap.get(category) || 0;
      const spent = expenseActuals.get(category) || 0;
      const remaining = budgeted - spent;
      const progress = budgeted > 0 ? (spent / budgeted) * 100 : 0;
      return { category, budgeted, spent, remaining, progress };
    });

    // --- Revenue Calculation ---
    const actualRevenue = transactions?.filter(t => t.type === 'credit' && t.category === 'Sales').reduce((sum, tx) => sum + tx.amount, 0) || 0;
    
    const budgetedRevenue = revenueCategories.reduce((sum, cat) => sum + (budgetMap.get(cat) || 0), 0);

    const revenueData = {
        totalBudgeted: budgetedRevenue,
        totalActual: actualRevenue,
        progress: budgetedRevenue > 0 ? (actualRevenue / budgetedRevenue) * 100 : 0,
    };

    return { expenseData, revenueData };
  }, [transactions, budgets]);

  const expenseTotals = useMemo(() => {
    return expenseData.reduce((acc, item) => ({
        budgeted: acc.budgeted + item.budgeted,
        spent: acc.spent + item.spent,
        remaining: acc.remaining + item.remaining
    }), { budgeted: 0, spent: 0, remaining: 0 });
  }, [expenseData]);

  const getProgressColor = (progress: number) => {
    if (progress > 100) return "bg-red-500";
    if (progress > 80) return "bg-yellow-500";
    return "bg-primary";
  }

  const handlePreviousMonth = () => {
    setCurrentMonth(prev => subMonths(prev, 1));
  };

  const handleNextMonth = () => {
    setCurrentMonth(prev => addMonths(prev, 1));
  };

  const isLoading = isLoadingTransactions || isLoadingBudgets;

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={`Budget Tracking for ${format(currentMonth, 'MMMM yyyy')}`}>
        <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" onClick={handlePreviousMonth}>
                <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="outline" size="icon" onClick={handleNextMonth}>
                <ChevronRight className="h-4 w-4" />
            </Button>
        </div>
      </PageHeader>

      <Card>
        <CardHeader>
            <CardTitle>Revenue Summary</CardTitle>
        </CardHeader>
        <CardContent className='grid md:grid-cols-2 gap-8 items-center'>
            <div className='space-y-4'>
                <div className='flex justify-between text-lg'>
                    <span className='font-medium text-muted-foreground'>Actual Revenue</span>
                    <span className='font-bold'>{revenueData.totalActual.toFixed(2)} TND</span>
                </div>
                 <div className='flex justify-between text-lg'>
                    <span className='font-medium text-muted-foreground'>Budgeted Revenue</span>
                    <span className='font-bold'>{revenueData.totalBudgeted.toFixed(2)} TND</span>
                </div>
                <Progress value={revenueData.progress} className="h-4" indicatorClassName={"bg-green-500"} />
                <p className='text-center text-muted-foreground'>{revenueData.progress.toFixed(1)}% of revenue goal achieved.</p>
            </div>
            <div className='grid grid-cols-2 gap-4'>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Actual Revenue</CardTitle>
                        <ArrowUp className="text-green-500"/>
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{revenueData.totalActual.toFixed(2)} TND</div>
                    </CardContent>
                </Card>
                <Card>
                    <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-sm font-medium">Budgeted Revenue</CardTitle>
                        <DollarSign className="text-muted-foreground"/>
                    </CardHeader>
                    <CardContent>
                        <div className="text-2xl font-bold">{revenueData.totalBudgeted.toFixed(2)} TND</div>
                    </CardContent>
                </Card>
            </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-3">
          <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Total Budgeted (Expenses)</CardTitle>
              </CardHeader>
              <CardContent>
                  <div className="text-2xl font-bold">{expenseTotals.budgeted.toFixed(2)} TND</div>
              </CardContent>
          </Card>
          <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Total Spent</CardTitle>
              </CardHeader>
              <CardContent>
                  <div className="text-2xl font-bold">{expenseTotals.spent.toFixed(2)} TND</div>
              </CardContent>
          </Card>
           <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardTitle className="text-sm font-medium">Total Remaining</CardTitle>
              </CardHeader>
              <CardContent>
                  <div className={cn("text-2xl font-bold", expenseTotals.remaining < 0 ? 'text-red-500' : 'text-green-600')}>{expenseTotals.remaining.toFixed(2)} TND</div>
              </CardContent>
          </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Expense Category Tracking</CardTitle>
          <CardDescription>
            Track your monthly spending against your budget for each category. Budgets can be set on the Forecasting page.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading && <p className="text-center p-8"><Loader2 className="animate-spin inline-block mr-2" />Loading budget data...</p>}
          {budgetError && <p className='text-red-500'>{budgetError.message}</p>}
          {!isLoading && expenseData.every(b => b.budgeted === 0) && (
              <Alert>
                  <Info className="h-4 w-4" />
                  <AlertTitle>No Expense Budget Set for {format(currentMonth, 'MMMM yyyy')}</AlertTitle>
                  <AlertDescription>
                      You have not set an expense budget for this month. <Link href="/budget-forecasting" className='font-semibold underline'>Go to the Budget Forecasting page</Link> to create one.
                  </AlertDescription>
              </Alert>
          )}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className='w-1/4'>Category</TableHead>
                <TableHead>Tracking</TableHead>
                <TableHead className='text-right'>Spent</TableHead>
                <TableHead className='text-right'>Budgeted</TableHead>
                <TableHead className='text-right'>Remaining</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {expenseData.map(({ category, budgeted, spent, remaining, progress }) => (
                <TableRow key={category}>
                  <TableCell className="font-medium">{category}</TableCell>
                  <TableCell>
                    <Progress value={Math.min(progress, 100)} className="h-4" indicatorClassName={getProgressColor(progress)} />
                    <span className="text-xs text-muted-foreground">{budgeted > 0 ? `${progress.toFixed(1)}%` : 'No Budget'}</span>
                  </TableCell>
                  <TableCell className="text-right">{spent.toFixed(2)}</TableCell>
                  <TableCell className="text-right text-muted-foreground">{budgeted.toFixed(2)}</TableCell>
                  <TableCell className={cn("text-right font-semibold", remaining < 0 ? "text-red-500" : "text-green-600")}>
                    {remaining.toFixed(2)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

'use client';

import { useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { PortalInvoiceDialog } from '@/components/portal/portal-invoice-dialog';
import { useBusinessSettings } from '@/lib/use-business-settings';
import { formatMoney } from '@/lib/app-config';
import { parseFirestoreDate } from '@/lib/finance-utils';
import type { Course, Enrollment, Invoice, Member, Sale } from '@/lib/types';
import { format } from 'date-fns';
import { FileText, GraduationCap, Printer, Receipt, Wallet } from 'lucide-react';

export interface StudentBillingPanelProps {
  student: Member;
  enrollments: Enrollment[];
  courses: Course[];
  sales: Sale[];
  invoices: Invoice[];
}

export function StudentBillingPanel({
  student,
  enrollments,
  courses,
  sales,
  invoices,
}: StudentBillingPanelProps) {
  const { config: businessConfig } = useBusinessSettings();
  const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);

  const courseMap = useMemo(() => new Map(courses.map((c) => [c.id, c])), [courses]);

  const sortedInvoices = useMemo(
    () =>
      [...invoices].sort((a, b) => {
        const msA = parseFirestoreDate(a.createdAt)?.getTime() || 0;
        const msB = parseFirestoreDate(b.createdAt)?.getTime() || 0;
        return msB - msA;
      }),
    [invoices]
  );

  const sortedSales = useMemo(
    () =>
      [...sales]
        .filter((s) => s.status !== 'refunded')
        .sort((a, b) => {
          const msA = parseFirestoreDate(a.timestamp)?.getTime() || 0;
          const msB = parseFirestoreDate(b.timestamp)?.getTime() || 0;
          return msB - msA;
        }),
    [sales]
  );

  const formatDate = (raw: any) => {
    const d = parseFirestoreDate(raw);
    return d ? format(d, 'MMM d, yyyy') : '—';
  };

  return (
    <div className="space-y-6">
      {/* 1. Tuition Overview by Enrollment */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Wallet className="h-5 w-5 text-primary" />
            Tuition &amp; Coaching Fee Summary
          </CardTitle>
          <CardDescription>
            Course tuition, payments recorded, and remaining balance per enrollment.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {enrollments.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No enrollments on record yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Course / Coaching Plan</TableHead>
                  <TableHead>Dates</TableHead>
                  <TableHead className="text-right">Total Tuition</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Balance Due</TableHead>
                  <TableHead className="text-right">Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {enrollments.map((enr) => {
                  const course = courseMap.get(enr.courseId);
                  const totalFee = enr.tuitionFee || 0;
                  const paid = enr.amountPaid || 0;
                  const balance = Math.max(0, totalFee - paid);

                  return (
                    <TableRow key={enr.id}>
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          <GraduationCap className="h-4 w-4 text-muted-foreground shrink-0" />
                          <span>{enr.courseTitle || course?.title || 'English Course'}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap text-muted-foreground">
                        {enr.startDate} &rarr; {enr.endDate || 'Ongoing'}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        {formatMoney(totalFee, businessConfig)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs text-emerald-700">
                        {formatMoney(paid, businessConfig)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs font-semibold">
                        {formatMoney(balance, businessConfig)}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge
                          variant={enr.paymentStatus === 'paid' ? 'default' : 'outline'}
                          className={
                            enr.paymentStatus === 'paid'
                              ? 'bg-emerald-600'
                              : enr.paymentStatus === 'partial'
                              ? 'border-amber-300 bg-amber-50 text-amber-800'
                              : 'border-rose-300 bg-rose-50 text-rose-700'
                          }
                        >
                          {enr.paymentStatus === 'paid'
                            ? 'Paid'
                            : enr.paymentStatus === 'partial'
                            ? 'Partial'
                            : 'Unpaid'}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* 2. Invoices */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <FileText className="h-5 w-5 text-indigo-600" />
            Invoices
          </CardTitle>
          <CardDescription>
            View or download PDF copies of your official tuition invoices.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {sortedInvoices.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No formal invoices issued under your account yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Invoice #</TableHead>
                  <TableHead>Issued</TableHead>
                  <TableHead>Due Date</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Total</TableHead>
                  <TableHead className="text-right">Receipt</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedInvoices.map((inv) => (
                  <TableRow key={inv.id}>
                    <TableCell className="font-mono font-medium">#{inv.id}</TableCell>
                    <TableCell className="text-xs">{formatDate(inv.createdAt)}</TableCell>
                    <TableCell className="text-xs">{formatDate(inv.dueDate)}</TableCell>
                    <TableCell>
                      <Badge
                        variant={inv.status === 'paid' ? 'default' : 'outline'}
                        className={
                          inv.status === 'paid'
                            ? 'bg-emerald-600'
                            : inv.status === 'overdue'
                            ? 'border-rose-300 bg-rose-50 text-rose-700'
                            : 'border-amber-300 bg-amber-50 text-amber-800'
                        }
                      >
                        {inv.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold">
                      {formatMoney(inv.netToPay || inv.total || 0, businessConfig)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedInvoice(inv)}
                      >
                        <Printer className="mr-1.5 h-3.5 w-3.5" />
                        View / Print PDF
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* 3. Payment & POS Receipt History */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Receipt className="h-5 w-5 text-emerald-600" />
            Payment &amp; Receipt History
          </CardTitle>
          <CardDescription>
            Payments recorded at the tuition desk or front counter.
          </CardDescription>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {sortedSales.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              No payments logged yet.
            </p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead>Method</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedSales.map((sale, idx) => (
                  <TableRow key={sale.id || idx}>
                    <TableCell className="text-xs whitespace-nowrap">
                      {formatDate(sale.timestamp)}
                    </TableCell>
                    <TableCell className="font-medium text-sm">{sale.description}</TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {sale.paymentMethod}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={sale.status === 'active' ? 'default' : 'outline'}
                        className={
                          sale.status === 'active'
                            ? 'bg-emerald-600'
                            : 'border-amber-300 bg-amber-50 text-amber-800'
                        }
                      >
                        {sale.status === 'active' ? 'Paid' : 'Pending'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono font-semibold">
                      {formatMoney(sale.amount || 0, businessConfig)}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      <PortalInvoiceDialog
        open={!!selectedInvoice}
        onOpenChange={(open) => !open && setSelectedInvoice(null)}
        invoice={selectedInvoice}
        member={student}
      />
    </div>
  );
}

'use client';

import React, { useState, useEffect, useMemo } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent } from '@/components/ui/card';
import type { PayrollRecord, Staff } from '@/lib/types';
import type { PayrollConfig } from '@/lib/payroll-config';
import { calculatePayroll, PayrollInput } from '@/lib/payroll-helpers';
import { formatCurrency } from '@/lib/app-config';
import { Calculator, Save, X } from 'lucide-react';

interface PayrollFormModalProps {
  record: PayrollRecord | null;
  staffList?: Staff[];
  period: string; // 'YYYY-MM'
  config: PayrollConfig;
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (recordData: Partial<PayrollRecord>) => Promise<void>;
}

export function PayrollFormModal({
  record,
  staffList = [],
  period,
  config,
  isOpen,
  onOpenChange,
  onSave,
}: PayrollFormModalProps) {
  const [selectedStaffId, setSelectedStaffId] = useState<string>('');
  const [staffName, setStaffName] = useState<string>('');

  const [baseSalary, setBaseSalary] = useState<number>(0);
  const [overtimePay, setOvertimePay] = useState<number>(0);
  const [transportAllowance, setTransportAllowance] = useState<number>(0);
  const [otherAllowances, setOtherAllowances] = useState<number>(0);
  const [otherDeductions, setOtherDeductions] = useState<number>(0);

  const [isHeadOfHousehold, setIsHeadOfHousehold] = useState<boolean>(false);
  const [dependentChildren, setDependentChildren] = useState<number>(0);
  const [studentChildren, setStudentChildren] = useState<number>(0);
  const [disabledChildren, setDisabledChildren] = useState<number>(0);

  const [status, setStatus] = useState<'draft' | 'approved' | 'paid'>('draft');
  const [notes, setNotes] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Initialize or reset form when record or isOpen changes
  useEffect(() => {
    if (record) {
      setSelectedStaffId(record.staffId);
      setStaffName(record.staffName);
      setBaseSalary(record.baseSalary || 0);
      setOvertimePay(record.overtimePay || 0);
      setTransportAllowance(record.transportAllowance || 0);
      setOtherAllowances(record.otherAllowances || 0);
      const otherDed = record.deductions?.find((d) => d.id === 'other')?.amount || 0;
      setOtherDeductions(otherDed);

      setIsHeadOfHousehold(!!record.isHeadOfHousehold);
      setDependentChildren(record.dependentChildren || 0);
      setStudentChildren(record.studentChildren || 0);
      setDisabledChildren(record.disabledChildren || 0);

      setStatus(record.status || 'draft');
      setNotes(record.notes || '');
    } else {
      // New record initialization
      const defaultStaff = staffList[0];
      if (defaultStaff) {
        setSelectedStaffId(defaultStaff.id);
        setStaffName(defaultStaff.name);
        setBaseSalary(defaultStaff.monthlySalary || defaultStaff.hourlyRate * 173.33 || 0);
        setTransportAllowance(defaultStaff.transportAllowance || 0);
        setIsHeadOfHousehold(!!defaultStaff.isHeadOfHousehold);
        setDependentChildren(defaultStaff.dependentChildren || 0);
        setStudentChildren(defaultStaff.studentChildren || 0);
        setDisabledChildren(defaultStaff.disabledChildren || 0);
      } else {
        setSelectedStaffId('');
        setStaffName('');
        setBaseSalary(0);
        setTransportAllowance(0);
      }
      setOvertimePay(0);
      setOtherAllowances(0);
      setOtherDeductions(0);
      setStatus('draft');
      setNotes('');
    }
  }, [record, isOpen, staffList]);

  // When staff selection changes in "create" mode
  const handleStaffChange = (staffId: string) => {
    const selected = staffList.find((s) => s.id === staffId);
    if (selected) {
      setSelectedStaffId(selected.id);
      setStaffName(selected.name);
      setBaseSalary(selected.monthlySalary || selected.hourlyRate * 173.33 || 0);
      setTransportAllowance(selected.transportAllowance || 0);
      setIsHeadOfHousehold(!!selected.isHeadOfHousehold);
      setDependentChildren(selected.dependentChildren || 0);
      setStudentChildren(selected.studentChildren || 0);
      setDisabledChildren(selected.disabledChildren || 0);
    }
  };

  // Live calculation preview
  const calculation = useMemo(() => {
    const input: PayrollInput = {
      baseSalary,
      overtimePay,
      transportAllowance,
      otherAllowances,
      otherDeductions,
      isHeadOfHousehold,
      dependentChildren,
      studentChildren,
      disabledChildren,
    };
    return calculatePayroll(input, config);
  }, [
    baseSalary,
    overtimePay,
    transportAllowance,
    otherAllowances,
    otherDeductions,
    isHeadOfHousehold,
    dependentChildren,
    studentChildren,
    disabledChildren,
    config,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    try {
      const deductionEntries = [...calculation.employeeDeductions];
      if (otherDeductions > 0) {
        deductionEntries.push({
          id: 'other',
          label: 'Other Deductions / Advances',
          rate: 0,
          amount: otherDeductions,
        });
      }

      const payload: Partial<PayrollRecord> = {
        staffId: selectedStaffId,
        staffName,
        period,
        baseSalary,
        overtimePay,
        transportAllowance,
        otherAllowances,
        grossSalary: calculation.grossSalary,
        deductions: deductionEntries,
        incomeTax: {
          label: calculation.incomeTax.label,
          amount: calculation.incomeTax.monthlyTax,
        },
        solidarityTax: {
          label: calculation.solidarityTax.label,
          amount: calculation.solidarityTax.monthlyAmount,
        },
        totalDeductions: calculation.totalDeductions,
        netPay: calculation.netPay,
        employerContributions: calculation.employerContributions,
        totalEmployerCost: calculation.totalEmployerCost,
        isHeadOfHousehold,
        dependentChildren,
        studentChildren,
        disabledChildren,
        status,
        notes,
      };

      await onSave(payload);
      onOpenChange(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Calculator className="w-5 h-5 text-primary" />
            {record ? `Edit Salary — ${record.staffName}` : 'Add / Generate Employee Salary'}
          </DialogTitle>
          <DialogDescription>
            Configure earnings, allowances, and tax adjustments for period {period}. Calculations update live according to your payroll settings.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* LEFT COLUMN: EARNINGS & FAMILY SITUATION */}
            <div className="space-y-4">
              {/* Employee Selection */}
              {!record ? (
                <div className="space-y-2">
                  <Label>Employee</Label>
                  <Select value={selectedStaffId} onValueChange={handleStaffChange}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select staff member..." />
                    </SelectTrigger>
                    <SelectContent>
                      {staffList.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {s.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="p-3 bg-slate-50 border rounded-lg">
                  <p className="text-xs text-slate-500 uppercase font-semibold">Employee</p>
                  <p className="text-base font-bold text-slate-900">{record.staffName}</p>
                </div>
              )}

              {/* Earnings Inputs */}
              <div className="space-y-3 p-4 border rounded-lg bg-slate-50/50">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Remuneration & Allowances
                </h4>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Base Salary</Label>
                    <Input
                      type="number"
                      step="0.001"
                      value={baseSalary || ''}
                      onChange={(e) => setBaseSalary(parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Overtime Pay</Label>
                    <Input
                      type="number"
                      step="0.001"
                      value={overtimePay || ''}
                      onChange={(e) => setOvertimePay(parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Transport Allowance</Label>
                    <Input
                      type="number"
                      step="0.001"
                      value={transportAllowance || ''}
                      onChange={(e) => setTransportAllowance(parseFloat(e.target.value) || 0)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Other Bonuses / Allowances</Label>
                    <Input
                      type="number"
                      step="0.001"
                      value={otherAllowances || ''}
                      onChange={(e) => setOtherAllowances(parseFloat(e.target.value) || 0)}
                    />
                  </div>
                </div>

                <div className="space-y-1.5 pt-2 border-t">
                  <Label className="text-xs">Other Deductions / Advances</Label>
                  <Input
                    type="number"
                    step="0.001"
                    placeholder="0.000"
                    value={otherDeductions || ''}
                    onChange={(e) => setOtherDeductions(parseFloat(e.target.value) || 0)}
                  />
                  <span className="text-[11px] text-muted-foreground">Salary advances or loan repayments</span>
                </div>
              </div>

              {/* Family Situation (for progressive tax deductions) */}
              <div className="space-y-3 p-4 border rounded-lg bg-slate-50/50">
                <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider">
                  Family Situation (Tax Allowances)
                </h4>
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="headOfHousehold"
                    checked={isHeadOfHousehold}
                    onCheckedChange={(checked) => setIsHeadOfHousehold(!!checked)}
                  />
                  <Label htmlFor="headOfHousehold" className="text-xs cursor-pointer font-medium">
                    Head of Household ({config.incomeTax.headOfHouseholdDeduction} TND/yr deduction)
                  </Label>
                </div>
                <div className="grid grid-cols-3 gap-2 pt-1">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Dependent Children</Label>
                    <Input
                      type="number"
                      min="0"
                      value={dependentChildren}
                      onChange={(e) => setDependentChildren(parseInt(e.target.value) || 0)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Students (&lt;25yo)</Label>
                    <Input
                      type="number"
                      min="0"
                      value={studentChildren}
                      onChange={(e) => setStudentChildren(parseInt(e.target.value) || 0)}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Disabled Children</Label>
                    <Input
                      type="number"
                      min="0"
                      value={disabledChildren}
                      onChange={(e) => setDisabledChildren(parseInt(e.target.value) || 0)}
                    />
                  </div>
                </div>
              </div>

              {/* Status & Notes */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-xs">Approval Status</Label>
                  <Select value={status} onValueChange={(val: any) => setStatus(val)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="draft">Draft</SelectItem>
                      <SelectItem value="approved">Approved</SelectItem>
                      <SelectItem value="paid">Paid</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs">Notes (Internal)</Label>
                  <Input
                    placeholder="Optional notes..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {/* RIGHT COLUMN: LIVE CALCULATION PREVIEW */}
            <div className="space-y-4">
              <Card className="border-2 border-primary/20 shadow-md">
                <div className="bg-primary/5 p-3.5 border-b flex justify-between items-center">
                  <div className="flex items-center gap-2">
                    <Calculator className="w-4 h-4 text-primary" />
                    <span className="font-bold text-sm text-slate-800">Live Calculation Preview</span>
                  </div>
                  <span className="text-[11px] font-medium bg-primary/10 text-primary px-2 py-0.5 rounded">
                    {config.systemLabel}
                  </span>
                </div>
                <CardContent className="p-4 space-y-4 text-xs">
                  {/* Gross */}
                  <div className="flex justify-between items-center pb-2 border-b">
                    <span className="font-semibold text-slate-700">Gross Salary:</span>
                    <span className="font-bold text-base text-slate-900">
                      {formatCurrency(calculation.grossSalary)}
                    </span>
                  </div>

                  {/* Employee Deductions */}
                  <div className="space-y-1.5">
                    <p className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">
                      Employee Deductions
                    </p>
                    {calculation.employeeDeductions.map((d) => (
                      <div key={d.id} className="flex justify-between text-slate-600">
                        <span>{d.label} ({(d.rate * 100).toFixed(2)}%):</span>
                        <span className="font-medium text-red-600">-{formatCurrency(d.amount)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between text-slate-600">
                      <span>{calculation.incomeTax.label}:</span>
                      <span className="font-medium text-red-600">
                        -{formatCurrency(calculation.incomeTax.monthlyTax)}
                      </span>
                    </div>
                    {calculation.solidarityTax.monthlyAmount > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>{calculation.solidarityTax.label}:</span>
                        <span className="font-medium text-red-600">
                          -{formatCurrency(calculation.solidarityTax.monthlyAmount)}
                        </span>
                      </div>
                    )}
                    {otherDeductions > 0 && (
                      <div className="flex justify-between text-slate-600">
                        <span>Other Deductions:</span>
                        <span className="font-medium text-red-600">-{formatCurrency(otherDeductions)}</span>
                      </div>
                    )}
                    <div className="flex justify-between font-bold pt-1 border-t text-slate-700">
                      <span>Total Deductions:</span>
                      <span className="text-red-600">-{formatCurrency(calculation.totalDeductions)}</span>
                    </div>
                  </div>

                  {/* Net Pay Banner */}
                  <div className="bg-emerald-50 border border-emerald-300 rounded p-3 text-center">
                    <p className="text-[11px] font-bold text-emerald-800 uppercase tracking-wider">
                      Net Salary to Pay
                    </p>
                    <p className="text-2xl font-black text-emerald-700 mt-0.5">
                      {formatCurrency(calculation.netPay)}
                    </p>
                  </div>

                  {/* Employer Contributions */}
                  <div className="space-y-1.5 pt-2 border-t">
                    <p className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">
                      Employer Social Charges (Company Cost)
                    </p>
                    {calculation.employerContributions.map((c) => (
                      <div key={c.id} className="flex justify-between text-slate-600">
                        <span>{c.label}:</span>
                        <span className="font-medium text-slate-800">{formatCurrency(c.amount)}</span>
                      </div>
                    ))}
                    <div className="flex justify-between font-bold pt-1 border-t text-slate-800">
                      <span>Total Employer Cost:</span>
                      <span>{formatCurrency(calculation.totalEmployerCost)}</span>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>

          <DialogFooter className="pt-4 border-t flex justify-between items-center">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              <X className="w-4 h-4 mr-1.5" /> Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting} className="bg-primary text-white">
              <Save className="w-4 h-4 mr-1.5" />
              {isSubmitting ? 'Saving...' : 'Save Salary Record'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

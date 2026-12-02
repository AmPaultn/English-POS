// ============================================================
// Payroll Calculation Engine
// All calculations read from PayrollConfig — no hardcoded rates.
// ============================================================

import { PayrollConfig } from './payroll-config';

export interface PayrollDeductionLine {
  id: string;
  label: string;
  rate: number;
  amount: number;
}

export interface PayrollBreakdown {
  grossSalary: number;

  // Employee flat-rate deductions (e.g. CNSS employee)
  employeeDeductions: PayrollDeductionLine[];

  // Progressive income tax
  incomeTax: {
    label: string;
    annualGrossTaxable: number;
    professionalExpenseDeduction: number;
    familyDeductions: number;
    annualNetTaxable: number;
    annualTax: number;
    monthlyTax: number;
  };

  // Solidarity tax
  solidarityTax: {
    label: string;
    monthlyAmount: number;
  };

  totalDeductions: number;
  netPay: number;

  // Employer contributions (not deducted from employee)
  employerContributions: PayrollDeductionLine[];
  totalEmployerContributions: number;
  totalEmployerCost: number; // gross + employer contributions
}

export interface PayrollInput {
  baseSalary: number;
  overtimePay?: number;
  transportAllowance?: number;
  otherAllowances?: number;
  otherDeductions?: number;
  isHeadOfHousehold?: boolean;
  dependentChildren?: number;
  studentChildren?: number;
  disabledChildren?: number;
}

/**
 * Calculate annual progressive income tax using configurable brackets.
 */
export function calculateProgressiveTax(
  annualNetTaxable: number,
  brackets: { min: number; max: number | null; rate: number }[]
): number {
  if (annualNetTaxable <= 0) return 0;

  let totalTax = 0;

  for (const bracket of brackets) {
    if (annualNetTaxable <= bracket.min) break;

    const upperBound = bracket.max !== null ? Math.min(annualNetTaxable, bracket.max) : annualNetTaxable;
    const taxableInBracket = Math.max(0, upperBound - bracket.min);
    totalTax += taxableInBracket * bracket.rate;
  }

  return totalTax;
}

/**
 * Calculate full payroll breakdown for one employee for one month.
 * All rates and labels come from the PayrollConfig.
 */
export function calculatePayroll(
  input: PayrollInput,
  config: PayrollConfig
): PayrollBreakdown {
  const grossSalary =
    (input.baseSalary || 0) +
    (input.overtimePay || 0) +
    (input.transportAllowance || 0) +
    (input.otherAllowances || 0);

  // --- Employee flat-rate deductions ---
  const employeeDeductions: PayrollDeductionLine[] = config.taxItems
    .filter((t) => t.paidBy === 'employee' && t.enabled)
    .map((t) => ({
      id: t.id,
      label: t.label,
      rate: t.rate,
      amount: Math.round(grossSalary * t.rate * 1000) / 1000,
    }));

  const totalEmployeeFlatDeductions = employeeDeductions.reduce((sum, d) => sum + d.amount, 0);

  // --- Income Tax (annualized method) ---
  const monthlyGrossTaxable = grossSalary - totalEmployeeFlatDeductions;
  const annualGrossTaxable = monthlyGrossTaxable * 12;

  // Professional expenses deduction
  const professionalExpenseDeduction = Math.min(
    annualGrossTaxable * config.incomeTax.professionalExpenseRate,
    config.incomeTax.professionalExpenseCap
  );

  // Family deductions
  let familyDeductions = 0;
  if (input.isHeadOfHousehold) {
    familyDeductions += config.incomeTax.headOfHouseholdDeduction;
  }
  familyDeductions += (input.dependentChildren || 0) * config.incomeTax.childDeduction;
  familyDeductions += (input.studentChildren || 0) * config.incomeTax.studentChildDeduction;
  familyDeductions += (input.disabledChildren || 0) * config.incomeTax.disabledChildDeduction;

  const annualNetTaxable = Math.max(0, annualGrossTaxable - professionalExpenseDeduction - familyDeductions);

  // Progressive tax calculation
  const annualTax = calculateProgressiveTax(annualNetTaxable, config.incomeTax.brackets);
  const monthlyTax = Math.round((annualTax / 12) * 1000) / 1000;

  const incomeTax = {
    label: config.incomeTax.label,
    annualGrossTaxable,
    professionalExpenseDeduction,
    familyDeductions,
    annualNetTaxable,
    annualTax,
    monthlyTax,
  };

  // --- Solidarity Tax ---
  let monthlyCSS = 0;
  if (config.solidarityTax.enabled && annualNetTaxable > config.solidarityTax.exemptionThreshold) {
    monthlyCSS = Math.round(((annualNetTaxable * config.solidarityTax.rate) / 12) * 1000) / 1000;
  }

  const solidarityTax = {
    label: config.solidarityTax.label,
    monthlyAmount: monthlyCSS,
  };

  // --- Total Deductions & Net Pay ---
  const totalDeductions =
    totalEmployeeFlatDeductions + monthlyTax + monthlyCSS + (input.otherDeductions || 0);
  const netPay = Math.round((grossSalary - totalDeductions) * 1000) / 1000;

  // --- Employer Contributions ---
  const employerContributions: PayrollDeductionLine[] = config.taxItems
    .filter((t) => t.paidBy === 'employer' && t.enabled)
    .map((t) => ({
      id: t.id,
      label: t.label,
      rate: t.rate,
      amount: Math.round(grossSalary * t.rate * 1000) / 1000,
    }));

  const totalEmployerContributions = employerContributions.reduce((sum, c) => sum + c.amount, 0);
  const totalEmployerCost = Math.round((grossSalary + totalEmployerContributions) * 1000) / 1000;

  return {
    grossSalary,
    employeeDeductions,
    incomeTax,
    solidarityTax,
    totalDeductions: Math.round(totalDeductions * 1000) / 1000,
    netPay,
    employerContributions,
    totalEmployerContributions: Math.round(totalEmployerContributions * 1000) / 1000,
    totalEmployerCost,
  };
}

/**
 * Calculate the tax obligations generated by a set of payroll records for a period.
 * Groups employer CNSS + employee CNSS together, IRPP withholding, CSS, and TFP+FOPROLOS.
 */
export function calculateObligations(
  payrollRecords: { grossSalary: number; incomeTax: { amount: number }; solidarityTax: { amount: number }; deductions: PayrollDeductionLine[]; employerContributions: PayrollDeductionLine[] }[],
  config: PayrollConfig
): { type: string; label: string; amount: number }[] {
  const obligations: { type: string; label: string; amount: number }[] = [];

  // CNSS Combined (employee + employer CNSS shares)
  const cnssEmployeeItems = config.taxItems.filter((t) => t.id.startsWith('cnss') && t.paidBy === 'employee' && t.enabled);
  const cnssEmployerItems = config.taxItems.filter((t) => t.id.startsWith('cnss') && t.paidBy === 'employer' && t.enabled);

  let totalCnss = 0;
  for (const record of payrollRecords) {
    for (const item of cnssEmployeeItems) {
      const found = record.deductions.find((d) => d.id === item.id);
      if (found) totalCnss += found.amount;
    }
    for (const item of cnssEmployerItems) {
      const found = record.employerContributions.find((c) => c.id === item.id);
      if (found) totalCnss += found.amount;
    }
  }
  if (totalCnss > 0) {
    obligations.push({ type: 'CNSS', label: 'CNSS (Combined)', amount: Math.round(totalCnss * 1000) / 1000 });
  }

  // IRPP Withholding
  const totalIrpp = payrollRecords.reduce((sum, r) => sum + r.incomeTax.amount, 0);
  if (totalIrpp > 0) {
    obligations.push({ type: 'IRPP', label: config.incomeTax.label + ' Withholding', amount: Math.round(totalIrpp * 1000) / 1000 });
  }

  // CSS
  if (config.solidarityTax.enabled) {
    const totalCss = payrollRecords.reduce((sum, r) => sum + r.solidarityTax.amount, 0);
    if (totalCss > 0) {
      obligations.push({ type: 'CSS', label: config.solidarityTax.label, amount: Math.round(totalCss * 1000) / 1000 });
    }
  }

  // Other employer taxes (AT/MP, TFP, FOPROLOS) grouped together
  const otherEmployerItems = config.taxItems.filter(
    (t) => t.paidBy === 'employer' && t.enabled && !t.id.startsWith('cnss')
  );
  let totalOther = 0;
  for (const record of payrollRecords) {
    for (const item of otherEmployerItems) {
      const found = record.employerContributions.find((c) => c.id === item.id);
      if (found) totalOther += found.amount;
    }
  }
  if (totalOther > 0) {
    const labels = otherEmployerItems.map((t) => t.label).join(' + ');
    obligations.push({ type: 'OTHER_EMPLOYER', label: labels, amount: Math.round(totalOther * 1000) / 1000 });
  }

  return obligations;
}

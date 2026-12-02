'use client';

// ============================================================
// Payroll Configuration — Fully Configurable, Multi-Country Ready
// Ships with Tunisian 2025 defaults. All values stored in Firestore
// at settings/payroll and can be overridden via the Settings page.
// ============================================================

export interface PayrollTaxItem {
  id: string;
  label: string;
  rate: number;           // decimal, e.g. 0.0968 for 9.68%
  paidBy: 'employee' | 'employer';
  enabled: boolean;
}

export interface IncomeTaxBracket {
  min: number;
  max: number | null;     // null = unlimited
  rate: number;           // decimal, e.g. 0.15 for 15%
}

export interface PayrollConfig {
  systemLabel: string;

  // Flat-rate contributions (employee & employer)
  taxItems: PayrollTaxItem[];

  // Progressive income tax
  incomeTax: {
    label: string;
    brackets: IncomeTaxBracket[];
    professionalExpenseRate: number;
    professionalExpenseCap: number;
    headOfHouseholdDeduction: number;
    childDeduction: number;
    studentChildDeduction: number;
    disabledChildDeduction: number;
  };

  // Social solidarity contribution
  solidarityTax: {
    label: string;
    rate: number;
    exemptionThreshold: number;
    paidBy: 'employee' | 'employer';
    enabled: boolean;
  };

  // Pay slip labels & legal text
  paySlip: {
    legalNotice: string;
    employerIdLabel: string;
    employeeIdLabel: string;
  };
}

// ============================================================
// TUNISIAN 2025 DEFAULTS (Loi de Finances 2025)
// ============================================================
export const DEFAULT_PAYROLL_CONFIG: PayrollConfig = {
  systemLabel: 'Tunisian Payroll System (2025)',

  taxItems: [
    { id: 'cnss_employee', label: 'CNSS (Employee)', rate: 0.0968, paidBy: 'employee', enabled: true },
    { id: 'cnss_employer', label: 'CNSS (Employer)', rate: 0.1707, paidBy: 'employer', enabled: true },
    { id: 'atmp', label: 'AT/MP (Work Accident)', rate: 0.005, paidBy: 'employer', enabled: true },
    { id: 'tfp', label: 'TFP (Training Tax)', rate: 0.02, paidBy: 'employer', enabled: true },
    { id: 'foprolos', label: 'FOPROLOS (Housing Fund)', rate: 0.01, paidBy: 'employer', enabled: true },
  ],

  incomeTax: {
    label: 'IRPP (Income Tax)',
    brackets: [
      { min: 0, max: 5000, rate: 0 },
      { min: 5000, max: 10000, rate: 0.15 },
      { min: 10000, max: 20000, rate: 0.25 },
      { min: 20000, max: 30000, rate: 0.30 },
      { min: 30000, max: 40000, rate: 0.33 },
      { min: 40000, max: 50000, rate: 0.36 },
      { min: 50000, max: 70000, rate: 0.38 },
      { min: 70000, max: null, rate: 0.40 },
    ],
    professionalExpenseRate: 0.10,
    professionalExpenseCap: 2000,
    headOfHouseholdDeduction: 300,
    childDeduction: 100,
    studentChildDeduction: 1000,
    disabledChildDeduction: 2000,
  },

  solidarityTax: {
    label: 'CSS (Social Solidarity)',
    rate: 0.005,
    exemptionThreshold: 5000,
    paidBy: 'employee',
    enabled: true,
  },

  paySlip: {
    legalNotice: 'Bulletin à conserver sans limitation de durée',
    employerIdLabel: 'CNSS Affiliation Number',
    employeeIdLabel: 'CNSS Registration Number',
  },
};

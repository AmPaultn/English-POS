export type ExpensePaymentMethod = 'Cash' | 'Card' | 'Bank Transfer' | 'Check' | 'Online' | 'Other';

export type ReimbursementStatus = 'not_applicable' | 'pending' | 'reimbursed' | 'equity';

export const TransactionCategories = [
  'Sales', 'Asset', 'Rent', 'Utilities', 'Salaries', 'Marketing', 'Office Supplies', 
  'Food & Snacks', 'Bank Fees', 'Repairs & Maintenance', 'Other Expense', 'Transfer', 
  'Owner Contribution', 'Owner Draw', 'Membership Revenue', 'Day Pass & Walk-in Revenue', 
  'Product & Extra Sales', 'Invoiced Revenue', 'Government Taxes', 'Social Charges (CNSS)'
] as const;

export type TransactionCategory = typeof TransactionCategories[number];

export interface SaleItem {
  productId?: string;
  name: string;
  quantity: number;
  price: number;
}

export interface Sale {
  id?: string;
  amount: number;
  description: string;
  memberId?: string;
  memberName?: string;
  paymentMethod: 'Cash' | 'Card' | 'Bank Transfer' | 'Paypal' | 'Pending' | string;
  phone?: string;
  status: 'active' | 'refunded' | 'pending';
  timestamp: any;
  cart?: SaleItem[];
  discountAmount?: number;
  timbreFiscal?: number;
  memberEmail?: string;
}

export interface Vendor {
  id: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxId?: string;               // Matricule Fiscal / Tax ID / VAT
  defaultCategory?: TransactionCategory;
  notes?: string;
  website?: string;
  createdAt?: any;
  updatedAt?: any;
}

export interface Expense {
  id?: string;
  date: string;               // YYYY-MM-DD
  amount: number;
  tvaAmount?: number;
  category: TransactionCategory;
  vendor: string;
  vendorId?: string;
  description: string;
  paymentMethod: ExpensePaymentMethod;
  paymentAccount: 'Cash Box' | 'Bank Account' | 'Owner';
  paidByType?: 'company' | 'owner' | 'staff';
  payerId?: string;
  payerName?: string;
  reimbursementStatus?: ReimbursementStatus;
  reimbursementDate?: string;
  reimbursementTxId?: string;
  reimbursementSource?: 'Cash Box' | 'Bank Account' | 'Owner';
  reimbursedByOwnerId?: string;
  reimbursedByOwnerName?: string;
  receiptUrl?: string;
  receiptStoragePath?: string;
  linkedAssetIds?: string[];
  linkedAssetNames?: string[];
  isRecurring?: boolean;
  notes?: string;
  transactionId?: string;
  createdAt: any;
}

export interface Owner {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  active: boolean;
  createdAt?: any;
}

export interface Staff {
  id: string;
  name: string;
  email?: string;
  role?: string;
  active?: boolean;
}

export interface InvoiceItem {
  description: string;
  quantity: number;
  unitPrice: number;
  productId?: string;
}

export interface Invoice {
  id: string;
  customerId: string;
  customerName?: string;
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  status: 'draft' | 'sent' | 'paid' | 'overdue';
  dueDate: any;
  createdAt: any;
  paymentMethod?: 'Cash' | 'Check' | 'Transfer' | 'Card';
  paymentAccount?: 'Cash Box' | 'Bank Account' | 'Owner';
  taxExempt?: boolean;
  taxRate?: number;
  pricesIncludeTax?: boolean;
  applyRS?: boolean;
  rsRate?: number;
  rsAmount?: number;
  timbreFiscal?: number;
  netToPay?: number;
  paymentDate?: any;
  paymentReference?: string;
  fatooraReference?: string;
  notes?: string;
}

export interface Transaction {
  id?: string;
  date: any;
  amount: number;
  type: 'credit' | 'debit';
  category: TransactionCategory;
  referenceId?: string;
  reconciled?: boolean;
  paymentAccount?: 'Cash Box' | 'Bank Account' | 'Owner';
  paymentMethod?: string;
  description?: string;
  ownerId?: string;
  ownerName?: string;
}

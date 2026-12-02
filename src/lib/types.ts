export interface Member {
  id: string;
  authUid?: string;
  name: string;
  email: string;
  phone?: string;
  address?: string;
  matriculeFiscale?: string;
  cin?: string;
  passportNumber?: string;
  membershipType?: string;
  passStartDate?: string | Date;
  passExpiryDate?: string | Date;
  passType?: string;
  isCheckedIn?: boolean;
  subscription?: string;
  checkInTime?: string;
  createdAt?: any;
  walletUrl?: string;
  walletObjectId?: string;
  loyaltyPoints?: number;
  remainingPasses?: number;
  roomAssignment?: string;
  checkedInAt?: string;
  // English Center student profile fields
  currentLevel?: string;
  dateOfBirth?: string;
  guardianName?: string;
  guardianPhone?: string;
  goals?: string;
  notes?: string;
  studentStatus?: 'active' | 'lead' | 'inactive' | 'graduated';
  role?: 'student' | 'member';
}

export type Student = Member;

export interface Product {
  id: string;
  name: string;
  price: number;
  level: string;
  type: string;
  category?: string;
  defaultSessions?: number;
  sessionDurationMinutes?: number;
  description?: string;
  customFeatures?: string[];
  isActive?: boolean;
  isPublic?: boolean;
  passCount?: number;
  validityDays?: number;
  durationHours?: number;
  trackStock?: boolean;
  stockCount?: number;
}

export interface GalleryImage {
  id: string;
  url: string;
  title: string;
  category: 'product' | 'room' | 'amenities' | 'announcement' |'other';
  storagePath: string;
  uploadedAt: any;
  linkedItemIds?: string[];   // Changed to an array of IDs
  linkedItemNames?: string[]; // Changed to an array of names
}

export interface SaleItem {
  productId: string;
  name:string;
  quantity: number;
  price: number;
}

export interface Sale {
  id?: string;
  amount: number;
  description: string;
  memberId?: string;
  memberName?: string;
  paymentMethod: 'Cash' | 'Card' | 'Bank Transfer' | 'Paypal' | 'Pending' | string; // Added 'Pending'
  phone?: string;
  status: 'active' | 'refunded' | 'pending'; // Added 'pending'
  timestamp: any;
  refundTimestamp?: string;
  cart?: SaleItem[];
  passStartDate?: string | Date;
  passExpiryDate?: string | Date;
  walletUrl?: string;
  pointsEarned?: number;
  pointsRedeemed?: number;
  discountAmount?: number;
  promoDiscountAmount?: number;
  promoDiscountType?: 'percent' | 'amount';
  promoDiscountValue?: number;
  promoDiscountLabel?: string;
  timbreFiscal?: number;
  memberEmail?: string;
}

export interface CashboxTransaction {
    id: string;
    amount: number;
    description: string;
    type: 'income' | 'expense';
    userId: string;
    timestamp: any;
    migrated?: boolean;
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
  items: InvoiceItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  status: 'draft' | 'sent' | 'paid' | 'overdue';
  dueDate: any;
  createdAt: any;
  saleIds?: string[];
  isGlobalInvoice?: boolean;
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
  notes?: string;
  // Conversion from Quote / Devis
  convertedFromQuoteId?: string;
}

export type QuoteStatus = 'draft' | 'sent' | 'accepted' | 'rejected' | 'converted' | 'expired';

export interface QuoteItem {
  description: string;
  quantity: number;
  unitPrice: number;
  productId?: string;
}

export interface Quote {
  id: string; // Sequential quote ID: DEV-YYYY-XXXX
  customerId: string;
  items: QuoteItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
  status: QuoteStatus;
  createdAt: any;
  validUntil: any; // Expiration / validity date
  validityDays?: number; // default 30 days
  taxExempt?: boolean;
  taxRate?: number;
  pricesIncludeTax?: boolean; 
  applyRS?: boolean;
  rsRate?: number;
  rsAmount?: number;
  timbreFiscal?: number;
  netToPay?: number;
  notes?: string;
  terms?: string;
  convertedInvoiceId?: string; // Sequential invoice ID when converted (e.g. 2026-00000012)
  convertedAt?: any;
}

export const TransactionCategories = [
  'Sales', 'Asset', 'Rent', 'Utilities', 'Salaries', 'Marketing', 'Office Supplies', 
  'Food & Snacks', 'Bank Fees', 'Repairs & Maintenance', 'Other Expense', 'Transfer', 
  'Owner Contribution', 'Owner Draw', 'Tuition Revenue', 'Coaching Revenue', 'Materials & Exam Fees',
  'Teacher Salaries', 'Teaching Materials',
  'Membership Revenue', 'Day Pass & Walk-in Revenue', 'Product & Extra Sales', 'Invoiced Revenue',
  'Government Taxes', 'Social Charges (CNSS)'
] as const;

export type TransactionCategory = typeof TransactionCategories[number];

export interface Owner {
  id: string;
  name: string;
  email?: string;
  phone?: string;
  active: boolean;
  createdAt?: any;
}

export interface Transaction {
  id: string;
  date: any;
  amount: number;
  type: 'credit' | 'debit';
  category: TransactionCategory;
  referenceId: string;
  reconciled: boolean;
  paymentAccount?: 'Cash Box' | 'Bank Account' | 'Owner';
  paymentMethod?: string;
  description?: string;
  ownerId?: string;
  ownerName?: string;
  reimbursementExpenseId?: string;
}

export interface BankStatement {
  id: string;
  uploadDate: any;
  statementLines: any[]; 
  status: 'open' | 'closed';
}

export type ClassroomType = 'classroom' | 'coaching_room' | 'lab' | 'online' | string;
export type ResourceType = ClassroomType;

export interface Resource {
  id: string;
  name: string;
  type: ResourceType;
  ratePerHour: number;
  capacity: number;
  color?: string;
  isPublic?: boolean;
  equipment?: string[];
  notes?: string;
}

// --- ENGLISH CENTER ACADEMICS: COURSES, COACHING, ENROLLMENTS, ATTENDANCE & ASSIGNMENTS ---

export type CourseType = 'group' | 'coaching';
export type CourseBillingModel = 'full_course' | 'monthly' | 'per_session';
export type CourseStatus = 'draft' | 'active' | 'completed' | 'cancelled';

export interface CourseScheduleSlot {
  dayOfWeek: number; // 0 = Sunday ... 6 = Saturday
  startTime: string; // "HH:mm"
  endTime: string;   // "HH:mm"
}

export interface Course {
  id: string;
  title: string;
  code?: string;
  type: CourseType;                 // 'group' (class cohort) | 'coaching' (1-on-1 individual)
  level: string;                    // e.g. 'Intermediate (B1)', 'IELTS Prep', 'Custom Coaching'
  description?: string;
  teacherId?: string;
  teacherName?: string;
  classroomId?: string;
  classroomName?: string;
  startDate: string;                // YYYY-MM-DD
  endDate?: string;                 // YYYY-MM-DD
  totalSessions: number;            // Planned number of classes / coaching days
  sessionDurationMinutes: number;   // e.g. 60, 90, 120 (customizable per course)
  schedule: CourseScheduleSlot[];   // Weekly recurring slots (empty if flexible)
  isFlexibleSchedule?: boolean;     // Useful for 1-on-1 coaching by appointment
  maxStudents: number;              // 1 for coaching, configurable for group classes
  tuitionFee: number;
  billingModel: CourseBillingModel;
  status: CourseStatus;
  createdAt?: any;
  updatedAt?: any;
}

export type EnrollmentPaymentStatus = 'unpaid' | 'partial' | 'paid';
export type EnrollmentStatus = 'active' | 'completed' | 'paused' | 'dropped';

export interface Enrollment {
  id: string;
  studentId: string;
  studentName: string;
  studentEmail?: string;
  studentPhone?: string;
  courseId: string;
  courseTitle: string;
  courseType: CourseType;
  courseLevel?: string;
  teacherId?: string;
  teacherName?: string;
  // Customizable dates & length per enrollment (supports custom 1-on-1 coaching durations)
  startDate: string;                // YYYY-MM-DD
  endDate?: string;                 // YYYY-MM-DD
  plannedSessions: number;
  sessionDurationMinutes?: number;
  // Attendance counters (maintained atomically when saving attendance sessions)
  sessionsAttended: number;
  sessionsAbsent: number;
  sessionsLate: number;
  sessionsExcused: number;
  // Tuition billing
  tuitionFee: number;
  amountPaid: number;
  paymentStatus: EnrollmentPaymentStatus;
  status: EnrollmentStatus;
  notes?: string;
  createdAt?: any;
  updatedAt?: any;
}

export type AttendanceStatus = 'present' | 'absent' | 'late' | 'excused';

export interface AttendanceEntry {
  studentId: string;
  studentName: string;
  enrollmentId: string;
  status: AttendanceStatus;
  note?: string;
}

export interface AttendanceSession {
  id: string;
  courseId: string;
  courseTitle: string;
  courseType: CourseType;
  date: string;                     // YYYY-MM-DD
  topic?: string;
  notes?: string;
  recordedById?: string;
  recordedByName?: string;
  entries: AttendanceEntry[];
  createdAt?: any;
  updatedAt?: any;
}

export interface Assignment {
  id: string;
  courseId: string;
  courseTitle: string;
  teacherId?: string;
  teacherName?: string;
  title: string;
  instructions: string;
  dueDate?: string;                 // YYYY-MM-DD
  attachmentUrl?: string;
  status: 'draft' | 'published' | 'closed';
  createdAt?: any;
  updatedAt?: any;
}

export interface AssignmentSubmission {
  id: string;
  assignmentId: string;
  courseId: string;
  studentId: string;
  studentName: string;
  responseText?: string;
  attachmentUrl?: string;
  status: 'submitted' | 'reviewed';
  grade?: string;
  feedback?: string;
  submittedAt?: any;
  reviewedAt?: any;
}

export interface Staff {
  id: string;
  name: string;
  pinCode: string;
  role: 'admin' | 'teacher' | 'staff';
  email?: string;
  phone?: string;
  authUid?: string;
  specialties?: string[];
  levels?: string[];
  bio?: string;
  rateType?: 'hourly' | 'per_session' | 'monthly';
  hourlyRate: number;
  vacationBalance: number; // days
  sickBalance: number;     // days
  overtimeThreshold: number; // hours/week
  isActive: boolean;
  createdAt: any;
  status?: 'clocked_in' | 'clocked_out';
  recurringSchedule?: {
    monday: DaySchedule;
    tuesday: DaySchedule;
    wednesday: DaySchedule;
    thursday: DaySchedule;
    friday: DaySchedule;
    saturday: DaySchedule;
    sunday: DaySchedule;
  };
  // Payroll fields
  monthlySalary?: number;
  cnssNumber?: string;
  transportAllowance?: number;
  isHeadOfHousehold?: boolean;
  dependentChildren?: number;
  studentChildren?: number;
  disabledChildren?: number;
}

export interface DaySchedule {
  isWorking: boolean;
  startTime?: string;
  endTime?: string;
}

export interface TimeLog {
  id: string;
  staffId: string;
  type: 'clock_in' | 'clock_out' | 'vacation' | 'sick';
  timestamp: any;
  note?: string;
  duration?: number; // minutes
}

export interface ScheduleEntry {
  id: string;
  staffId: string;
  date: string; // YYYY-MM-DD
  startTime?: string; // HH:mm
  endTime?: string; // HH:mm
  type: 'shift' | 'request_off' | 'availability' | 'missed_day' | 'half_day' | 'extra_hours' | 'late_early';
  status: 'pending' | 'approved' | 'declined';
  note?: string;
  shiftTypeId?: string; // links to a ShiftType document
  duration?: number; // minutes, used for extra_hours
}

export interface ShiftType {
  id: string;
  name: string;        // e.g. "Early", "Mid", "Closing"
  startTime: string;   // HH:mm
  endTime: string;     // HH:mm
  color: string;       // hex or tailwind token
  requiredStaff: number; // how many staff needed to cover this shift
  activeDays: string[]; // ['monday','tuesday',...] — days this shift runs
  order: number;       // display sort order
}

// Permanent recurring assignment: "John always works Early shift Mon-Fri"
export interface ShiftAssignment {
  id: string;
  staffId: string;
  shiftTypeId: string;
  activeDays: string[];  // ['monday','tuesday',...]
  startDate: string;     // YYYY-MM-DD — when this assignment begins
  endDate?: string;      // YYYY-MM-DD — optional end date
  createdAt?: any;
}

// --- ASSET DEPRECIATION TRACKING ---
export const AssetCategories = [
  'Furniture', 'Office Supplies', 'Technology', 'Equipment', 'Fixtures', 'Other'
] as const;
export type AssetCategory = typeof AssetCategories[number];

export const AssetConditions = [
  'Excellent', 'Good', 'Fair', 'Poor', 'Disposed'
] as const;
export type AssetCondition = typeof AssetConditions[number];

export const DepreciationMethods = [
  'straight_line', 'declining_balance'
] as const;
export type DepreciationMethod = typeof DepreciationMethods[number];

export interface Asset {
  id: string;
  name: string;
  category: AssetCategory;
  purchaseDate: string;       // YYYY-MM-DD — supports historical backdating
  purchaseCost: number;
  salvageValue: number;
  usefulLifeYears: number;
  depreciationMethod: DepreciationMethod;
  serialNumber?: string;
  location?: string;
  condition: AssetCondition;
  notes?: string;
  createdAt: any;
  disposedAt?: string;        // YYYY-MM-DD
  disposalValue?: number;
  assetTag?: string;          // User-assigned ID number
  supplier?: string;          // Vendor / supplier name
  purchaseInvoiceRef?: string; // Invoice or PO reference
  warrantyExpiry?: string;    // YYYY-MM-DD
  impairmentLoss?: number;    // Write-down amount (IAS 36)
  isArchived?: boolean;       // Soft-delete for regulatory retention
  lastVerifiedDate?: string;  // YYYY-MM-DD — last physical audit
  insuranceValue?: number;    // Replacement / insured value
}

export interface AssetHistoryEntry {
  id: string;
  assetId: string;
  action: 'created' | 'updated' | 'disposed' | 'archived' | 'restored' | 'impaired' | 'verified';
  timestamp: any;
  userId: string;
  userName?: string;
  changes?: Record<string, { from: any; to: any }>;
  note?: string;
}


// --- EXPENSE RECORDING & VENDORS ---
export interface Vendor {
  id: string;
  name: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  taxId?: string;               // Matricule Fiscal / Tax ID / VAT number
  defaultCategory?: TransactionCategory;
  notes?: string;
  website?: string;
  createdAt?: any;
  updatedAt?: any;
}

export const ExpensePaymentMethods = [
  'Cash', 'Card', 'Bank Transfer', 'Check', 'Other'
] as const;
export type ExpensePaymentMethod = typeof ExpensePaymentMethods[number];

export type ReimbursementStatus = 'not_applicable' | 'pending' | 'reimbursed' | 'equity';

export interface Expense {
  id: string;
  date: string;               // YYYY-MM-DD — supports backdating
  amount: number;
  tvaAmount?: number;
  category: TransactionCategory;
  vendor: string;
  vendorId?: string;          // Linked Vendor document ID if selected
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
  receiptStoragePath?: string; // Firebase Storage path for cleanup
  linkedAssetIds?: string[];   // support multiple assets
  linkedAssetNames?: string[]; // denormalized for display
  isRecurring: boolean;
  recurringFrequency?: 'weekly' | 'monthly' | 'quarterly' | 'yearly';
  notes?: string;
  transactionId?: string;      // linked transaction document ID
  createdAt: any;
}

// --- CASHBOX REGISTER & CHECKPOINTS ---
export type CashboxCheckpointType = 'opening' | 'midday' | 'evening' | 'adhoc';

export interface CashboxCheckpointConfig {
  id: string;
  name: string;                       // e.g. "Morning Opening", "Shift Handover", "Evening Closeout"
  time: string;                       // "HH:mm" in 24-hour format, e.g. "07:30", "14:30", "20:00"
  type: CashboxCheckpointType;        // 'opening' | 'midday' | 'evening' | 'adhoc'
  isCloseout?: boolean;               // true if this checkpoint is a final Z-Report closeout
}

export interface DenominationCount {
  bills50?: number;
  bills20?: number;
  bills10?: number;
  bills5?: number;
  coins2?: number;
  coins1?: number;
  coins500?: number; // 0.500 TND
  coins200?: number; // 0.200 TND
  coins100?: number; // 0.100 TND
  coins50?: number;  // 0.050 TND
}

export interface CashboxSession {
  id: string;
  date: string;                       // YYYY-MM-DD
  spaceName?: string;                 // e.g. "Main Cash Box", "Open Space", "Focus Room", "Safe"
  checkpointType: CashboxCheckpointType;
  title: string;                      // e.g. "Morning Opening", "Mid-Day Handover", "Evening Closeout"
  timestamp: any;
  cashierName: string;
  cashierUid?: string;
  openingFloat: number;
  expectedCash: number;
  actualCash: number;
  variance: number;                   // actual - expected
  varianceNote?: string | null;
  
  // Shift sales & expense details
  cashSalesTotal: number;
  cardSalesTotal: number;
  bankSalesTotal: number;
  totalSalesTTC: number;
  cashExpensesTotal: number;
  
  // Drawer configuration
  retainedFloat: number;              // Float left in drawer for next shift
  depositAmount: number;              // Amount pulled out for bank/safe deposit
  
  denominations?: DenominationCount | null;
  status: 'completed' | 'draft';
}

// --- PAYROLL ---
export interface PayrollDeductionEntry {
  id: string;
  label: string;
  rate: number;
  amount: number;
}

export interface PayrollRecord {
  id: string;
  staffId: string;
  staffName: string;
  period: string;                    // 'YYYY-MM'

  // Earnings
  baseSalary: number;
  overtimePay: number;
  transportAllowance: number;
  otherAllowances: number;
  grossSalary: number;

  // Employee deductions (flexible array)
  deductions: PayrollDeductionEntry[];
  incomeTax: { label: string; amount: number };
  solidarityTax: { label: string; amount: number };
  totalDeductions: number;
  netPay: number;

  // Employer contributions (flexible array)
  employerContributions: PayrollDeductionEntry[];
  totalEmployerCost: number;

  // Family situation (for IRPP calculation)
  isHeadOfHousehold: boolean;
  dependentChildren: number;
  studentChildren: number;
  disabledChildren: number;

  // Payment tracking
  status: 'draft' | 'approved' | 'paid';
  paymentDate?: string;              // 'YYYY-MM-DD'
  paymentMethod?: 'Cash' | 'Check' | 'Bank Transfer';
  paymentAccount?: 'Cash Box' | 'Bank Account' | 'Owner';
  expenseId?: string;
  transactionId?: string;

  notes?: string;
  createdAt: any;
}

export interface TaxPayment {
  date: string;                      // 'YYYY-MM-DD'
  amount: number;
  paymentMethod: 'Cash' | 'Check' | 'Bank Transfer';
  paymentAccount: 'Cash Box' | 'Bank Account' | 'Owner';
  referenceNumber?: string;
  expenseId?: string;
  transactionId?: string;
}

export interface TaxObligation {
  id: string;
  period: string;                    // 'YYYY-MM'
  type: string;                      // e.g. 'CNSS', 'IRPP', 'OTHER_EMPLOYER'
  label: string;                     // e.g. 'CNSS (Combined)'
  amountOwed: number;
  amountPaid: number;
  balance: number;                   // owed - paid
  status: 'unpaid' | 'partial' | 'paid';
  payments: TaxPayment[];
  createdAt: any;
}

export interface Budget {
  id?: string;
  category: TransactionCategory;
  amount: number;
  month: string;                     // 'YYYY-MM'
  year?: number;
}

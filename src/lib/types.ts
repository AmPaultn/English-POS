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
  roomAssignment?: 'open_space' | 'focus_room' | string;
  checkedInAt?: string;
  wifiCode?: string;
  wifiAuthorizedMacs?: {
    mac: string;
    authorizedAt: string;
    expiresAt: string;
    ssid?: string;
  }[];
}

export interface Product {
  id: string;
  name: string;
  price: number;
  level: string;
  type: string;
  description?: string;
  customFeatures?: string[];
  includedBoothHoursPerDay?: number;
  includedMeetingRoomHoursPerWeek?: number;
  includedConferenceRoomHoursPerPass?: number;
  hasWorkstation?: boolean;
  isActive?: boolean;
  isPublic?: boolean;
  passCount?: number;
  validityDays?: number;
  durationHours?: number;
  defaultDeskAreaId?: string;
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
  wifiCode?: string;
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

export interface WalletPass {
    passUrl: string;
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
  // El Fatoora (TTN) Submission
  fatooraStatus?: 'not_submitted' | 'pending' | 'submitted' | 'validated' | 'rejected';
  fatooraSubmissionId?: string;
  fatooraReference?: string;
  fatooraSubmittedAt?: string;
  fatooraErrors?: string[];
  // DigiGo (TunTrust) Electronic Signature
  digigoStatus?: 'not_signed' | 'pending' | 'signed' | 'failed';
  digigoSignedAt?: string;
  digigoSignerName?: string;
  digigoSignerEmail?: string;
  digigoCertSerial?: string;
  digigoSignatureValue?: string;
  digigoHash?: string;
  digigoTimestamp?: string;
  digigoTxId?: string;
}

export interface DigiGoConfig {
  clientId: string;
  clientSecret: string;
  environment: 'sandbox' | 'production';
  signatoryEmail: string;
  signatoryName: string;
  signatoryCin: string;
  signatoryPhone: string;
  redirectUri?: string;
  autoSignOnCreation?: boolean;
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
  'Owner Contribution', 'Owner Draw', 'Membership Revenue', 'Day Pass & Walk-in Revenue', 
  'Product & Extra Sales', 'Invoiced Revenue', 'Government Taxes', 'Social Charges (CNSS)'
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

export type ResourceType = 'office' | 'conference' | 'meeting' | 'booth' | string;

export interface ResourceTypeConfig {
  id: string;                         // e.g. 'office', 'meeting', 'conference', 'booth', or custom slug
  label: string;                      // e.g. 'Private Office', 'Meeting Room (Small)', 'Podcast Studio'
  quotaCategory?: 'booth' | 'meeting' | 'conference' | 'none'; // Optional quota pool mapping
}

export interface DeskAreaConfig {
  id: string;                         // e.g. 'open_space', 'focus_room', or custom slug
  name: string;                       // e.g. 'Open Space', 'Focus Room', 'Terrace Zone'
  subtitle: string;                   // e.g. 'General Area', 'Quiet Area', 'Outdoor Seating'
  capacity: number;                   // Number of physical desks in this zone
  color?: string;                     // 'blue' | 'purple' | 'emerald' | 'amber' | 'rose' | 'cyan'
}

export interface Resource {
  id: string;
  name: string;
  type: ResourceType;
  ratePerHour: number;
  capacity: number;
  color?: string;
  isPublic?: boolean;
}

export interface Reservation {
  id: string;
  resourceId: string;
  memberId: string;
  startTime: any; 
  endTime: any;
  status: 'active' | 'completed' | 'cancelled' | 'billed' | 'pending';
  totalPrice: number;
  invoiceId?: string;
  guestName?: string;
  guestPhone?: string;
  guestEmail?: string;
}

export interface PrintJob {
  id: string;
  memberId: string;
  memberName: string;
  fileName: string;
  fileUrl: string;
  notes?: string;
  status: 'pending' | 'printed' | 'cancelled';
  createdAt: any;
  pageCount?: number;
}

export interface Staff {
  id: string;
  name: string;
  pinCode: string;
  role: 'admin' | 'staff';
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

// --- ACCESS CONTROL (HikVision Integration) ---
export interface AccessCard {
  id: string;
  cardNumber: string;     // NFC/RFID card UID from door station
  memberId: string;       // Linked member document ID
  memberName: string;     // Denormalized for display
  isActive: boolean;
  registeredAt: any;
  lastUsedAt?: any;
}

export interface AccessLogEntry {
  id: string;
  cardNumber?: string;
  memberId?: string;
  memberName?: string;
  action: 'unlock' | 'deny' | 'manual_unlock' | 'manual_lock' | 'always_open' | 'lockdown';
  source: 'card_swipe' | 'dashboard' | 'api';
  timestamp: any;
  success: boolean;
  reason?: string;        // e.g. "pass_expired", "card_not_found"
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

export interface ElFatooraAccount {
  id: string;
  mode: 'EDI_SOAP' | 'EDI_SFTP';
  username?: string;
  password?: string;
  endpointUrl?: string;
  createdAt?: any;
}

export interface ElFatooraSignatory {
  id: string;
  nom: string;
  prenom: string;
  cin: string;
  email: string;
  certSerialHex?: string;
  certSerialDec?: string;
  certValidFrom?: string;
  certValidTo?: string;
  status?: 'active' | 'pending' | 'expired';
}

export interface ElFatooraConfig {
  dossierRef: string;
  legalName: string;
  matriculeFiscal: string;
  erpClientId?: string;
  modeConnexion: 'EDI';
  ediChannel: 'SOAP' | 'SFTP';
  publicIp?: string;
  accountCount?: number;
  environment: 'preprod' | 'production';

  signatoryNom: string;
  signatoryPrenom: string;
  signatoryCin: string;
  signatoryPhone: string;
  signatoryEmail: string;

  certSerialHex?: string;
  certSerialDec?: string;
  certValidFrom?: string;
  certValidTo?: string;
  certIssuer?: string;
  hasCertificateFile?: boolean;
  certificateFileName?: string;

  accounts: ElFatooraAccount[];
  signatories: ElFatooraSignatory[];

  status: 'draft' | 'demande_validee' | 'preprod_ready' | 'production_active';
  updatedAt?: any;
}

// --- TP-LINK OMADA OC300 WI-FI PORTAL ---
export type OmadaAuthMode = 'openapi' | 'hotspot_operator';
export type OmadaTimeUnit = 'seconds' | 'milliseconds' | 'microseconds';

export interface OmadaConfig {
  isEnabled: boolean;
  authMode: OmadaAuthMode;
  controllerUrl: string;           // e.g. https://euw1-omada-northbound.tplinkcloud.com or https://wifi.domain.com
  omadacId: string;
  siteId: string;
  ssidName: string;
  defaultDeviceLimit: number;
  speedLimitKbps: number;          // 0 = unlimited
  proSpeedLimitKbps: number;       // 0 = unlimited
  requireCheckedIn: boolean;
  revokeOnCheckout: boolean;
  allowSelfSignedSsl: boolean;
  v2TimeUnit: OmadaTimeUnit;
  fallbackRedirectUrl?: string;
  welcomeTitle?: string;
  supportPhone?: string;
  // Non-secret preview/status flags
  hasCredentials?: boolean;
  updatedAt?: any;
}

export interface OmadaSecureConfig {
  clientId?: string;
  clientSecret?: string;
  operatorUsername?: string;
  operatorPassword?: string;
  updatedAt?: any;
}

export interface WifiPortalLog {
  id?: string;
  timestamp: any;
  status: 'success' | 'failure' | 'revoked';
  identifier?: string;
  clientMac?: string;
  apMac?: string;
  gatewayMac?: string;
  ssid?: string;
  authorizeHours?: number;
  speedLimitKbps?: number;
  memberId?: string;
  memberName?: string;
  passType?: string;
  reason?: string;
  message?: string;
}

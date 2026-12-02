import React, { useState, useEffect, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  TouchableOpacity,
  Modal,
  TextInput,
  ActivityIndicator,
  Alert,
  RefreshControl,
  Image,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
  Linking,
  Switch,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import {
  Expense,
  Vendor,
  TransactionCategory,
  Owner,
  Staff,
  ReimbursementStatus,
  ExpensePaymentMethod,
} from '../../src/types';
import {
  recordExpense,
  updateExpense,
  deleteExpense,
  getExpensesForMonth,
  getOwners,
  getStaffList,
  settleReimbursement,
} from '../../src/services/expenses';
import { getVendors } from '../../src/services/vendors';
import { getBusinessProfile } from '../../src/services/business';
import { formatCurrency, formatDate } from '../../src/utils/format';
import { generateAndShareMonthlyExpensePdf } from '../../src/utils/expense-report';
import { format, subMonths, addMonths } from 'date-fns';
import { useSite } from '../../src/context/site-context';
import { ReceiptScannerModal } from '../../src/components/receipt-scanner-modal';
import { VendorPickerModal } from '../../src/components/vendor-picker-modal';
import { VendorFormModal, VENDOR_EXPENSE_CATEGORIES } from '../../src/components/vendor-form-modal';
import { VendorsDirectoryModal } from '../../src/components/vendors-directory-modal';
import { FormattedCurrency } from '../../src/components/formatted-currency';
import { DatePickerField } from '../../src/components/date-picker-field';
import { useToast } from '../../src/context/toast-context';
import { Colors } from '../../src/theme';

type QuickFilterType = 'all' | 'pending' | 'missing_receipt' | 'company';

export default function ExpensesScreen() {
  const { db, storage, currentSite } = useSite();
  const { showToast } = useToast();

  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [exportingReport, setExportingReport] = useState(false);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [quickFilter, setQuickFilter] = useState<QuickFilterType>('all');

  // Expense Form Modal State
  const [modalVisible, setModalVisible] = useState(false);
  const [scannerVisible, setScannerVisible] = useState(false);
  const [amount, setAmount] = useState('');
  const [vendor, setVendor] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState<TransactionCategory>('Office Supplies');
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [paymentAccount, setPaymentAccount] = useState<'Cash Box' | 'Bank Account' | 'Owner'>('Cash Box');
  const [paymentMethod, setPaymentMethod] = useState<ExpensePaymentMethod>('Cash');
  const [isRecurring, setIsRecurring] = useState(false);
  const [receiptUri, setReceiptUri] = useState<string | null>(null);
  const [receiptPreviewUri, setReceiptPreviewUri] = useState<string | null>(null);
  const [existingReceiptUrl, setExistingReceiptUrl] = useState<string | null>(null);
  const [clearReceipt, setClearReceipt] = useState(false);
  const [receiptPageCount, setReceiptPageCount] = useState<number>(1);
  const [submitting, setSubmitting] = useState(false);

  // Vendor Modals State
  const [vendorPickerVisible, setVendorPickerVisible] = useState(false);
  const [vendorFormVisible, setVendorFormVisible] = useState(false);
  const [editingVendorInForm, setEditingVendorInForm] = useState<Vendor | null>(null);
  const [vendorInitialName, setVendorInitialName] = useState('');
  const [returnToExpenseFormAfterVendor, setReturnToExpenseFormAfterVendor] = useState(false);
  const [vendorsDirectoryVisible, setVendorsDirectoryVisible] = useState(false);

  // Month navigation
  const [currentMonth, setCurrentMonth] = useState(new Date());

  // Owners & staff (for Paid By / reimbursement)
  const [owners, setOwners] = useState<Owner[]>([]);
  const [staffList, setStaffList] = useState<Staff[]>([]);

  // Extra form fields
  const [paidByType, setPaidByType] = useState<'company' | 'owner' | 'staff'>('company');
  const [payerId, setPayerId] = useState('');
  const [reimbursementTreatment, setReimbursementTreatment] = useState<ReimbursementStatus>('pending');
  const [tvaAmount, setTvaAmount] = useState('');
  const [expenseDate, setExpenseDate] = useState(format(new Date(), 'yyyy-MM-dd'));

  // Settle reimbursement modal
  const [reimbursingExpense, setReimbursingExpense] = useState<Expense | null>(null);
  const [reimburseSource, setReimburseSource] = useState<'Cash Box' | 'Bank Account' | 'Owner'>('Cash Box');
  const [reimbursingOwnerId, setReimbursingOwnerId] = useState('');
  const [reimburseDate, setReimburseDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [settling, setSettling] = useState(false);

  // Expanded detail card
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const loadVendors = useCallback(async () => {
    const list = await getVendors(db);
    setVendors(list);
  }, [db]);

  const fetchExpenses = useCallback(async () => {
    try {
      const data = await getExpensesForMonth(currentMonth, db);
      setExpenses(data);
    } catch (err) {
      console.error('Failed to load expenses:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [db, currentMonth]);

  useEffect(() => {
    setLoading(true);
    fetchExpenses();
  }, [currentSite, fetchExpenses]);

  useEffect(() => {
    getOwners(db).then(setOwners);
    getStaffList(db).then(setStaffList);
    loadVendors();
  }, [db, currentSite, loadVendors]);

  // Matched vendor details for the currently selected vendor in the form
  const matchedVendor = useMemo(() => {
    if (vendorId) {
      const byId = vendors.find((v) => v.id === vendorId);
      if (byId) return byId;
    }
    if (vendor.trim()) {
      const lower = vendor.trim().toLowerCase();
      return vendors.find((v) => (v.name || '').trim().toLowerCase() === lower) || null;
    }
    return null;
  }, [vendors, vendorId, vendor]);

  // Filtered expenses by search + quick filter
  const filteredExpenses = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    return expenses.filter((e) => {
      if (quickFilter === 'pending' && e.reimbursementStatus !== 'pending') return false;
      if (quickFilter === 'missing_receipt' && e.receiptUrl) return false;
      if (
        quickFilter === 'company' &&
        (e.paidByType === 'owner' || e.paidByType === 'staff' || e.paymentAccount === 'Owner')
      ) {
        return false;
      }

      if (!term) return true;
      return (
        (e.vendor || '').toLowerCase().includes(term) ||
        (e.description || '').toLowerCase().includes(term) ||
        (e.category || '').toLowerCase().includes(term) ||
        (e.payerName || '').toLowerCase().includes(term) ||
        (e.notes || '').toLowerCase().includes(term)
      );
    });
  }, [expenses, searchQuery, quickFilter]);

  const monthStats = useMemo(() => {
    return expenses.reduce(
      (acc, e) => ({
        total: acc.total + (Number(e.amount) || 0),
        tvaTotal: acc.tvaTotal + (Number(e.tvaAmount) || 0),
        count: acc.count + 1,
        withReceipt: acc.withReceipt + (e.receiptUrl ? 1 : 0),
        pending: acc.pending + (e.reimbursementStatus === 'pending' ? Number(e.amount) || 0 : 0),
        pendingCount: acc.pendingCount + (e.reimbursementStatus === 'pending' ? 1 : 0),
      }),
      { total: 0, tvaTotal: 0, count: 0, withReceipt: 0, pending: 0, pendingCount: 0 }
    );
  }, [expenses]);

  const resetFormFields = () => {
    setEditingExpense(null);
    setAmount('');
    setVendor('');
    setVendorId('');
    setDescription('');
    setNotes('');
    setCategory('Office Supplies');
    setCategoryTouched(false);
    setPaymentAccount('Cash Box');
    setPaymentMethod('Cash');
    setPaidByType('company');
    setPayerId('');
    setReimbursementTreatment('pending');
    setTvaAmount('');
    setExpenseDate(format(new Date(), 'yyyy-MM-dd'));
    setIsRecurring(false);
    setReceiptUri(null);
    setReceiptPreviewUri(null);
    setExistingReceiptUrl(null);
    setClearReceipt(false);
    setReceiptPageCount(1);
  };

  const openAddExpenseModal = (presetVendor?: Vendor) => {
    resetFormFields();
    if (presetVendor) {
      setVendor(presetVendor.name);
      setVendorId(presetVendor.id);
      if (presetVendor.defaultCategory) {
        setCategory(presetVendor.defaultCategory);
      }
    }
    setModalVisible(true);
  };

  const handleEditExpense = (expense: Expense) => {
    setEditingExpense(expense);
    setAmount(String(expense.amount || ''));
    setVendor(expense.vendor || '');
    setVendorId(expense.vendorId || '');
    setDescription(expense.description || '');
    setNotes(expense.notes || '');
    setCategory(expense.category as TransactionCategory);
    setCategoryTouched(true);
    const acc =
      expense.paymentAccount === 'Bank Account'
        ? 'Bank Account'
        : expense.paymentAccount === 'Owner'
        ? 'Owner'
        : 'Cash Box';
    setPaymentAccount(acc);
    setPaymentMethod(expense.paymentMethod || (acc === 'Cash Box' ? 'Cash' : acc === 'Bank Account' ? 'Bank Transfer' : 'Other'));
    setPaidByType(expense.paidByType || (expense.paymentAccount === 'Owner' ? 'owner' : 'company'));
    setPayerId(expense.payerId || '');
    setReimbursementTreatment(expense.reimbursementStatus === 'equity' ? 'equity' : 'pending');
    setTvaAmount(expense.tvaAmount ? String(expense.tvaAmount) : '');
    setIsRecurring(!!expense.isRecurring);
    setExpenseDate(
      typeof expense.date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(expense.date)
        ? expense.date.slice(0, 10)
        : format(new Date(), 'yyyy-MM-dd')
    );
    setReceiptUri(null);
    setReceiptPreviewUri(null);
    setExistingReceiptUrl(expense.receiptUrl || null);
    setClearReceipt(false);
    setReceiptPageCount(1);
    setModalVisible(true);
  };

  const handleCloneExpense = (expense: Expense) => {
    setEditingExpense(null);
    setAmount(String(expense.amount || ''));
    setVendor(expense.vendor || '');
    setVendorId(expense.vendorId || '');
    setDescription(expense.description || '');
    setNotes(expense.notes || '');
    setCategory(expense.category as TransactionCategory);
    setCategoryTouched(true);
    const acc =
      expense.paymentAccount === 'Bank Account'
        ? 'Bank Account'
        : expense.paymentAccount === 'Owner'
        ? 'Owner'
        : 'Cash Box';
    setPaymentAccount(acc);
    setPaymentMethod(expense.paymentMethod || (acc === 'Cash Box' ? 'Cash' : acc === 'Bank Account' ? 'Bank Transfer' : 'Other'));
    setPaidByType(expense.paidByType || (expense.paymentAccount === 'Owner' ? 'owner' : 'company'));
    setPayerId(expense.payerId || '');
    setReimbursementTreatment(expense.reimbursementStatus === 'equity' ? 'equity' : 'pending');
    setTvaAmount(expense.tvaAmount ? String(expense.tvaAmount) : '');
    setIsRecurring(false);
    setExpenseDate(format(new Date(), 'yyyy-MM-dd'));
    setReceiptUri(null);
    setReceiptPreviewUri(null);
    setExistingReceiptUrl(null);
    setClearReceipt(false);
    setReceiptPageCount(1);
    setModalVisible(true);
    showToast('Expense cloned — review & save', 'info');
  };

  const handleDeleteExpense = (expense: Expense) => {
    Alert.alert(
      'Delete Expense',
      `Delete "${expense.vendor || expense.description}" (${formatCurrency(expense.amount)})? This will also remove its linked ledger transaction.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteExpense(expense, db, storage);
              setExpandedId(null);
              showToast('Expense deleted');
              fetchExpenses();
            } catch (err: any) {
              Alert.alert('Error', err.message || 'Could not delete expense');
            }
          },
        },
      ]
    );
  };

  const handleExportMonthlyReport = async () => {
    if (expenses.length === 0) {
      showToast('No expenses to export for this month', 'info');
      return;
    }
    setExportingReport(true);
    try {
      const profile = await getBusinessProfile(db, currentSite.name);
      await generateAndShareMonthlyExpensePdf(expenses, currentMonth, profile);
    } catch (err: any) {
      Alert.alert('Export Error', err.message || 'Could not export expense report PDF.');
    } finally {
      setExportingReport(false);
    }
  };

  const openReimburseModal = (expense: Expense) => {
    setReimbursingExpense(expense);
    setReimburseSource('Cash Box');
    setReimburseDate(format(new Date(), 'yyyy-MM-dd'));
    setReimbursingOwnerId(owners.length > 0 ? owners[0].id : '');
  };

  const handleConfirmReimburse = async () => {
    if (!reimbursingExpense) return;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(reimburseDate)) {
      Alert.alert('Invalid Date', 'Please use the format YYYY-MM-DD.');
      return;
    }
    setSettling(true);
    try {
      const owner = owners.find((o) => o.id === reimbursingOwnerId);
      await settleReimbursement(
        {
          expense: reimbursingExpense,
          source: reimburseSource,
          ownerId: reimburseSource === 'Owner' ? reimbursingOwnerId : undefined,
          ownerName: reimburseSource === 'Owner' ? owner?.name || 'Owner' : undefined,
          settlementDate: reimburseDate,
        },
        db
      );
      showToast(`Reimbursed ${formatCurrency(reimbursingExpense.amount)} via ${reimburseSource}`);
      setReimbursingExpense(null);
      fetchExpenses();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Could not record reimbursement');
    } finally {
      setSettling(false);
    }
  };

  const onRefresh = () => {
    setRefreshing(true);
    Promise.all([fetchExpenses(), loadVendors()]);
  };

  // Smooth modal transitions so iOS/Android never locks overlapping Modals
  const handleOpenVendorPicker = () => {
    Keyboard.dismiss();
    setReturnToExpenseFormAfterVendor(true);
    setModalVisible(false);
    setTimeout(() => setVendorPickerVisible(true), 120);
  };

  const handleCloseVendorPicker = () => {
    setVendorPickerVisible(false);
    if (returnToExpenseFormAfterVendor) {
      setTimeout(() => setModalVisible(true), 120);
    }
  };

  const handleSelectVendorFromPicker = (selectedName: string, selectedId?: string, vendorObj?: Vendor) => {
    setVendor(selectedName);
    setVendorId(selectedId || '');
    if (vendorObj?.defaultCategory && !categoryTouched) {
      setCategory(vendorObj.defaultCategory);
    }
    setVendorPickerVisible(false);
    setTimeout(() => setModalVisible(true), 120);
  };

  const handleRequestAddVendorFromPicker = (prefillName = '') => {
    setVendorPickerVisible(false);
    setEditingVendorInForm(null);
    setVendorInitialName(prefillName);
    setReturnToExpenseFormAfterVendor(true);
    setTimeout(() => setVendorFormVisible(true), 120);
  };

  const handleRequestEditVendor = (targetVendor: Vendor, fromExpenseForm: boolean) => {
    if (fromExpenseForm) {
      setModalVisible(false);
    } else {
      setVendorPickerVisible(false);
    }
    setEditingVendorInForm(targetVendor);
    setVendorInitialName('');
    setReturnToExpenseFormAfterVendor(true);
    setTimeout(() => setVendorFormVisible(true), 120);
  };

  const handleVendorSavedFromForm = (saved: Vendor) => {
    loadVendors();
    setVendor(saved.name);
    setVendorId(saved.id);
    if (saved.defaultCategory && !categoryTouched) {
      setCategory(saved.defaultCategory);
    }
  };

  const handleCloseVendorForm = () => {
    setVendorFormVisible(false);
    if (returnToExpenseFormAfterVendor) {
      setTimeout(() => setModalVisible(true), 120);
    }
  };

  const handleOpenScanner = () => {
    Keyboard.dismiss();
    setModalVisible(false);
    setTimeout(() => {
      setScannerVisible(true);
    }, 120);
  };

  const handleCloseScanner = () => {
    setScannerVisible(false);
    setTimeout(() => {
      setModalVisible(true);
    }, 120);
  };

  const handleScanComplete = (pdfUri: string, pageCount: number, previewUri: string) => {
    setReceiptUri(pdfUri);
    setReceiptPageCount(pageCount);
    setReceiptPreviewUri(previewUri);
    setClearReceipt(false);
    setScannerVisible(false);
    setTimeout(() => {
      setModalVisible(true);
    }, 120);
  };

  const handleTakePhoto = async () => {
    Keyboard.dismiss();
    await new Promise((resolve) => setTimeout(resolve, 200));
    try {
      let perm = await ImagePicker.getCameraPermissionsAsync();
      if (!perm.granted) {
        perm = await ImagePicker.requestCameraPermissionsAsync();
      }
      if (!perm.granted) {
        Alert.alert(
          'Camera Permission Denied',
          'Camera access is required to photograph receipts. Please enable camera access in your device settings or use the Gallery option.'
        );
        return;
      }

      let timer: any = null;
      if (Platform.OS === 'android') {
        timer = setTimeout(() => {
          Linking.openURL('englishcenterpos://').catch(() => {});
        }, 350);
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.8,
      });

      if (timer) clearTimeout(timer);

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const uri = result.assets[0].uri;
        setReceiptUri(uri);
        setReceiptPreviewUri(uri);
        setClearReceipt(false);
        setReceiptPageCount(1);
      }
    } catch (err: any) {
      console.error('Camera launch failed:', err);
      Alert.alert(
        'Camera Error',
        `Could not open camera (${err.message || 'Device camera unavailable'}). You can pick the receipt from your Gallery instead.`
      );
    }
  };

  const handlePickGallery = async () => {
    Keyboard.dismiss();
    await new Promise((resolve) => setTimeout(resolve, 150));
    try {
      let perm = await ImagePicker.getMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      }
      if (!perm.granted) {
        Alert.alert(
          'Photo Library Permission Denied',
          'Photo access is required to select receipts. Please enable access in your device settings.'
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsEditing: false,
        quality: 0.8,
      });

      if (!result.canceled && result.assets && result.assets.length > 0) {
        const uri = result.assets[0].uri;
        setReceiptUri(uri);
        setReceiptPreviewUri(uri);
        setClearReceipt(false);
        setReceiptPageCount(1);
      }
    } catch (err: any) {
      console.error('Gallery pick failed:', err);
      Alert.alert('Gallery Error', `Could not open photo library: ${err.message || 'Unknown error'}`);
    }
  };

  const handleClearReceipt = () => {
    if (receiptUri) {
      setReceiptUri(null);
      setReceiptPreviewUri(null);
      setReceiptPageCount(1);
    } else if (existingReceiptUrl) {
      setExistingReceiptUrl(null);
      setClearReceipt(true);
    }
  };

  const handleSubmitExpense = async () => {
    const parsedAmount = parseFloat(amount);
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid expense amount.');
      return;
    }

    if (!vendor.trim()) {
      Alert.alert('Vendor Required', 'Please select or enter a vendor / payee.');
      return;
    }

    setSubmitting(true);
    try {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(expenseDate)) {
        Alert.alert('Invalid Date', 'Please use the format YYYY-MM-DD.');
        setSubmitting(false);
        return;
      }

      let payerName = '';
      if (paidByType === 'owner') {
        payerName = owners.find((o) => o.id === payerId)?.name || 'Owner';
      } else if (paidByType === 'staff') {
        payerName = staffList.find((s) => s.id === payerId)?.name || 'Staff';
      }

      const effectiveAccount = paidByType === 'company' ? paymentAccount : 'Owner';
      const parsedTva = parseFloat(tvaAmount);
      const effectiveMethod: ExpensePaymentMethod =
        paymentMethod ||
        (effectiveAccount === 'Cash Box' ? 'Cash' : effectiveAccount === 'Bank Account' ? 'Bank Transfer' : 'Other');

      const nextReimbStatus =
        paidByType === 'owner'
          ? reimbursementTreatment
          : paidByType === 'staff'
          ? 'pending'
          : 'not_applicable';

      let result;
      if (editingExpense && editingExpense.id) {
        result = await updateExpense(
          editingExpense.id,
          editingExpense,
          {
            amount: parsedAmount,
            tvaAmount: isNaN(parsedTva) ? 0 : parsedTva,
            vendor: vendor.trim(),
            vendorId: vendorId || '',
            description: description.trim() || category,
            notes: notes.trim(),
            category,
            paymentAccount: effectiveAccount,
            paymentMethod: effectiveMethod,
            paidByType,
            payerId: paidByType === 'company' ? '' : payerId,
            payerName,
            reimbursementStatus:
              editingExpense.reimbursementStatus === 'reimbursed' && paidByType !== 'company'
                ? 'reimbursed'
                : nextReimbStatus,
            date: expenseDate,
            isRecurring,
            receiptUri: receiptUri || undefined,
            clearReceipt,
          },
          db,
          storage
        );
        showToast(
          result.receiptUploadFailed ? 'Expense updated, but receipt upload failed' : 'Expense updated',
          result.receiptUploadFailed ? 'error' : 'success'
        );
      } else {
        result = await recordExpense(
          {
            amount: parsedAmount,
            tvaAmount: isNaN(parsedTva) ? 0 : parsedTva,
            vendor: vendor.trim(),
            vendorId: vendorId || '',
            description: description.trim() || category,
            notes: notes.trim(),
            category,
            paymentAccount: effectiveAccount,
            paymentMethod: effectiveMethod,
            paidByType,
            payerId: paidByType === 'company' ? '' : payerId,
            payerName,
            reimbursementStatus: nextReimbStatus,
            date: expenseDate,
            isRecurring,
            receiptUri: receiptUri || undefined,
          },
          db,
          storage
        );
        if (result.receiptUploadFailed) {
          Alert.alert(
            'Receipt Upload Failed',
            'The expense entry was saved, but the receipt file failed to upload. Please edit the expense to re-attach the receipt.'
          );
        } else {
          showToast('Expense saved');
        }
      }

      resetFormFields();
      setModalVisible(false);
      fetchExpenses();
    } catch (err: any) {
      console.error('Expense save failed:', err);
      Alert.alert('Error', err.message || 'Could not record expense');
    } finally {
      setSubmitting(false);
    }
  };

  const renderPayerBadge = (item: Expense) => {
    const status = item.reimbursementStatus;
    const payer = item.payerName || 'Owner';
    if (status === 'pending') {
      return (
        <View style={[styles.payerBadge, styles.badgePending]}>
          <Text style={[styles.payerBadgeText, { color: Colors.statusOwedText }]}>👤 {payer} (Owed)</Text>
        </View>
      );
    }
    if (status === 'reimbursed') {
      return (
        <View style={[styles.payerBadge, styles.badgeReimbursed]}>
          <Text style={[styles.payerBadgeText, { color: Colors.statusPaidText }]}>
            ✓ {payer} (Reimbursed via {item.reimbursementSource || 'Payout'})
          </Text>
        </View>
      );
    }
    if (status === 'equity') {
      return (
        <View style={[styles.payerBadge, styles.badgeEquity]}>
          <Text style={[styles.payerBadgeText, { color: Colors.statusEquityText }]}>💼 {payer} (Equity)</Text>
        </View>
      );
    }
    if (!item.paidByType && item.paymentAccount === 'Owner' && !status) {
      return (
        <View style={[styles.payerBadge, styles.badgePending]}>
          <Text style={[styles.payerBadgeText, { color: Colors.statusOwedText }]}>👤 Owner (Personal)</Text>
        </View>
      );
    }
    return (
      <View style={[styles.payerBadge, styles.badgeCompany]}>
        <Text style={[styles.payerBadgeText, { color: Colors.statusDraftText }]}>
          🏢 {item.paymentAccount || 'Cash Box'}
        </Text>
      </View>
    );
  };

  const renderExpenseItem = ({ item }: { item: Expense }) => {
    const isPdf = item.receiptUrl?.toLowerCase().includes('.pdf');
    const isPending = item.reimbursementStatus === 'pending';
    const isReimbursed = item.reimbursementStatus === 'reimbursed';
    const isExpanded = expandedId === item.id;

    return (
      <TouchableOpacity
        activeOpacity={0.85}
        style={[styles.expenseCard, isPending && styles.expenseCardPending]}
        onPress={() => setExpandedId(isExpanded ? null : item.id || null)}
      >
        <View style={styles.cardTop}>
          <View style={styles.leftInfo}>
            <Text style={styles.vendorText}>{item.vendor || 'General Vendor'}</Text>
            <Text style={styles.descText}>{item.description || item.category}</Text>
          </View>
          <View style={{ alignItems: 'flex-end' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text style={styles.minusPrefix}>-</Text>
              <FormattedCurrency
                amount={item.amount}
                integerStyle={{ color: Colors.statusDangerText, fontSize: 16 }}
                fractionStyle={{ color: Colors.statusDangerText, fontSize: 12 }}
              />
            </View>
            <Text style={styles.tvaText}>TVA {formatCurrency(item.tvaAmount || 0)}</Text>
          </View>
        </View>

        <View style={styles.badgeRow}>{renderPayerBadge(item)}</View>

        {item.linkedAssetNames && item.linkedAssetNames.length > 0 && (
          <View style={styles.assetRow}>
            {item.linkedAssetNames.map((name, idx) => (
              <View key={idx} style={styles.assetBadge}>
                <Ionicons name="link" size={10} color={Colors.primary} />
                <Text style={styles.assetBadgeText}>{name}</Text>
              </View>
            ))}
          </View>
        )}

        {isExpanded && (
          <View style={styles.detailBox}>
            {(item.paidByType === 'owner' || item.paidByType === 'staff') && (
              <Text style={styles.detailLine}>
                Paid by:{' '}
                <Text style={styles.detailValue}>
                  {item.payerName || '—'} ({item.paidByType === 'owner' ? 'Owner / Partner' : 'Staff'})
                </Text>
              </Text>
            )}
            {item.reimbursementStatus && item.reimbursementStatus !== 'not_applicable' && (
              <Text style={styles.detailLine}>
                Reimbursement:{' '}
                <Text style={styles.detailValue}>
                  {item.reimbursementStatus === 'pending'
                    ? 'Pending (owed)'
                    : item.reimbursementStatus === 'reimbursed'
                    ? 'Reimbursed'
                    : 'Capital / Equity Contribution'}
                </Text>
              </Text>
            )}
            {isReimbursed && (
              <>
                <Text style={styles.detailLine}>
                  Settled on: <Text style={styles.detailValue}>{formatDate(item.reimbursementDate)}</Text>
                </Text>
                <Text style={styles.detailLine}>
                  Payout source: <Text style={styles.detailValue}>{item.reimbursementSource || '—'}</Text>
                </Text>
                {item.reimbursementSource === 'Owner' && (
                  <Text style={styles.detailLine}>
                    Reimbursed personally by:{' '}
                    <Text style={styles.detailValue}>{item.reimbursedByOwnerName || 'Owner'}</Text>
                  </Text>
                )}
              </>
            )}
            <Text style={styles.detailLine}>
              Payment method: <Text style={styles.detailValue}>{item.paymentMethod || '—'}</Text>
            </Text>
            {item.isRecurring && (
              <Text style={styles.detailLine}>
                Recurring: <Text style={styles.detailValue}>Yes</Text>
              </Text>
            )}
            {!!item.notes && (
              <Text style={styles.detailLine}>
                Notes: <Text style={styles.detailValue}>{item.notes}</Text>
              </Text>
            )}
            <View style={styles.expandedActionRow}>
              <TouchableOpacity style={styles.cardActionBtn} onPress={() => handleEditExpense(item)}>
                <Ionicons name="create-outline" size={15} color={Colors.primary} />
                <Text style={styles.cardActionBtnText}>Edit</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.cardActionBtn} onPress={() => handleCloneExpense(item)}>
                <Ionicons name="copy-outline" size={15} color={Colors.textSecondary} />
                <Text style={[styles.cardActionBtnText, { color: Colors.textSecondary }]}>Clone</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.cardActionBtn, styles.cardDeleteBtn]}
                onPress={() => handleDeleteExpense(item)}
              >
                <Ionicons name="trash-outline" size={15} color={Colors.statusDangerText} />
                <Text style={[styles.cardActionBtnText, { color: Colors.statusDangerText }]}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        <View style={styles.cardBottom}>
          <View style={styles.categoryBadge}>
            <Text style={styles.categoryText}>{item.category}</Text>
          </View>

          <View style={styles.bottomRight}>
            {isPending && (
              <TouchableOpacity style={styles.reimburseBtn} onPress={() => openReimburseModal(item)}>
                <Ionicons name="cash-outline" size={13} color={Colors.statusOwedText} />
                <Text style={styles.reimburseBtnText}>Reimburse</Text>
              </TouchableOpacity>
            )}
            {item.receiptUrl && (
              <TouchableOpacity
                style={styles.receiptTag}
                onPress={() => item.receiptUrl && Linking.openURL(item.receiptUrl)}
              >
                <Ionicons
                  name={isPdf ? 'document-text' : 'document-attach'}
                  size={13}
                  color={Colors.statusPaidText}
                />
                <Text style={styles.receiptTagText}>{isPdf ? 'PDF' : 'Receipt'}</Text>
              </TouchableOpacity>
            )}
            <Text style={styles.dateText}>{formatDate(item.date)}</Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const hasActiveReceipt = !!(receiptUri || (existingReceiptUrl && !clearReceipt));

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <View style={{ flex: 1, marginRight: 8 }}>
          <Text style={styles.screenHeading}>Expenses Log</Text>
          <Text style={styles.screenSub}>Operational spending & vendors</Text>
        </View>
        <View style={styles.topActionGroup}>
          <TouchableOpacity
            style={styles.topIconBtn}
            onPress={() => setVendorsDirectoryVisible(true)}
            accessibilityLabel="Open Vendors Directory"
          >
            <Ionicons name="storefront-outline" size={17} color={Colors.primary} />
            <Text style={styles.topIconBtnText}>Vendors</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.exportIconBtn}
            onPress={handleExportMonthlyReport}
            disabled={exportingReport}
            accessibilityLabel="Export Monthly Expense Report PDF"
          >
            {exportingReport ? (
              <ActivityIndicator size="small" color={Colors.textPrimary} />
            ) : (
              <Ionicons name="share-outline" size={18} color={Colors.textPrimary} />
            )}
          </TouchableOpacity>

          <TouchableOpacity style={styles.addExpenseBtn} onPress={() => openAddExpenseModal()}>
            <Ionicons name="add" size={18} color="#ffffff" />
            <Text style={styles.addExpenseBtnText}>Add</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Month Navigator */}
      <View style={styles.monthNav}>
        <TouchableOpacity style={styles.monthArrow} onPress={() => setCurrentMonth(subMonths(currentMonth, 1))}>
          <Ionicons name="chevron-back" size={18} color={Colors.textPrimary} />
        </TouchableOpacity>
        <Text style={styles.monthLabel}>{format(currentMonth, 'MMMM yyyy')}</Text>
        <TouchableOpacity style={styles.monthArrow} onPress={() => setCurrentMonth(addMonths(currentMonth, 1))}>
          <Ionicons name="chevron-forward" size={18} color={Colors.textPrimary} />
        </TouchableOpacity>
      </View>

      {/* Summary Stats */}
      <View style={styles.statsContainer}>
        <View style={styles.statsRowTwoCol}>
          <View style={[styles.statCardHalf, { flex: 1.3 }]}>
            <Text style={styles.statLabel}>MONTHLY SPEND (TTC)</Text>
            <View style={{ marginTop: 4 }}>
              <FormattedCurrency
                amount={monthStats.total}
                integerStyle={{ fontSize: 19, fontWeight: '800' }}
                fractionStyle={{ fontSize: 12 }}
              />
            </View>
          </View>
          <View style={[styles.statCardHalf, { flex: 0.9 }]}>
            <Text style={styles.statLabel}>TOTAL TVA</Text>
            <View style={{ marginTop: 4 }}>
              <FormattedCurrency
                amount={monthStats.tvaTotal}
                integerStyle={{ fontSize: 16, fontWeight: '800', color: Colors.primary }}
                fractionStyle={{ fontSize: 11, color: Colors.primary }}
              />
            </View>
          </View>
        </View>

        <View style={styles.statsRowTwoCol}>
          <TouchableOpacity
            style={styles.statCardHalf}
            activeOpacity={0.8}
            onPress={() =>
              setQuickFilter((prev) => (prev === 'missing_receipt' ? 'all' : 'missing_receipt'))
            }
          >
            <Text style={styles.statLabel}>RECEIPTS ATTACHED</Text>
            <Text style={styles.statCountValue}>
              {monthStats.withReceipt} / {monthStats.count}{' '}
              <Text style={{ fontSize: 11, color: Colors.textSecondary, fontWeight: '600' }}>
                {monthStats.count - monthStats.withReceipt > 0
                  ? `(${monthStats.count - monthStats.withReceipt} missing)`
                  : '✓ complete'}
              </Text>
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.statCardHalf, styles.statCardPending]}
            activeOpacity={0.8}
            onPress={() => setQuickFilter((prev) => (prev === 'pending' ? 'all' : 'pending'))}
          >
            <Text style={[styles.statLabel, { color: Colors.statusOwedText }]}>
              PENDING REIMB. ({monthStats.pendingCount})
            </Text>
            <View style={{ marginTop: 4 }}>
              <FormattedCurrency
                amount={monthStats.pending}
                integerStyle={{ color: Colors.statusOwedText, fontSize: 15 }}
                fractionStyle={{ color: Colors.statusOwedText, fontSize: 11 }}
              />
            </View>
          </TouchableOpacity>
        </View>
      </View>

      {/* Search & Quick Filter Pills */}
      <View style={styles.filterToolbar}>
        <View style={styles.searchBar}>
          <Ionicons name="search" size={16} color={Colors.textSecondary} style={{ marginRight: 8 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Filter by vendor, description, category..."
            placeholderTextColor={Colors.textSecondary}
            value={searchQuery}
            onChangeText={setSearchQuery}
          />
          {searchQuery.length > 0 && (
            <TouchableOpacity onPress={() => setSearchQuery('')}>
              <Ionicons name="close-circle" size={16} color={Colors.textSecondary} />
            </TouchableOpacity>
          )}
        </View>

        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.quickFilterScroll}>
          {(
            [
              { key: 'all', label: `All (${expenses.length})` },
              { key: 'pending', label: `Pending Reimb. (${monthStats.pendingCount})` },
              {
                key: 'missing_receipt',
                label: `No Receipt (${Math.max(0, expenses.length - monthStats.withReceipt)})`,
              },
              { key: 'company', label: 'Company Paid' },
            ] as { key: QuickFilterType; label: string }[]
          ).map((f) => {
            const active = quickFilter === f.key;
            return (
              <TouchableOpacity
                key={f.key}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setQuickFilter(f.key)}
              >
                <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>{f.label}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* Expenses List */}
      {loading && !refreshing ? (
        <View style={styles.loaderCenter}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loaderText}>Loading expenses...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredExpenses}
          keyExtractor={(item) => item.id || Math.random().toString()}
          renderItem={renderExpenseItem}
          contentContainerStyle={styles.listContent}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={Colors.primary} />}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="receipt-outline" size={48} color={Colors.borderMuted} />
              <Text style={styles.emptyTitle}>
                {searchQuery || quickFilter !== 'all'
                  ? 'No Matching Expenses'
                  : `No Expenses for ${format(currentMonth, 'MMMM yyyy')}`}
              </Text>
              <Text style={styles.emptySub}>
                {searchQuery || quickFilter !== 'all'
                  ? 'Try clearing your search or status filter.'
                  : 'Tap "+ Add" to log your first business expense or receipt.'}
              </Text>
            </View>
          }
        />
      )}

      {/* Add / Edit Business Expense Modal */}
      <Modal
        visible={modalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => !submitting && setModalVisible(false)}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  {editingExpense ? 'Edit Business Expense' : 'Add Business Expense'}
                </Text>
                <TouchableOpacity onPress={() => setModalVisible(false)} disabled={submitting}>
                  <Ionicons name="close-circle" size={26} color={Colors.textSecondary} />
                </TouchableOpacity>
              </View>

              <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
                {/* Amount */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Expense Amount (TND TTC) *</Text>
                  <TextInput
                    style={[styles.input, styles.amountInput]}
                    placeholder="0.000"
                    placeholderTextColor={Colors.textSecondary}
                    keyboardType="decimal-pad"
                    value={amount}
                    onChangeText={setAmount}
                  />
                </View>

                {/* Searchable Vendor Selector */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Vendor / Payee *</Text>
                  <TouchableOpacity
                    style={styles.vendorSelectorBtn}
                    onPress={handleOpenVendorPicker}
                    activeOpacity={0.8}
                  >
                    <Ionicons name="business-outline" size={18} color={Colors.textSecondary} />
                    <Text
                      style={[
                        styles.vendorSelectorText,
                        !vendor && { color: Colors.textSecondary, fontWeight: '500' },
                      ]}
                      numberOfLines={1}
                    >
                      {vendor || 'Pick, search, or add vendor...'}
                    </Text>
                    {vendor ? (
                      <TouchableOpacity
                        onPress={(e) => {
                          e.stopPropagation();
                          setVendor('');
                          setVendorId('');
                        }}
                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                      >
                        <Ionicons name="close-circle" size={18} color={Colors.textSecondary} />
                      </TouchableOpacity>
                    ) : null}
                    <Ionicons name="chevron-down" size={18} color={Colors.textSecondary} style={{ marginLeft: 4 }} />
                  </TouchableOpacity>

                  {matchedVendor && (
                    <View style={styles.vendorDetailCard}>
                      <View style={{ flex: 1, marginRight: 8 }}>
                        <Text style={styles.vendorDetailLine} numberOfLines={1}>
                          {[
                            matchedVendor.contactPerson ? `👤 ${matchedVendor.contactPerson}` : null,
                            matchedVendor.phone ? `📞 ${matchedVendor.phone}` : null,
                            matchedVendor.taxId ? `MF: ${matchedVendor.taxId}` : null,
                          ]
                            .filter(Boolean)
                            .join('  •  ') || 'Saved vendor in directory'}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                        {matchedVendor.phone && (
                          <TouchableOpacity onPress={() => Linking.openURL(`tel:${matchedVendor.phone}`)}>
                            <Ionicons name="call" size={15} color={Colors.statusPaidText} />
                          </TouchableOpacity>
                        )}
                        <TouchableOpacity
                          style={styles.vendorEditPill}
                          onPress={() => handleRequestEditVendor(matchedVendor, true)}
                        >
                          <Ionicons name="pencil" size={11} color={Colors.primary} />
                          <Text style={styles.vendorEditPillText}>Edit</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>

                {/* Description */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Description</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="e.g. Monthly internet bill, coffee beans"
                    placeholderTextColor={Colors.textSecondary}
                    value={description}
                    onChangeText={setDescription}
                  />
                </View>

                {/* Category Picker */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Expense Category</Text>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.catScroll}>
                    {VENDOR_EXPENSE_CATEGORIES.map((cat) => {
                      const isSelected = category === cat;
                      return (
                        <TouchableOpacity
                          key={cat}
                          style={[styles.catPill, isSelected && styles.catPillActive]}
                          onPress={() => {
                            setCategory(cat);
                            setCategoryTouched(true);
                          }}
                        >
                          <Text style={[styles.catPillText, isSelected && styles.catPillTextActive]}>{cat}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </ScrollView>
                </View>

                {/* Date & TVA */}
                <View style={styles.twoColRow}>
                  <View style={{ flex: 1.2, marginRight: 8 }}>
                    <DatePickerField label="Date" value={expenseDate} onChange={setExpenseDate} />
                  </View>
                  <View style={[styles.inputGroup, { flex: 0.8 }]}>
                    <Text style={styles.inputLabel}>TVA (TND)</Text>
                    <TextInput
                      style={styles.input}
                      placeholder="0.000"
                      placeholderTextColor={Colors.textSecondary}
                      keyboardType="decimal-pad"
                      value={tvaAmount}
                      onChangeText={setTvaAmount}
                    />
                  </View>
                </View>

                {/* Paid By */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Paid By</Text>
                  <View style={styles.accountPickerRow}>
                    {(
                      [
                        { key: 'company', label: '🏢 Company' },
                        { key: 'owner', label: '👤 Owner' },
                        { key: 'staff', label: '👥 Staff' },
                      ] as const
                    ).map((opt) => {
                      const isSelected = paidByType === opt.key;
                      return (
                        <TouchableOpacity
                          key={opt.key}
                          style={[styles.accPill, isSelected && styles.accPillActive]}
                          onPress={() => {
                            setPaidByType(opt.key);
                            if (opt.key === 'owner') {
                              setPayerId(owners[0]?.id || '');
                              setReimbursementTreatment('pending');
                            } else if (opt.key === 'staff') {
                              setPayerId(staffList[0]?.id || '');
                            } else {
                              setPayerId('');
                            }
                          }}
                        >
                          <Text style={[styles.accPillText, isSelected && styles.accPillTextActive]}>{opt.label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>

                {paidByType === 'company' && (
                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Account Source & Payment Method</Text>
                    <View style={styles.accountPickerRow}>
                      {(['Cash Box', 'Bank Account'] as const).map((acc) => {
                        const isSelected = paymentAccount === acc;
                        return (
                          <TouchableOpacity
                            key={acc}
                            style={[styles.accPill, { flex: 0.48 }, isSelected && styles.accPillActive]}
                            onPress={() => {
                              setPaymentAccount(acc);
                              setPaymentMethod(acc === 'Cash Box' ? 'Cash' : 'Bank Transfer');
                            }}
                          >
                            <Text style={[styles.accPillText, isSelected && styles.accPillTextActive]}>{acc}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>

                    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8 }}>
                      {(['Cash', 'Bank Transfer', 'Card', 'Check', 'Other'] as ExpensePaymentMethod[]).map((m) => {
                        const active = paymentMethod === m;
                        return (
                          <TouchableOpacity
                            key={m}
                            style={[styles.catPill, active && styles.catPillActive]}
                            onPress={() => setPaymentMethod(m)}
                          >
                            <Text style={[styles.catPillText, active && styles.catPillTextActive]}>{m}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}

                {paidByType === 'owner' && (
                  <View style={[styles.subPanel, styles.subPanelOwner]}>
                    <Text style={[styles.inputLabel, { color: Colors.statusOwedText }]}>Select Owner / Partner</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      {(owners.length > 0 ? owners : [{ id: 'owner_default', name: 'Owner (Default)' } as Owner]).map(
                        (o) => {
                          const isSelected = payerId === o.id || (!payerId && o.id === 'owner_default');
                          return (
                            <TouchableOpacity
                              key={o.id}
                              style={[styles.catPill, isSelected && styles.ownerPillActive]}
                              onPress={() => setPayerId(o.id)}
                            >
                              <Text style={[styles.catPillText, isSelected && styles.catPillTextActive]}>
                                {o.name}
                              </Text>
                            </TouchableOpacity>
                          );
                        }
                      )}
                    </ScrollView>

                    <Text style={[styles.inputLabel, { color: Colors.statusOwedText, marginTop: 12 }]}>
                      Reimbursement Treatment
                    </Text>
                    <View style={styles.accountPickerRow}>
                      {(
                        [
                          { key: 'pending', label: '🔄 Reimburse Me' },
                          { key: 'equity', label: '💼 Equity' },
                        ] as const
                      ).map((opt) => {
                        const isSelected = reimbursementTreatment === opt.key;
                        return (
                          <TouchableOpacity
                            key={opt.key}
                            style={[styles.accPill, { flex: 0.48 }, isSelected && styles.ownerPillActive]}
                            onPress={() => setReimbursementTreatment(opt.key)}
                          >
                            <Text style={[styles.accPillText, isSelected && styles.accPillTextActive]}>{opt.label}</Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                    <Text style={styles.subPanelHint}>
                      {reimbursementTreatment === 'pending'
                        ? 'Owed to the owner — appears in the reimbursement queue.'
                        : 'Recorded as a capital / equity contribution (not reimbursed).'}
                    </Text>
                  </View>
                )}

                {paidByType === 'staff' && (
                  <View style={[styles.subPanel, styles.subPanelStaff]}>
                    <Text style={[styles.inputLabel, { color: Colors.primary }]}>Select Staff Member</Text>
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                      {(staffList.length > 0 ? staffList : [{ id: 'staff_default', name: 'Staff Member' } as Staff]).map(
                        (s) => {
                          const isSelected = payerId === s.id || (!payerId && s.id === 'staff_default');
                          return (
                            <TouchableOpacity
                              key={s.id}
                              style={[styles.catPill, isSelected && styles.staffPillActive]}
                              onPress={() => setPayerId(s.id)}
                            >
                              <Text style={[styles.catPillText, isSelected && styles.catPillTextActive]}>
                                {s.name}
                              </Text>
                            </TouchableOpacity>
                          );
                        }
                      )}
                    </ScrollView>
                    <Text style={styles.subPanelHint}>
                      This will be flagged as Pending Reimbursement and will appear in the reimbursement queue.
                    </Text>
                  </View>
                )}

                {/* Notes & Recurring */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Notes (Optional)</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Invoice reference, internal memo..."
                    placeholderTextColor={Colors.textSecondary}
                    value={notes}
                    onChangeText={setNotes}
                  />
                </View>

                <View style={styles.recurringRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.inputLabel}>Recurring Expense</Text>
                    <Text style={{ fontSize: 11, color: Colors.textSecondary }}>
                      Flag monthly bills like rent, internet, utilities
                    </Text>
                  </View>
                  <Switch
                    value={isRecurring}
                    onValueChange={setIsRecurring}
                    trackColor={{ false: Colors.borderSubtle, true: Colors.primaryBorder }}
                    thumbColor={isRecurring ? Colors.primary : '#ffffff'}
                  />
                </View>

                {/* Receipt Image / PDF Capture */}
                <View style={styles.inputGroup}>
                  <Text style={styles.inputLabel}>Receipt Document / Scan (Optional)</Text>
                  {hasActiveReceipt ? (
                    <View style={styles.receiptPreviewContainer}>
                      {receiptPreviewUri ? (
                        <Image source={{ uri: receiptPreviewUri }} style={styles.receiptPreview} />
                      ) : existingReceiptUrl && !existingReceiptUrl.toLowerCase().includes('.pdf') ? (
                        <Image source={{ uri: existingReceiptUrl }} style={styles.receiptPreview} />
                      ) : (
                        <View style={[styles.receiptPreview, styles.receiptPdfPlaceholder]}>
                          <Ionicons name="document-text" size={28} color={Colors.primary} />
                        </View>
                      )}
                      <View style={styles.receiptMetaCol}>
                        <Text style={styles.receiptAttachedTitle}>
                          {receiptUri
                            ? receiptUri.toLowerCase().includes('.pdf')
                              ? '📄 Multi-Page PDF Ready'
                              : '📷 New Photo Ready'
                            : existingReceiptUrl?.toLowerCase().includes('.pdf')
                            ? '📄 Existing PDF Receipt'
                            : '📷 Existing Receipt Attached'}
                        </Text>
                        <Text style={styles.receiptAttachedSub}>
                          {receiptUri
                            ? receiptPageCount > 1
                              ? `${receiptPageCount} pages compiled`
                              : 'Will upload on save'
                            : 'Tap View to open'}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', gap: 6 }}>
                        {!receiptUri && existingReceiptUrl && (
                          <TouchableOpacity
                            style={styles.viewReceiptBtn}
                            onPress={() => Linking.openURL(existingReceiptUrl)}
                          >
                            <Ionicons name="open-outline" size={14} color={Colors.primary} />
                          </TouchableOpacity>
                        )}
                        <TouchableOpacity style={styles.removeImageBtn} onPress={handleClearReceipt}>
                          <Ionicons name="trash" size={15} color={Colors.statusDangerText} />
                          <Text style={styles.removeImageText}>Remove</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  ) : (
                    <View style={styles.receiptActionGroup}>
                      <TouchableOpacity style={styles.scanPrimaryBtn} onPress={handleOpenScanner}>
                        <View style={styles.scanPrimaryIconWrap}>
                          <Ionicons name="scan-outline" size={22} color="#ffffff" />
                        </View>
                        <View style={styles.scanPrimaryTextWrap}>
                          <Text style={styles.scanPrimaryTitle}>Scan Receipt (Multi-Page PDF)</Text>
                          <Text style={styles.scanPrimarySub}>Capture pages & compile into a single PDF</Text>
                        </View>
                        <Ionicons name="chevron-forward" size={18} color={Colors.textSecondary} />
                      </TouchableOpacity>

                      <View style={styles.receiptBtnRow}>
                        <TouchableOpacity style={styles.photoBtn} onPress={handleTakePhoto}>
                          <Ionicons name="camera-outline" size={18} color={Colors.primary} />
                          <Text style={styles.photoBtnText}>Single Snap</Text>
                        </TouchableOpacity>
                        <TouchableOpacity style={styles.photoBtn} onPress={handlePickGallery}>
                          <Ionicons name="images-outline" size={18} color={Colors.primary} />
                          <Text style={styles.photoBtnText}>Gallery</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  )}
                </View>

                {/* Submit */}
                <TouchableOpacity
                  style={[styles.submitBtn, submitting && styles.submitBtnDisabled]}
                  onPress={handleSubmitExpense}
                  disabled={submitting}
                >
                  {submitting ? (
                    <ActivityIndicator color="#ffffff" />
                  ) : (
                    <Text style={styles.submitBtnText}>
                      {editingExpense ? 'Update Expense' : 'Save & Log Expense'}
                    </Text>
                  )}
                </TouchableOpacity>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </TouchableWithoutFeedback>
      </Modal>

      {/* Settle Reimbursement Modal */}
      <Modal
        visible={!!reimbursingExpense}
        animationType="slide"
        transparent={true}
        onRequestClose={() => !settling && setReimbursingExpense(null)}
      >
        <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={styles.modalOverlay}>
            <View style={styles.modalContent}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Settle Reimbursement</Text>
                <TouchableOpacity onPress={() => setReimbursingExpense(null)} disabled={settling}>
                  <Ionicons name="close-circle" size={26} color={Colors.textSecondary} />
                </TouchableOpacity>
              </View>

              {reimbursingExpense && (
                <ScrollView showsVerticalScrollIndicator={false}>
                  <View style={styles.settleSummary}>
                    <View style={styles.settleRow}>
                      <Text style={styles.settleLabel}>Payee</Text>
                      <Text style={styles.settleValue}>{reimbursingExpense.payerName || 'Staff/Owner'}</Text>
                    </View>
                    <View style={styles.settleRow}>
                      <Text style={styles.settleLabel}>Expense</Text>
                      <Text style={[styles.settleValue, { flex: 1, textAlign: 'right' }]} numberOfLines={2}>
                        {reimbursingExpense.vendor} - {reimbursingExpense.description}
                      </Text>
                    </View>
                    <View style={[styles.settleRow, styles.settleTotalRow]}>
                      <Text style={[styles.settleLabel, { color: Colors.textPrimary, fontWeight: '800' }]}>
                        Amount to Reimburse
                      </Text>
                      <Text style={styles.settleAmount}>{formatCurrency(reimbursingExpense.amount)}</Text>
                    </View>
                  </View>

                  <View style={styles.inputGroup}>
                    <Text style={styles.inputLabel}>Payout Source Account</Text>
                    {(
                      [
                        { key: 'Cash Box', label: '💵 Cash Box (Cash on hand)' },
                        { key: 'Bank Account', label: '🏦 Bank Account (Company transfer)' },
                        { key: 'Owner', label: '👤 Owner Ledger (Paid personally by Owner)' },
                      ] as const
                    ).map((opt) => {
                      const isSelected = reimburseSource === opt.key;
                      return (
                        <TouchableOpacity
                          key={opt.key}
                          style={[styles.sourceOption, isSelected && styles.sourceOptionActive]}
                          onPress={() => setReimburseSource(opt.key)}
                        >
                          <Ionicons
                            name={isSelected ? 'radio-button-on' : 'radio-button-off'}
                            size={16}
                            color={isSelected ? Colors.primary : Colors.textSecondary}
                          />
                          <Text
                            style={[
                              styles.sourceOptionText,
                              isSelected && { color: Colors.primary, fontWeight: '700' },
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {reimburseSource === 'Owner' && (
                    <View style={[styles.subPanel, styles.subPanelOwner]}>
                      <Text style={[styles.inputLabel, { color: Colors.statusOwedText }]}>
                        Which Owner Paid the Reimbursement?
                      </Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        {(owners.length > 0 ? owners : [{ id: 'owner_default', name: 'Owner' } as Owner]).map((o) => {
                          const isSelected =
                            reimbursingOwnerId === o.id || (!reimbursingOwnerId && o.id === 'owner_default');
                          return (
                            <TouchableOpacity
                              key={o.id}
                              style={[styles.catPill, isSelected && styles.ownerPillActive]}
                              onPress={() => setReimbursingOwnerId(o.id)}
                            >
                              <Text style={[styles.catPillText, isSelected && styles.catPillTextActive]}>
                                {o.name}
                              </Text>
                            </TouchableOpacity>
                          );
                        })}
                      </ScrollView>
                    </View>
                  )}

                  <View style={{ marginBottom: 14 }}>
                    <DatePickerField label="Settlement Date" value={reimburseDate} onChange={setReimburseDate} />
                  </View>

                  <TouchableOpacity
                    style={[styles.submitBtn, styles.settleBtn, settling && styles.submitBtnDisabled]}
                    onPress={handleConfirmReimburse}
                    disabled={settling}
                  >
                    {settling ? (
                      <ActivityIndicator color="#ffffff" />
                    ) : (
                      <Text style={styles.submitBtnText}>Confirm Reimbursement</Text>
                    )}
                  </TouchableOpacity>
                </ScrollView>
              )}
            </View>
          </KeyboardAvoidingView>
        </TouchableWithoutFeedback>
      </Modal>

      {/* Multi-Page Receipt Scanner Modal */}
      <ReceiptScannerModal visible={scannerVisible} onClose={handleCloseScanner} onScanComplete={handleScanComplete} />

      {/* Vendor Search / Picker Modal */}
      <VendorPickerModal
        visible={vendorPickerVisible}
        onClose={handleCloseVendorPicker}
        vendors={vendors}
        selectedVendorName={vendor}
        selectedVendorId={vendorId}
        db={db}
        onSelectVendor={handleSelectVendorFromPicker}
        onRequestAddVendor={handleRequestAddVendorFromPicker}
        onRequestEditVendor={(v) => handleRequestEditVendor(v, false)}
      />

      {/* Add / Edit Vendor Modal (from picker or selected vendor preview) */}
      <VendorFormModal
        visible={vendorFormVisible}
        onClose={handleCloseVendorForm}
        db={db}
        vendor={editingVendorInForm}
        initialName={vendorInitialName}
        onVendorSaved={handleVendorSavedFromForm}
      />

      {/* Full Vendors Directory Modal */}
      <VendorsDirectoryModal
        visible={vendorsDirectoryVisible}
        onClose={() => setVendorsDirectoryVisible(false)}
        vendors={vendors}
        expenses={expenses}
        db={db}
        onVendorsChanged={loadVendors}
        onCreateExpenseForVendor={(v) => openAddExpenseModal(v)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.bgCanvas,
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
    backgroundColor: Colors.bgCanvas,
  },
  screenHeading: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  screenSub: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 1,
  },
  topActionGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  topIconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primarySubtle,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 10,
    gap: 4,
  },
  topIconBtnText: {
    color: Colors.primary,
    fontWeight: '700',
    fontSize: 12,
  },
  exportIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  addExpenseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primary,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  addExpenseBtnText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
    marginLeft: 3,
  },
  monthNav: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 10,
    paddingHorizontal: 16,
  },
  monthArrow: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  monthLabel: {
    color: Colors.textPrimary,
    fontSize: 15,
    fontWeight: '800',
    minWidth: 150,
    textAlign: 'center',
  },
  statsContainer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 8,
  },
  statsRowTwoCol: {
    flexDirection: 'row',
    gap: 8,
  },
  statCardHalf: {
    flex: 1,
    backgroundColor: Colors.bgCard,
    borderRadius: 12,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  statCardPending: {
    backgroundColor: Colors.statusOwedBg,
    borderColor: Colors.statusOwedBorder,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.textSecondary,
    letterSpacing: 0.5,
  },
  statCountValue: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.textPrimary,
    marginTop: 4,
  },
  filterToolbar: {
    paddingHorizontal: 16,
    paddingTop: 10,
    gap: 8,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgCard,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: 10,
    height: 38,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: Colors.textPrimary,
  },
  quickFilterScroll: {
    flexGrow: 0,
  },
  filterPill: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    marginRight: 6,
  },
  filterPillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  filterPillTextActive: {
    color: '#FFFFFF',
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  expenseCard: {
    backgroundColor: Colors.bgCard,
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  expenseCardPending: {
    borderColor: Colors.statusOwedBorder,
    borderLeftWidth: 4,
    borderLeftColor: Colors.statusOwedText,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  leftInfo: {
    flex: 1,
    marginRight: 12,
  },
  vendorText: {
    fontSize: 15,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  descText: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  minusPrefix: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.statusDangerText,
    marginRight: 2,
  },
  tvaText: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  badgeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 10,
  },
  payerBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  payerBadgeText: {
    fontSize: 12,
    fontWeight: '600',
  },
  badgePending: {
    backgroundColor: Colors.statusOwedBg,
    borderColor: Colors.statusOwedBorder,
  },
  badgeReimbursed: {
    backgroundColor: Colors.statusPaidBg,
    borderColor: Colors.statusPaidBorder,
  },
  badgeEquity: {
    backgroundColor: Colors.statusEquityBg,
    borderColor: Colors.statusEquityBorder,
  },
  badgeCompany: {
    backgroundColor: Colors.statusDraftBg,
    borderColor: Colors.statusDraftBorder,
  },
  assetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 6,
    gap: 4,
  },
  assetBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primarySubtle,
    borderColor: Colors.primaryBorder,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  assetBadgeText: {
    fontSize: 11,
    color: Colors.primary,
    fontWeight: '600',
    marginLeft: 4,
  },
  detailBox: {
    marginTop: 12,
    padding: 12,
    backgroundColor: Colors.bgCanvas,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  detailLine: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginBottom: 4,
  },
  detailValue: {
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  expandedActionRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  cardActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: Colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  cardActionBtnText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.primary,
    marginLeft: 4,
  },
  cardDeleteBtn: {
    borderColor: Colors.statusDangerBorder,
    backgroundColor: Colors.statusDangerBg,
  },
  cardBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  categoryBadge: {
    backgroundColor: Colors.bgSurfaceSubtle,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
  },
  categoryText: {
    fontSize: 11,
    color: Colors.textSecondary,
    fontWeight: '600',
  },
  bottomRight: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  receiptTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.statusPaidBg,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 8,
    borderWidth: 1,
    borderColor: Colors.statusPaidBorder,
  },
  receiptTagText: {
    fontSize: 11,
    color: Colors.statusPaidText,
    fontWeight: '700',
    marginLeft: 4,
  },
  dateText: {
    fontSize: 11,
    color: Colors.textSecondary,
  },
  reimburseBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.statusOwedBg,
    borderColor: Colors.statusOwedBorder,
    borderWidth: 1,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 6,
    marginRight: 8,
  },
  reimburseBtnText: {
    fontSize: 11,
    color: Colors.statusOwedText,
    fontWeight: '700',
    marginLeft: 4,
  },
  loaderCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loaderText: {
    color: Colors.textSecondary,
    marginTop: 10,
    fontSize: 13,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyTitle: {
    color: Colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 12,
  },
  emptySub: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
    maxWidth: 260,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 6, 6, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: Colors.bgCard,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: '92%',
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  inputGroup: {
    marginBottom: 14,
  },
  inputLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textPrimary,
    marginBottom: 6,
  },
  input: {
    backgroundColor: Colors.bgCanvas,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    color: Colors.textPrimary,
    paddingHorizontal: 14,
    height: 46,
    fontSize: 14,
  },
  amountInput: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.textPrimary,
    height: 54,
  },
  vendorSelectorBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgCanvas,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: 12,
    height: 46,
    gap: 8,
  },
  vendorSelectorText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  vendorDetailCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.primarySubtle,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
    marginTop: 6,
  },
  vendorDetailLine: {
    fontSize: 11,
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  vendorEditPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
    gap: 3,
  },
  vendorEditPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.primary,
  },
  recurringRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.bgCanvas,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
  },
  catScroll: {
    flexDirection: 'row',
  },
  catPill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: Colors.bgCanvas,
    marginRight: 8,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  catPillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  catPillText: {
    color: Colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  catPillTextActive: {
    color: '#ffffff',
    fontWeight: '700',
  },
  accountPickerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  accPill: {
    flex: 0.31,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: Colors.bgCanvas,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  accPillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  accPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  accPillTextActive: {
    color: '#ffffff',
  },
  receiptActionGroup: {
    gap: 10,
  },
  scanPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primarySubtle,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    borderStyle: 'dashed',
    borderRadius: 12,
    padding: 12,
  },
  scanPrimaryIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: Colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  scanPrimaryTextWrap: {
    flex: 1,
  },
  scanPrimaryTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
  },
  scanPrimarySub: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  receiptBtnRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  photoBtn: {
    flex: 0.48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.bgCanvas,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    borderRadius: 10,
    paddingVertical: 10,
  },
  photoBtnText: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 6,
  },
  receiptPreviewContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgCanvas,
    borderRadius: 12,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  receiptPreview: {
    width: 54,
    height: 54,
    borderRadius: 8,
  },
  receiptPdfPlaceholder: {
    backgroundColor: Colors.primarySubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  receiptMetaCol: {
    flex: 1,
    marginLeft: 10,
  },
  receiptAttachedTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  receiptAttachedSub: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  viewReceiptBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: Colors.primarySubtle,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
    justifyContent: 'center',
    alignItems: 'center',
  },
  removeImageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.statusDangerBg,
    borderWidth: 1,
    borderColor: Colors.statusDangerBorder,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
  },
  removeImageText: {
    color: Colors.statusDangerText,
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 4,
  },
  submitBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 12,
    marginBottom: Platform.OS === 'ios' ? 24 : 12,
  },
  submitBtnDisabled: {
    opacity: 0.6,
  },
  submitBtnText: {
    color: '#ffffff',
    fontWeight: '800',
    fontSize: 15,
  },
  twoColRow: {
    flexDirection: 'row',
  },
  subPanel: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 14,
  },
  subPanelOwner: {
    backgroundColor: Colors.statusOwedBg,
    borderColor: Colors.statusOwedBorder,
  },
  subPanelStaff: {
    backgroundColor: Colors.primarySubtle,
    borderColor: Colors.primaryBorder,
  },
  subPanelHint: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 8,
  },
  ownerPillActive: {
    backgroundColor: Colors.statusOwedText,
    borderColor: Colors.statusOwedText,
  },
  staffPillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  settleSummary: {
    backgroundColor: Colors.bgCanvas,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    padding: 12,
    marginBottom: 16,
  },
  settleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  settleTotalRow: {
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
    paddingTop: 8,
    marginTop: 4,
    marginBottom: 0,
  },
  settleLabel: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginRight: 10,
  },
  settleValue: {
    fontSize: 13,
    color: Colors.textPrimary,
    fontWeight: '600',
  },
  settleAmount: {
    fontSize: 16,
    color: Colors.statusPaidText,
    fontWeight: '800',
  },
  sourceOption: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgCanvas,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    borderRadius: 10,
    padding: 12,
    marginBottom: 8,
  },
  sourceOptionActive: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primarySubtle,
  },
  sourceOptionText: {
    fontSize: 13,
    color: Colors.textPrimary,
    marginLeft: 10,
    fontWeight: '600',
  },
  settleBtn: {
    backgroundColor: Colors.statusPaidText,
  },
});

import React, { useState, useEffect } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  TouchableWithoutFeedback,
  Keyboard,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Firestore } from 'firebase/firestore';
import { Vendor, TransactionCategory } from '../types';
import { createVendor, updateVendor } from '../services/vendors';
import { Colors } from '../theme';
import { useToast } from '../context/toast-context';

export const VENDOR_EXPENSE_CATEGORIES: TransactionCategory[] = [
  'Office Supplies',
  'Food & Snacks',
  'Utilities',
  'Repairs & Maintenance',
  'Rent',
  'Marketing',
  'Salaries',
  'Bank Fees',
  'Government Taxes',
  'Social Charges (CNSS)',
  'Asset',
  'Other Expense',
];

interface VendorFormModalProps {
  visible: boolean;
  onClose: () => void;
  db: Firestore;
  vendor?: Vendor | null;
  initialName?: string;
  onVendorSaved: (saved: Vendor) => void;
}

export function VendorFormModal({
  visible,
  onClose,
  db,
  vendor,
  initialName = '',
  onVendorSaved,
}: VendorFormModalProps) {
  const { showToast } = useToast();
  const isEdit = !!vendor?.id;

  const [name, setName] = useState('');
  const [contactPerson, setContactPerson] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [taxId, setTaxId] = useState('');
  const [address, setAddress] = useState('');
  const [website, setWebsite] = useState('');
  const [notes, setNotes] = useState('');
  const [defaultCategory, setDefaultCategory] = useState<TransactionCategory | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!visible) return;
    if (vendor) {
      setName(vendor.name || '');
      setContactPerson(vendor.contactPerson || '');
      setPhone(vendor.phone || '');
      setEmail(vendor.email || '');
      setTaxId(vendor.taxId || '');
      setAddress(vendor.address || '');
      setWebsite(vendor.website || '');
      setNotes(vendor.notes || '');
      setDefaultCategory(vendor.defaultCategory || null);
    } else {
      setName(initialName || '');
      setContactPerson('');
      setPhone('');
      setEmail('');
      setTaxId('');
      setAddress('');
      setWebsite('');
      setNotes('');
      setDefaultCategory(null);
    }
  }, [visible, vendor, initialName]);

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('Required', 'Please enter a vendor or company name.');
      return;
    }

    setSaving(true);
    try {
      const input = {
        name: name.trim(),
        contactPerson,
        phone,
        email,
        taxId,
        address,
        website,
        notes,
        defaultCategory,
      };

      const saved = isEdit && vendor?.id
        ? await updateVendor(vendor.id, input, db)
        : await createVendor(input, db);

      showToast(isEdit ? 'Vendor details updated' : `${saved.name} added to vendors`);
      onVendorSaved(saved);
      onClose();
    } catch (err: any) {
      Alert.alert('Save Failed', err.message || 'Could not save vendor details.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={() => !saving && onClose()}>
      <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.overlay}
        >
          <View style={styles.sheet}>
            <View style={styles.sheetHandle} />
            <View style={styles.header}>
              <View style={styles.headerLeft}>
                <View style={styles.iconCircle}>
                  <Ionicons name="business" size={20} color={Colors.primary} />
                </View>
                <View>
                  <Text style={styles.title}>{isEdit ? 'Edit Vendor Details' : 'Add New Vendor'}</Text>
                  <Text style={styles.subtitle}>
                    {isEdit ? 'Update supplier contact & tax details' : 'Save vendor profile for quick lookup'}
                  </Text>
                </View>
              </View>
              <TouchableOpacity onPress={onClose} disabled={saving}>
                <Ionicons name="close-circle" size={26} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.group}>
                <Text style={styles.label}>Vendor / Company Name *</Text>
                <TextInput
                  style={styles.input}
                  placeholder="e.g. STEG, Topnet, Office Depot"
                  placeholderTextColor={Colors.textSecondary}
                  value={name}
                  onChangeText={setName}
                  autoFocus={!isEdit}
                />
              </View>

              <View style={styles.group}>
                <Text style={styles.label}>Default Expense Category</Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                  <TouchableOpacity
                    style={[styles.pill, defaultCategory === null && styles.pillActive]}
                    onPress={() => setDefaultCategory(null)}
                  >
                    <Text style={[styles.pillText, defaultCategory === null && styles.pillTextActive]}>
                      None
                    </Text>
                  </TouchableOpacity>
                  {VENDOR_EXPENSE_CATEGORIES.map((cat) => {
                    const selected = defaultCategory === cat;
                    return (
                      <TouchableOpacity
                        key={cat}
                        style={[styles.pill, selected && styles.pillActive]}
                        onPress={() => setDefaultCategory(cat)}
                      >
                        <Text style={[styles.pillText, selected && styles.pillTextActive]}>{cat}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </View>

              <View style={styles.twoCol}>
                <View style={[styles.group, { flex: 1, marginRight: 8 }]}>
                  <Text style={styles.label}>Contact Person</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="Rep name"
                    placeholderTextColor={Colors.textSecondary}
                    value={contactPerson}
                    onChangeText={setContactPerson}
                  />
                </View>
                <View style={[styles.group, { flex: 1 }]}>
                  <Text style={styles.label}>Phone Number</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="+216..."
                    placeholderTextColor={Colors.textSecondary}
                    keyboardType="phone-pad"
                    value={phone}
                    onChangeText={setPhone}
                  />
                </View>
              </View>

              <View style={styles.twoCol}>
                <View style={[styles.group, { flex: 1, marginRight: 8 }]}>
                  <Text style={styles.label}>Email</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="contact@vendor.tn"
                    placeholderTextColor={Colors.textSecondary}
                    keyboardType="email-address"
                    autoCapitalize="none"
                    value={email}
                    onChangeText={setEmail}
                  />
                </View>
                <View style={[styles.group, { flex: 1 }]}>
                  <Text style={styles.label}>Tax ID / MF</Text>
                  <TextInput
                    style={styles.input}
                    placeholder="1234567/A/M/000"
                    placeholderTextColor={Colors.textSecondary}
                    autoCapitalize="characters"
                    value={taxId}
                    onChangeText={setTaxId}
                  />
                </View>
              </View>

              <View style={styles.group}>
                <Text style={styles.label}>Address / City</Text>
                <TextInput
                  style={styles.input}
                  placeholder="Street, city..."
                  placeholderTextColor={Colors.textSecondary}
                  value={address}
                  onChangeText={setAddress}
                />
              </View>

              <View style={styles.group}>
                <Text style={styles.label}>Website</Text>
                <TextInput
                  style={styles.input}
                  placeholder="https://..."
                  placeholderTextColor={Colors.textSecondary}
                  autoCapitalize="none"
                  keyboardType="url"
                  value={website}
                  onChangeText={setWebsite}
                />
              </View>

              <View style={styles.group}>
                <Text style={styles.label}>Notes / Account / Contract #</Text>
                <TextInput
                  style={[styles.input, styles.textArea]}
                  placeholder="Client ID, billing cycle, RIB..."
                  placeholderTextColor={Colors.textSecondary}
                  multiline
                  numberOfLines={3}
                  value={notes}
                  onChangeText={setNotes}
                />
              </View>

              <TouchableOpacity
                style={[styles.saveBtn, saving && { opacity: 0.6 }]}
                onPress={handleSave}
                disabled={saving}
              >
                {saving ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>{isEdit ? 'Save Changes' : 'Add Vendor'}</Text>
                )}
              </TouchableOpacity>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </TouchableWithoutFeedback>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(6, 6, 6, 0.5)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: Colors.bgCard,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    maxHeight: '92%',
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.borderSubtle,
    alignSelf: 'center',
    marginBottom: 14,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 12,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.primarySubtle,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  subtitle: {
    fontSize: 12,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  group: {
    marginBottom: 14,
  },
  twoCol: {
    flexDirection: 'row',
  },
  label: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginBottom: 6,
  },
  input: {
    backgroundColor: Colors.bgCanvas,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    color: Colors.textPrimary,
    paddingHorizontal: 12,
    height: 44,
    fontSize: 14,
  },
  textArea: {
    height: 76,
    paddingTop: 10,
    textAlignVertical: 'top',
  },
  pill: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: Colors.bgCanvas,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    marginRight: 8,
  },
  pillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  pillText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
  },
  pillTextActive: {
    color: '#FFFFFF',
    fontWeight: '700',
  },
  saveBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 10,
  },
  saveBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
  },
});

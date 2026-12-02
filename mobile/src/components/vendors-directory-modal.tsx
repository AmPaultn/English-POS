import React, { useState, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Linking,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Firestore } from 'firebase/firestore';
import { Vendor, Expense } from '../types';
import { deleteVendor, importVendorsFromExpenses } from '../services/vendors';
import { VendorFormModal } from './vendor-form-modal';
import { Colors } from '../theme';
import { useToast } from '../context/toast-context';
import { formatCurrency } from '../utils/format';

interface VendorsDirectoryModalProps {
  visible: boolean;
  onClose: () => void;
  vendors: Vendor[];
  expenses: Expense[];
  db: Firestore;
  onVendorsChanged: () => void;
  onCreateExpenseForVendor?: (vendor: Vendor) => void;
}

export function VendorsDirectoryModal({
  visible,
  onClose,
  vendors,
  expenses,
  db,
  onVendorsChanged,
  onCreateExpenseForVendor,
}: VendorsDirectoryModalProps) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [formVisible, setFormVisible] = useState(false);
  const [editingVendor, setEditingVendor] = useState<Vendor | null>(null);
  const [importing, setImporting] = useState(false);

  const spendStats = useMemo(() => {
    const map: Record<string, { total: number; count: number }> = {};
    expenses.forEach((exp) => {
      const key = (exp.vendor || '').trim().toLowerCase();
      if (!key) return;
      if (!map[key]) map[key] = { total: 0, count: 0 };
      map[key].total += Number(exp.amount) || 0;
      map[key].count += 1;
    });
    return map;
  }, [expenses]);

  const filteredVendors = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return vendors;
    return vendors.filter((v) => {
      return (
        (v.name || '').toLowerCase().includes(term) ||
        (v.contactPerson || '').toLowerCase().includes(term) ||
        (v.phone || '').toLowerCase().includes(term) ||
        (v.email || '').toLowerCase().includes(term) ||
        (v.taxId || '').toLowerCase().includes(term) ||
        (v.defaultCategory || '').toLowerCase().includes(term) ||
        (v.notes || '').toLowerCase().includes(term)
      );
    });
  }, [vendors, search]);

  const handleImportPastVendors = async () => {
    setImporting(true);
    try {
      const count = await importVendorsFromExpenses(vendors, db);
      if (count > 0) {
        showToast(`Imported ${count} vendor(s) from expenses`);
        onVendorsChanged();
      } else {
        showToast('All past expense vendors are already in directory', 'info');
      }
    } catch (err: any) {
      Alert.alert('Import Error', err.message || 'Could not import past vendors.');
    } finally {
      setImporting(false);
    }
  };

  const handleDelete = (vendor: Vendor) => {
    Alert.alert(
      'Delete Vendor',
      `Remove "${vendor.name}" from your vendor directory? Existing expenses will keep their recorded vendor name.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await deleteVendor(vendor.id, db);
              showToast('Vendor deleted');
              onVendorsChanged();
            } catch (err: any) {
              Alert.alert('Error', err.message || 'Could not delete vendor');
            }
          },
        },
      ]
    );
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Vendors & Suppliers ({vendors.length})</Text>
              <Text style={styles.subtitle}>Contacts, Matricule Fiscal & defaults</Text>
            </View>
            <View style={styles.headerActions}>
              <TouchableOpacity
                style={styles.importBtn}
                onPress={handleImportPastVendors}
                disabled={importing}
              >
                {importing ? (
                  <ActivityIndicator size="small" color={Colors.primary} />
                ) : (
                  <Ionicons name="sparkles" size={16} color={Colors.primary} />
                )}
                <Text style={styles.importBtnText}>Import</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={onClose}>
                <Ionicons name="close-circle" size={26} color={Colors.textSecondary} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.searchBar}>
            <Ionicons name="search" size={18} color={Colors.textSecondary} style={{ marginRight: 8 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search name, contact, phone, MF..."
              placeholderTextColor={Colors.textSecondary}
              value={search}
              onChangeText={setSearch}
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch('')}>
                <Ionicons name="close-circle" size={18} color={Colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>

          <FlatList
            data={filteredVendors}
            keyExtractor={(item) => item.id}
            style={{ flex: 1 }}
            renderItem={({ item }) => {
              const stat = spendStats[(item.name || '').trim().toLowerCase()];
              return (
                <View style={styles.card}>
                  <View style={styles.cardTop}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <Text style={styles.vendorName}>{item.name}</Text>
                      {item.defaultCategory && (
                        <View style={styles.catBadge}>
                          <Text style={styles.catBadgeText}>{item.defaultCategory}</Text>
                        </View>
                      )}
                    </View>
                    {stat ? (
                      <View style={{ alignItems: 'flex-end' }}>
                        <Text style={styles.spendVal}>{formatCurrency(stat.total)}</Text>
                        <Text style={styles.spendCount}>
                          {stat.count} {stat.count === 1 ? 'expense' : 'expenses'} (month)
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {(item.contactPerson || item.phone || item.email || item.taxId || item.address) && (
                    <View style={styles.detailsBox}>
                      {item.contactPerson && (
                        <Text style={styles.detailRow}>👤 {item.contactPerson}</Text>
                      )}
                      {item.taxId && (
                        <Text style={styles.detailRow}>🏛️ MF: {item.taxId}</Text>
                      )}
                      {item.address && (
                        <Text style={styles.detailRow}>📍 {item.address}</Text>
                      )}
                      {item.notes && (
                        <Text style={styles.detailNotes}>💬 {item.notes}</Text>
                      )}
                    </View>
                  )}

                  <View style={styles.actionRow}>
                    <View style={styles.quickContactRow}>
                      {item.phone && (
                        <TouchableOpacity
                          style={styles.contactPill}
                          onPress={() => Linking.openURL(`tel:${item.phone}`)}
                        >
                          <Ionicons name="call-outline" size={14} color={Colors.primary} />
                          <Text style={styles.contactPillText}>Call</Text>
                        </TouchableOpacity>
                      )}
                      {item.email && (
                        <TouchableOpacity
                          style={styles.contactPill}
                          onPress={() => Linking.openURL(`mailto:${item.email}`)}
                        >
                          <Ionicons name="mail-outline" size={14} color={Colors.primary} />
                          <Text style={styles.contactPillText}>Email</Text>
                        </TouchableOpacity>
                      )}
                      {onCreateExpenseForVendor && (
                        <TouchableOpacity
                          style={[styles.contactPill, styles.expensePill]}
                          onPress={() => {
                            onClose();
                            onCreateExpenseForVendor(item);
                          }}
                        >
                          <Ionicons name="add-circle-outline" size={14} color={Colors.statusPaidText} />
                          <Text style={[styles.contactPillText, { color: Colors.statusPaidText }]}>Log Expense</Text>
                        </TouchableOpacity>
                      )}
                    </View>

                    <View style={styles.editDeleteRow}>
                      <TouchableOpacity
                        style={styles.iconBtn}
                        onPress={() => {
                          setEditingVendor(item);
                          setFormVisible(true);
                        }}
                      >
                        <Ionicons name="pencil" size={15} color={Colors.primary} />
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.iconBtn, styles.deleteBtn]}
                        onPress={() => handleDelete(item)}
                      >
                        <Ionicons name="trash-outline" size={15} color={Colors.statusDangerText} />
                      </TouchableOpacity>
                    </View>
                  </View>
                </View>
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Ionicons name="storefront-outline" size={44} color={Colors.borderMuted} />
                <Text style={styles.emptyTitle}>No Vendors Found</Text>
                <Text style={styles.emptySub}>
                  Add suppliers manually or tap "Import" to import vendors from past expenses.
                </Text>
              </View>
            }
          />

          <TouchableOpacity
            style={styles.addBtn}
            onPress={() => {
              setEditingVendor(null);
              setFormVisible(true);
            }}
          >
            <Ionicons name="add" size={20} color="#FFFFFF" />
            <Text style={styles.addBtnText}>Add New Vendor</Text>
          </TouchableOpacity>
        </View>
      </View>

      <VendorFormModal
        visible={formVisible}
        onClose={() => setFormVisible(false)}
        db={db}
        vendor={editingVendor}
        onVendorSaved={() => onVendorsChanged()}
      />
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
    backgroundColor: Colors.bgCanvas,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: Platform.OS === 'ios' ? 34 : 20,
    height: '90%',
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
    marginBottom: 14,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primarySubtle,
    borderColor: Colors.primaryBorder,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    gap: 4,
  },
  importBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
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
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgCard,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 12,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: Colors.textPrimary,
  },
  card: {
    backgroundColor: Colors.bgCard,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  cardTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  vendorName: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  catBadge: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.primarySubtle,
    borderColor: Colors.primaryBorder,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    marginTop: 4,
  },
  catBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.primary,
  },
  spendVal: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.textPrimary,
  },
  spendCount: {
    fontSize: 10,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  detailsBox: {
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
    gap: 3,
  },
  detailRow: {
    fontSize: 12,
    color: Colors.textSecondary,
  },
  detailNotes: {
    fontSize: 11,
    color: Colors.textSecondary,
    fontStyle: 'italic',
    marginTop: 2,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  quickContactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
    flexWrap: 'wrap',
  },
  contactPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.primarySubtle,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
    gap: 4,
  },
  expensePill: {
    backgroundColor: Colors.statusPaidBg,
    borderColor: Colors.statusPaidBorder,
  },
  contactPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.primary,
  },
  editDeleteRow: {
    flexDirection: 'row',
    gap: 6,
  },
  iconBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: Colors.bgCanvas,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  deleteBtn: {
    backgroundColor: Colors.statusDangerBg,
    borderColor: Colors.statusDangerBorder,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 50,
    paddingHorizontal: 24,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Colors.textPrimary,
    marginTop: 10,
  },
  emptySub: {
    fontSize: 12,
    color: Colors.textSecondary,
    textAlign: 'center',
    marginTop: 4,
  },
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
    borderRadius: 12,
    height: 48,
    marginTop: 10,
  },
  addBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 15,
    marginLeft: 6,
  },
});

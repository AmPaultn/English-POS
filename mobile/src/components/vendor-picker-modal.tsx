import React, { useState, useMemo } from 'react';
import {
  Modal,
  View,
  Text,
  TextInput,
  TouchableOpacity,
  FlatList,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Firestore } from 'firebase/firestore';
import { Vendor } from '../types';
import { Colors } from '../theme';

interface VendorPickerModalProps {
  visible: boolean;
  onClose: () => void;
  vendors: Vendor[];
  selectedVendorName: string;
  selectedVendorId?: string;
  db: Firestore;
  onSelectVendor: (vendorName: string, vendorId?: string, vendorObj?: Vendor) => void;
  onRequestAddVendor: (prefillName?: string) => void;
  onRequestEditVendor: (vendor: Vendor) => void;
}

export function VendorPickerModal({
  visible,
  onClose,
  vendors,
  selectedVendorName,
  selectedVendorId,
  onSelectVendor,
  onRequestAddVendor,
  onRequestEditVendor,
}: VendorPickerModalProps) {
  const [search, setSearch] = useState('');

  const filteredVendors = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return vendors;
    return vendors.filter((v) => {
      const name = (v.name || '').toLowerCase();
      const contact = (v.contactPerson || '').toLowerCase();
      const phone = (v.phone || '').toLowerCase();
      const email = (v.email || '').toLowerCase();
      const taxId = (v.taxId || '').toLowerCase();
      const cat = (v.defaultCategory || '').toLowerCase();
      return (
        name.includes(term) ||
        contact.includes(term) ||
        phone.includes(term) ||
        email.includes(term) ||
        taxId.includes(term) ||
        cat.includes(term)
      );
    });
  }, [vendors, search]);

  const hasExactMatch = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return true;
    return vendors.some((v) => (v.name || '').trim().toLowerCase() === term);
  }, [vendors, search]);

  const handleClose = () => {
    setSearch('');
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={handleClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.overlay}
      >
        <View style={styles.sheet}>
          <View style={styles.sheetHandle} />
          <View style={styles.header}>
            <View>
              <Text style={styles.title}>Select Vendor / Payee</Text>
              <Text style={styles.subtitle}>
                Search saved suppliers or add a new vendor
              </Text>
            </View>
            <TouchableOpacity onPress={handleClose}>
              <Ionicons name="close-circle" size={26} color={Colors.textSecondary} />
            </TouchableOpacity>
          </View>

          {/* Search input */}
          <View style={styles.searchBar}>
            <Ionicons name="search" size={18} color={Colors.textSecondary} style={{ marginRight: 8 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search name, contact, phone, Tax ID (MF)..."
              placeholderTextColor={Colors.textSecondary}
              value={search}
              onChangeText={setSearch}
              autoFocus
            />
            {search.length > 0 && (
              <TouchableOpacity onPress={() => setSearch('')}>
                <Ionicons name="close-circle" size={18} color={Colors.textSecondary} />
              </TouchableOpacity>
            )}
          </View>

          {/* Add / Use typed name quick actions when search doesn't match an existing vendor */}
          {search.trim().length > 0 && !hasExactMatch && (
            <View style={styles.quickAddBox}>
              <TouchableOpacity
                style={styles.quickAddPrimaryBtn}
                onPress={() => {
                  const preset = search.trim();
                  setSearch('');
                  onRequestAddVendor(preset);
                }}
              >
                <Ionicons name="add-circle" size={18} color={Colors.primary} />
                <Text style={styles.quickAddPrimaryText} numberOfLines={1}>
                  Save "{search.trim()}" as Vendor with Details
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.quickUseTextBtn}
                onPress={() => {
                  const raw = search.trim();
                  setSearch('');
                  onSelectVendor(raw, '');
                }}
              >
                <Ionicons name="checkmark-outline" size={16} color={Colors.textSecondary} />
                <Text style={styles.quickUseText}>
                  Use "{search.trim()}" for this expense only
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {/* Vendor list */}
          <FlatList
            data={filteredVendors}
            keyExtractor={(item) => item.id}
            keyboardShouldPersistTaps="handled"
            style={styles.list}
            renderItem={({ item }) => {
              const isSelected =
                (selectedVendorId && item.id === selectedVendorId) ||
                (!!selectedVendorName &&
                  item.name.trim().toLowerCase() === selectedVendorName.trim().toLowerCase());

              return (
                <TouchableOpacity
                  style={[styles.vendorRow, isSelected && styles.vendorRowSelected]}
                  onPress={() => {
                    setSearch('');
                    onSelectVendor(item.name, item.id, item);
                  }}
                >
                  <View style={{ flex: 1, marginRight: 10 }}>
                    <View style={styles.nameRow}>
                      <Text style={styles.vendorName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      {item.defaultCategory && (
                        <View style={styles.catBadge}>
                          <Text style={styles.catBadgeText}>{item.defaultCategory}</Text>
                        </View>
                      )}
                    </View>
                    {(item.contactPerson || item.phone || item.taxId) && (
                      <Text style={styles.metaText} numberOfLines={1}>
                        {[
                          item.contactPerson ? `👤 ${item.contactPerson}` : null,
                          item.phone ? `📞 ${item.phone}` : null,
                          item.taxId ? `MF: ${item.taxId}` : null,
                        ]
                          .filter(Boolean)
                          .join('  •  ')}
                      </Text>
                    )}
                  </View>

                  <View style={styles.rightActions}>
                    <TouchableOpacity
                      style={styles.editIconBtn}
                      onPress={() => onRequestEditVendor(item)}
                      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                    >
                      <Ionicons name="pencil" size={15} color={Colors.primary} />
                    </TouchableOpacity>
                    {isSelected && (
                      <Ionicons name="checkmark-circle" size={20} color={Colors.primary} style={{ marginLeft: 6 }} />
                    )}
                  </View>
                </TouchableOpacity>
              );
            }}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Ionicons name="storefront-outline" size={38} color={Colors.borderMuted} />
                <Text style={styles.emptyTitle}>
                  {search ? 'No matching saved vendors' : 'No Vendors Saved Yet'}
                </Text>
                <Text style={styles.emptySub}>
                  {search
                    ? 'Tap above to save this vendor or use it as a one-off payee.'
                    : 'Tap "+ Add New Vendor" below to save your first supplier.'}
                </Text>
              </View>
            }
          />

          {/* Footer button */}
          <TouchableOpacity
            style={styles.footerAddBtn}
            onPress={() => {
              const preset = search.trim();
              setSearch('');
              onRequestAddVendor(preset);
            }}
          >
            <Ionicons name="add" size={20} color="#FFFFFF" />
            <Text style={styles.footerAddBtnText}>Add New Vendor</Text>
          </TouchableOpacity>
        </View>
      </KeyboardAvoidingView>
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
    height: '82%',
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
    marginBottom: 14,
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
    backgroundColor: Colors.bgCanvas,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: 12,
    height: 44,
    marginBottom: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 14,
    color: Colors.textPrimary,
  },
  quickAddBox: {
    backgroundColor: Colors.primarySubtle,
    borderRadius: 12,
    padding: 8,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
    marginBottom: 10,
    gap: 6,
  },
  quickAddPrimaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 9,
    borderWidth: 1,
    borderColor: Colors.primaryBorder,
  },
  quickAddPrimaryText: {
    fontSize: 13,
    fontWeight: '700',
    color: Colors.primary,
    marginLeft: 6,
    flex: 1,
  },
  quickUseTextBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  quickUseText: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.textSecondary,
    marginLeft: 6,
  },
  list: {
    flex: 1,
  },
  vendorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    backgroundColor: Colors.bgCanvas,
    marginBottom: 8,
  },
  vendorRowSelected: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primarySubtle,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  vendorName: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.textPrimary,
  },
  catBadge: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  catBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.textSecondary,
  },
  metaText: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 4,
  },
  rightActions: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  editIconBtn: {
    padding: 6,
    borderRadius: 8,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
  },
  emptyTitle: {
    fontSize: 15,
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
  footerAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.primary,
    borderRadius: 12,
    height: 46,
    marginTop: 10,
  },
  footerAddBtnText: {
    color: '#FFFFFF',
    fontWeight: '800',
    fontSize: 14,
    marginLeft: 6,
  },
});

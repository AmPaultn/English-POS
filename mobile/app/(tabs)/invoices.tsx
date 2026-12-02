import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { 
  View, 
  Text, 
  FlatList, 
  StyleSheet, 
  TouchableOpacity, 
  ActivityIndicator, 
  RefreshControl,
  Alert,
  TextInput
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Invoice } from '../../src/types';
import { getInvoices } from '../../src/services/invoices';
import { getMembersMap, MemberItem } from '../../src/services/members';
import { getBusinessProfile } from '../../src/services/business';
import { formatCurrency, formatDate } from '../../src/utils/format';
import { FormattedCurrency } from '../../src/components/formatted-currency';
import { colors, Colors } from '../../src/theme';
import { generateAndShareInvoicePdf } from '../../src/utils/invoice-pdf';
import { useSite } from '../../src/context/site-context';

type StatusFilter = 'all' | 'paid' | 'draft' | 'sent' | 'overdue';

export default function InvoicesScreen() {
  const router = useRouter();
  const { db, currentSite } = useSite();
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [membersMap, setMembersMap] = useState<Map<string, MemberItem>>(new Map());
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sharingId, setSharingId] = useState<string | null>(null);

  const fetchInvoices = useCallback(async (filter: StatusFilter) => {
    try {
      const [invData, memMap] = await Promise.all([
        getInvoices(filter === 'all' ? undefined : filter, 50, db),
        getMembersMap(db)
      ]);
      setInvoices(invData);
      setMembersMap(memMap);
    } catch (err) {
      console.error('Failed to load invoices:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [db]);

  useEffect(() => {
    setLoading(true);
    fetchInvoices(statusFilter);
  }, [statusFilter, fetchInvoices, currentSite]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchInvoices(statusFilter);
  };

  const resolveCustomerName = (invoice: Invoice): string => {
    if (invoice.customerName) return invoice.customerName;
    if (invoice.customerId && membersMap.has(invoice.customerId)) {
      return membersMap.get(invoice.customerId)!.name;
    }
    return invoice.customerId || 'Valued Customer';
  };

  const handleSharePdf = async (invoice: Invoice) => {
    const customerName = resolveCustomerName(invoice);
    const member = invoice.customerId ? membersMap.get(invoice.customerId) : undefined;
    setSharingId(invoice.id);
    try {
      const profile = await getBusinessProfile(db, currentSite.name);
      await generateAndShareInvoicePdf(invoice, customerName, member, profile);
    } catch (err: any) {
      console.error('PDF sharing error:', err);
      Alert.alert('PDF Export Error', err.message || 'Could not export invoice PDF.');
    } finally {
      setSharingId(null);
    }
  };

  const filteredInvoices = useMemo(() => {
    const term = searchQuery.trim().toLowerCase();
    if (!term) return invoices;
    return invoices.filter((inv) => {
      const idMatch = (inv.id || '').toLowerCase().includes(term);
      const custName = resolveCustomerName(inv).toLowerCase();
      return idMatch || custName.includes(term);
    });
  }, [invoices, searchQuery, membersMap]);

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'paid': return { bg: '#dcfce7', text: '#15803d' };
      case 'overdue': return { bg: '#fee2e2', text: '#b91c1c' };
      case 'sent': return { bg: '#e0e7ff', text: '#4338ca' };
      default: return { bg: '#fef9c3', text: '#a16207' };
    }
  };

  const renderInvoiceItem = ({ item }: { item: Invoice }) => {
    const statusStyle = getStatusColor(item.status);
    const isThisSharing = sharingId === item.id;
    const customerName = resolveCustomerName(item);

    return (
      <TouchableOpacity 
        style={styles.invoiceCard}
        activeOpacity={0.8}
        onPress={() => router.push({
          pathname: '/invoice/[id]',
          params: { id: item.id, customerName }
        })}
      >
        <View style={styles.cardHeader}>
          <View style={styles.headerLeft}>
            <Text style={styles.invoiceNumber}>#{item.id}</Text>
            <Text style={styles.customerName}>{customerName}</Text>
          </View>
          <View style={[styles.statusBadge, { backgroundColor: statusStyle.bg }]}>
            <Text style={[styles.statusText, { color: statusStyle.text }]}>
              {item.status || 'draft'}
            </Text>
          </View>
        </View>

        <View style={styles.cardMiddle}>
          <View>
            <Text style={styles.dateLabel}>Issued</Text>
            <Text style={styles.dateValue}>{formatDate(item.createdAt)}</Text>
          </View>
          <View>
            <Text style={styles.dateLabel}>Due Date</Text>
            <Text style={styles.dateValue}>{formatDate(item.dueDate)}</Text>
          </View>
          <View style={styles.amountBox}>
            <Text style={styles.amountLabel}>Total</Text>
            <Text style={styles.amountValue}>{formatCurrency(item.total || 0)}</Text>
          </View>
        </View>

        <View style={styles.cardFooter}>
          <Text style={styles.itemsCount}>
            {item.items ? `${item.items.length} item(s)` : 'No items'}
          </Text>

          <TouchableOpacity 
            style={styles.shareBtn}
            onPress={() => handleSharePdf(item)}
            disabled={isThisSharing}
          >
            {isThisSharing ? (
              <ActivityIndicator size="small" color="#38bdf8" />
            ) : (
              <>
                <Ionicons name="share-outline" size={16} color="#38bdf8" />
                <Text style={styles.shareBtnText}>PDF / Share</Text>
              </>
            )}
          </TouchableOpacity>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* Top Header */}
      <View style={styles.topBar}>
        <View>
          <Text style={styles.screenHeading}>Invoices</Text>
          <Text style={styles.screenSub}>Browse and export customer bills ({currentSite.shortName})</Text>
        </View>
      </View>

      {/* Search Input */}
      <View style={styles.searchBar}>
        <Ionicons name="search" size={16} color={Colors.textSecondary} style={{ marginRight: 8 }} />
        <TextInput
          style={styles.searchInput}
          placeholder="Search invoice # or customer name..."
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

      {/* Filter Tabs */}
      <View style={styles.filterRow}>
        {(['all', 'paid', 'sent', 'overdue', 'draft'] as StatusFilter[]).map((tab) => {
          const isActive = statusFilter === tab;
          return (
            <TouchableOpacity
              key={tab}
              style={[styles.filterPill, isActive && styles.filterPillActive]}
              onPress={() => setStatusFilter(tab)}
            >
              <Text style={[styles.filterPillText, isActive && styles.filterPillTextActive]}>
                {tab.toUpperCase()}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* List */}
      {loading && !refreshing ? (
        <View style={styles.loaderCenter}>
          <ActivityIndicator size="large" color={Colors.primary} />
          <Text style={styles.loaderText}>Loading invoices...</Text>
        </View>
      ) : (
        <FlatList
          data={filteredInvoices}
          keyExtractor={(item) => item.id}
          renderItem={renderInvoiceItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#38bdf8" />
          }
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="document-text-outline" size={48} color="#475569" />
              <Text style={styles.emptyTitle}>No Invoices Found</Text>
              <Text style={styles.emptySub}>No invoices matching status "{statusFilter}".</Text>
            </View>
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  topBar: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgCard,
    marginHorizontal: 16,
    marginTop: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: 10,
    height: 40,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: Colors.textPrimary,
  },
  screenHeading: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  screenSub: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: colors.bgCanvas,
  },
  filterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.bgCard,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    marginRight: 8,
  },
  filterPillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  filterPillTextActive: {
    color: '#ffffff',
  },
  listContent: {
    padding: 16,
    paddingBottom: 40,
  },
  invoiceCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  headerLeft: {
    flex: 1,
  },
  invoiceNumber: {
    fontSize: 12,
    color: '#38bdf8',
    fontWeight: '700',
    marginBottom: 2,
  },
  customerName: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  cardMiddle: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.bgCanvas,
    borderRadius: 10,
    padding: 12,
    marginBottom: 12,
  },
  dateLabel: {
    fontSize: 10,
    color: colors.textSecondary,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  dateValue: {
    fontSize: 12,
    color: Colors.textPrimary,
    fontWeight: '600',
    marginTop: 2,
  },
  amountBox: {
    alignItems: 'flex-end',
  },
  amountLabel: {
    fontSize: 10,
    color: colors.textSecondary,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  amountValue: {
    fontSize: 15,
    fontWeight: '800',
    color: '#38bdf8',
    marginTop: 2,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  itemsCount: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(56, 189, 248, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.3)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  shareBtnText: {
    color: '#38bdf8',
    fontSize: 12,
    fontWeight: '700',
    marginLeft: 4,
  },
  loaderCenter: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loaderText: {
    color: colors.textSecondary,
    marginTop: 10,
    fontSize: 13,
  },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyTitle: {
    color: colors.textPrimary,
    fontSize: 16,
    fontWeight: '700',
    marginTop: 12,
  },
  emptySub: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    marginTop: 6,
  },
});

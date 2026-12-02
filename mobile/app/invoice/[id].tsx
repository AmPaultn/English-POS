import React, { useEffect, useState } from 'react';
import { 
  View, 
  Text, 
  ScrollView, 
  StyleSheet, 
  TouchableOpacity, 
  ActivityIndicator, 
  Alert 
} from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Invoice } from '../../src/types';
import { getInvoiceById } from '../../src/services/invoices';
import { getMembersMap } from '../../src/services/members';
import { getBusinessProfile } from '../../src/services/business';
import { formatCurrency, formatDate } from '../../src/utils/format';
import { FormattedCurrency } from '../../src/components/formatted-currency';
import { colors, Colors } from '../../src/theme';
import { generateAndShareInvoicePdf } from '../../src/utils/invoice-pdf';
import { useSite } from '../../src/context/site-context';

export default function InvoiceDetailScreen() {
  const { id, customerName: paramCustomerName } = useLocalSearchParams<{ id: string; customerName?: string }>();
  const { db, currentSite } = useSite();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [customerName, setCustomerName] = useState<string>(paramCustomerName || '');
  const [member, setMember] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [sharing, setSharing] = useState(false);

  useEffect(() => {
    if (!id) return;
    Promise.all([
      getInvoiceById(id, db),
      getMembersMap(db)
    ])
      .then(([inv, memMap]) => {
        setInvoice(inv);
        if (inv) {
          const foundMem = inv.customerId ? memMap.get(inv.customerId) : undefined;
          setMember(foundMem || null);
          const resolved = paramCustomerName || 
            inv.customerName || 
            foundMem?.name || 
            inv.customerId || 
            'Valued Customer';
          setCustomerName(resolved);
        }
      })
      .catch((err) => {
        console.error('Failed to load invoice:', err);
        Alert.alert('Error', 'Could not load invoice details');
      })
      .finally(() => setLoading(false));
  }, [id, db, paramCustomerName]);

  const handleShare = async () => {
    if (!invoice) return;
    setSharing(true);
    try {
      const profile = await getBusinessProfile(db, currentSite.name);
      await generateAndShareInvoicePdf(invoice, customerName, member, profile);
    } catch (err: any) {
      console.error('Failed to export PDF:', err);
      Alert.alert('Export Error', err.message || 'Could not export invoice PDF');
    } finally {
      setSharing(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator size="large" color="#38bdf8" />
        <Text style={styles.loadingText}>Loading invoice #{id}...</Text>
      </View>
    );
  }

  if (!invoice) {
    return (
      <View style={styles.centerBox}>
        <Ionicons name="alert-circle-outline" size={48} color="#ef4444" />
        <Text style={styles.notFoundTitle}>Invoice Not Found</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        {/* Invoice Summary Header */}
        <View style={styles.headerCard}>
          <View style={styles.headerTop}>
            <View>
              <Text style={styles.invNumber}>Invoice #{invoice.id}</Text>
              <Text style={styles.clientName}>{customerName || invoice.customerName || invoice.customerId || 'Customer'}</Text>
            </View>
            <View style={styles.statusBadge}>
              <Text style={styles.statusText}>{invoice.status || 'draft'}</Text>
            </View>
          </View>

          <View style={styles.datesRow}>
            <View>
              <Text style={styles.metaLabel}>Date Issued</Text>
              <Text style={styles.metaVal}>{formatDate(invoice.createdAt)}</Text>
            </View>
            <View>
              <Text style={styles.metaLabel}>Payment Due</Text>
              <Text style={styles.metaVal}>{formatDate(invoice.dueDate)}</Text>
            </View>
            {invoice.paymentMethod && (
              <View>
                <Text style={styles.metaLabel}>Method</Text>
                <Text style={styles.metaVal}>{invoice.paymentMethod}</Text>
              </View>
            )}
          </View>
        </View>

        {/* Line Items */}
        <Text style={styles.sectionTitle}>Line Items</Text>
        <View style={styles.card}>
          {(invoice.items || []).map((item, idx) => (
            <View key={idx} style={[styles.itemRow, idx > 0 && styles.itemBorder]}>
              <View style={styles.itemLeft}>
                <Text style={styles.itemDesc}>{item.description || 'Product / Service'}</Text>
                <Text style={styles.itemQty}>
                  Qty: {item.quantity || 1} × {formatCurrency(item.unitPrice || 0)}
                </Text>
              </View>
              <Text style={styles.itemTotal}>
                {formatCurrency((item.quantity || 1) * (item.unitPrice || 0))}
              </Text>
            </View>
          ))}
          {(!invoice.items || invoice.items.length === 0) && (
            <Text style={styles.emptyItemsText}>No itemized lines</Text>
          )}
        </View>

        {/* Totals Summary */}
        <Text style={styles.sectionTitle}>Financial Breakdown</Text>
        <View style={styles.card}>
          <View style={styles.summaryRow}>
            <Text style={styles.summaryLabel}>Subtotal</Text>
            <Text style={styles.summaryVal}>{formatCurrency(invoice.subtotal || invoice.total || 0)}</Text>
          </View>

          {invoice.tax ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>VAT / Tax</Text>
              <Text style={styles.summaryVal}>{formatCurrency(invoice.tax)}</Text>
            </View>
          ) : null}

          {invoice.discount ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Discount</Text>
              <Text style={[styles.summaryVal, { color: '#ef4444' }]}>
                -{formatCurrency(invoice.discount)}
              </Text>
            </View>
          ) : null}

          {invoice.timbreFiscal ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Timbre Fiscal</Text>
              <Text style={styles.summaryVal}>{formatCurrency(invoice.timbreFiscal)}</Text>
            </View>
          ) : null}

          {invoice.applyRS && invoice.rsAmount ? (
            <View style={styles.summaryRow}>
              <Text style={styles.summaryLabel}>Retenue à la Source ({invoice.rsRate ?? 1.5}%)</Text>
              <Text style={[styles.summaryVal, { color: Colors.statusDangerText }]}>
                -{formatCurrency(invoice.rsAmount)}
              </Text>
            </View>
          ) : null}

          <View style={styles.divider} />

          <View style={styles.summaryRow}>
            <Text style={styles.totalLabel}>
              {invoice.netToPay !== undefined ? 'Net à Payer' : 'Grand Total'}
            </Text>
            <Text style={styles.totalVal}>
              {formatCurrency(invoice.netToPay ?? invoice.total ?? 0)}
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* Floating Action Button */}
      <View style={styles.bottomBar}>
        <TouchableOpacity 
          style={styles.shareFab} 
          onPress={handleShare}
          disabled={sharing}
        >
          {sharing ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <>
              <Ionicons name="share-outline" size={20} color="#ffffff" />
              <Text style={styles.shareFabText}>Export & Share PDF</Text>
            </>
          )}
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  content: {
    padding: 16,
    paddingBottom: 100,
  },
  centerBox: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  loadingText: {
    color: colors.textSecondary,
    marginTop: 12,
    fontSize: 14,
  },
  notFoundTitle: {
    color: colors.textPrimary,
    fontSize: 18,
    fontWeight: '700',
    marginTop: 12,
  },
  headerCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 16,
    padding: 18,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: 20,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 16,
  },
  invNumber: {
    fontSize: 13,
    color: Colors.primary,
    fontWeight: '700',
  },
  clientName: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
    marginTop: 2,
  },
  statusBadge: {
    backgroundColor: Colors.primarySubtle,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  statusText: {
    color: Colors.primary,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  datesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    backgroundColor: colors.bgCanvas,
    borderRadius: 12,
    padding: 12,
  },
  metaLabel: {
    fontSize: 10,
    color: colors.textSecondary,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  metaVal: {
    fontSize: 12,
    color: Colors.textPrimary,
    fontWeight: '700',
    marginTop: 2,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
    marginBottom: 10,
  },
  card: {
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: 20,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
  },
  itemBorder: {
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  itemLeft: {
    flex: 1,
    marginRight: 12,
  },
  itemDesc: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  itemQty: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  itemTotal: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.primary,
  },
  emptyItemsText: {
    color: colors.textSecondary,
    fontSize: 13,
    textAlign: 'center',
    paddingVertical: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 6,
  },
  summaryLabel: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  summaryVal: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  divider: {
    height: 1,
    backgroundColor: Colors.borderSubtle,
    marginVertical: 10,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  totalVal: {
    fontSize: 18,
    fontWeight: '800',
    color: Colors.statusPaidText,
  },
  bottomBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.bgCanvas,
    padding: 16,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  shareFab: {
    flexDirection: 'row',
    backgroundColor: Colors.primary,
    height: 52,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: Colors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 10,
    elevation: 6,
  },
  shareFabText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
    marginLeft: 8,
  },
});

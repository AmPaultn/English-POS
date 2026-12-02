import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  RefreshControl,
  ActivityIndicator,
  Image,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '../../src/context/auth-context';
import { useSite } from '../../src/context/site-context';
import { getDashboardMetrics, DashboardMetrics } from '../../src/services/dashboard';
import { FormattedCurrency } from '../../src/components/formatted-currency';
import { colors, Colors } from '../../src/theme';

type PeriodType = 'today' | 'week' | 'month' | 'all';

export default function DashboardScreen() {
  const router = useRouter();
  const { user, signOut } = useAuth();
  const { db, currentSite } = useSite();
  const [period, setPeriod] = useState<PeriodType>('month');
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const loadData = useCallback(
    async (selectedPeriod: PeriodType) => {
      try {
        const data = await getDashboardMetrics(selectedPeriod, db);
        setMetrics(data);
      } catch (err) {
        console.error('Failed to load dashboard metrics:', err);
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [db]
  );

  useEffect(() => {
    setLoading(true);
    loadData(period);
  }, [period, currentSite, loadData]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData(period);
  };

  const isNetPositive = (metrics?.netMargin || 0) >= 0;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} />
      }
    >
      {/* Top Welcome & User Bar */}
      <View style={styles.userBar}>
        <View style={styles.userBarLeft}>
          <Image
            source={require('../../assets/logo.png')}
            style={styles.headerLogo}
            resizeMode="contain"
          />
          <View>
            <Text style={styles.greetingText}>Welcome Admin</Text>
            <Text style={styles.emailText}>{user?.email || 'Logged in'}</Text>
          </View>
        </View>
        <TouchableOpacity style={styles.logoutBtn} onPress={signOut}>
          <Ionicons name="log-out-outline" size={20} color={colors.statusDangerText} />
        </TouchableOpacity>
      </View>

      {/* Full-width Period Segmented Control (#D8DBE9 track, #FFFFFF active pill) */}
      <View style={styles.periodRow}>
        {(['today', 'week', 'month', 'all'] as PeriodType[]).map((p) => {
          const labels: Record<PeriodType, string> = {
            today: 'Today',
            week: 'Week',
            month: 'Month',
            all: 'All Time',
          };
          const isActive = period === p;
          return (
            <TouchableOpacity
              key={p}
              style={[styles.periodPill, isActive && styles.periodPillActive]}
              onPress={() => setPeriod(p)}
            >
              <Text style={[styles.periodPillText, isActive && styles.periodPillTextActive]}>
                {labels[p]}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {loading && !refreshing ? (
        <View style={styles.loaderBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loaderText}>Calculating metrics...</Text>
        </View>
      ) : (
        <>
          {/* Main Net Margin Hero Card (#060606 obsidian canvas) */}
          <View style={[styles.heroCard, !isNetPositive && styles.heroCardNegative]}>
            <View style={styles.heroCardHeader}>
              <Text style={styles.heroNetLabel}>NET FINANCIAL MARGIN</Text>
              <View
                style={[
                  styles.marginBadge,
                  isNetPositive ? styles.marginBadgePositive : styles.marginBadgeNegative,
                ]}
              >
                <Ionicons
                  name={isNetPositive ? 'arrow-up' : 'arrow-down'}
                  size={12}
                  color={isNetPositive ? colors.statusPaidText : colors.statusDangerText}
                />
                <Text
                  style={[
                    styles.marginBadgeText,
                    { color: isNetPositive ? colors.statusPaidText : colors.statusDangerText },
                  ]}
                >
                  {isNetPositive ? 'Positive Margin' : 'Deficit Warning'}
                </Text>
              </View>
            </View>

            <View style={{ marginVertical: 6 }}>
              <FormattedCurrency
                amount={metrics?.netMargin || 0}
                integerStyle={{ color: '#ffffff', fontSize: 32, fontWeight: '800' }}
                fractionStyle={{ color: '#D8DBE9', fontSize: 16 }}
              />
            </View>

            <Text style={styles.heroSubtext}>
              Total recognized income minus all operational expenses for this period
            </Text>
          </View>

          {/* Income & Expenses Side by Side with stacked count badges */}
          <View style={styles.statsTwoCol}>
            {/* Total Income */}
            <View style={styles.statCard}>
              <View style={styles.statBadgeRow}>
                <View style={styles.incomeIconCircle}>
                  <Ionicons name="trending-up" size={16} color={colors.statusPaidText} />
                </View>
                <View style={styles.countBadgeIncome}>
                  <Text style={styles.countBadgeIncomeText}>{metrics?.salesCount || 0} sales</Text>
                </View>
              </View>
              <Text style={styles.statLabel}>Total Income</Text>
              <View style={{ marginTop: 4 }}>
                <FormattedCurrency
                  amount={metrics?.totalIncome || 0}
                  integerStyle={{ color: colors.statusPaidText, fontSize: 18, fontWeight: '800' }}
                  fractionStyle={{ color: colors.textSecondary, fontSize: 11 }}
                />
              </View>
            </View>

            {/* Total Expenses */}
            <View style={styles.statCard}>
              <View style={styles.statBadgeRow}>
                <View style={styles.expenseIconCircle}>
                  <Ionicons name="trending-down" size={16} color={colors.statusDangerText} />
                </View>
                <View style={styles.countBadgeExpense}>
                  <Text style={styles.countBadgeExpenseText}>
                    {metrics?.expensesCount || 0} debits
                  </Text>
                </View>
              </View>
              <Text style={styles.statLabel}>Total Expenses</Text>
              <View style={{ marginTop: 4 }}>
                <FormattedCurrency
                  amount={metrics?.totalExpenses || 0}
                  integerStyle={{ color: colors.statusDangerText, fontSize: 18, fontWeight: '800' }}
                  fractionStyle={{ color: colors.textSecondary, fontSize: 11 }}
                />
              </View>
            </View>
          </View>

          {/* Pending Reimbursements Alert Banner */}
          {(metrics?.pendingReimbursementsCount || 0) > 0 && (
            <TouchableOpacity
              style={styles.pendingBanner}
              onPress={() => router.push('/(tabs)/expenses')}
              activeOpacity={0.85}
            >
              <View style={styles.pendingBannerLeft}>
                <View style={styles.pendingIconCircle}>
                  <Ionicons name="time-outline" size={18} color={Colors.statusOwedText} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.pendingBannerTitle}>
                    {metrics!.pendingReimbursementsCount} Pending Reimbursement
                    {metrics!.pendingReimbursementsCount === 1 ? '' : 's'}
                  </Text>
                  <Text style={styles.pendingBannerSub}>
                    Tap to review and settle owed staff/owner expenses
                  </Text>
                </View>
              </View>
              <FormattedCurrency
                amount={metrics!.pendingReimbursementsTotal}
                integerStyle={{ color: Colors.statusOwedText, fontSize: 15, fontWeight: '800' }}
                fractionStyle={{ color: Colors.statusOwedText, fontSize: 11 }}
              />
            </TouchableOpacity>
          )}

          {/* Account Balances Section (Horizontal Ledger Rows with Left-Border Accents) */}
          <Text style={styles.sectionTitle}>Account Balances (Ledger)</Text>

          <View style={styles.ledgerCard}>
            {/* Cash Box Register Row (Sage green left-border accent) */}
            <View style={[styles.ledgerRow, styles.ledgerRowCash]}>
              <View style={styles.ledgerLeft}>
                <View style={styles.ledgerIconCash}>
                  <Ionicons name="cash-outline" size={20} color={colors.statusPaidText} />
                </View>
                <View>
                  <Text style={styles.accountName}>Cash Box Register</Text>
                  <Text style={styles.accountDesc}>Physical drawer cash on hand</Text>
                </View>
              </View>
              <FormattedCurrency
                amount={metrics?.cashBoxBalance || 0}
                integerStyle={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}
                fractionStyle={{ color: colors.textSecondary, fontSize: 11 }}
              />
            </View>

            <View style={styles.divider} />

            {/* Bank Account Row (Primary indigo left-border accent) */}
            <View style={[styles.ledgerRow, styles.ledgerRowBank]}>
              <View style={styles.ledgerLeft}>
                <View style={styles.ledgerIconBank}>
                  <Ionicons name="card-outline" size={20} color={colors.primary} />
                </View>
                <View>
                  <Text style={styles.accountName}>Bank Account</Text>
                  <Text style={styles.accountDesc}>Reconciled bank ledger balance</Text>
                </View>
              </View>
              <FormattedCurrency
                amount={metrics?.bankBalance || 0}
                integerStyle={{ color: colors.textPrimary, fontSize: 15, fontWeight: '700' }}
                fractionStyle={{ color: colors.textSecondary, fontSize: 11 }}
              />
            </View>
          </View>

          {/* Quick Action Buttons */}
          <Text style={styles.sectionTitle}>Quick Actions</Text>
          <View style={styles.actionsRow}>
            <TouchableOpacity
              style={[styles.actionBtn, styles.actionBtnPrimary]}
              onPress={() => router.push('/(tabs)/sales')}
            >
              <Ionicons name="cart-outline" size={18} color="#ffffff" />
              <Text style={styles.actionBtnPrimaryText}>Open POS Register</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.actionBtn, styles.actionBtnSecondary]}
              onPress={() => router.push('/(tabs)/expenses')}
            >
              <Ionicons name="receipt-outline" size={18} color={colors.primary} />
              <Text style={styles.actionBtnSecondaryText}>Log Business Expense</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  userBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: colors.borderSubtle,
  },
  userBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  headerLogo: {
    width: 38,
    height: 38,
    borderRadius: 10,
    marginRight: 12,
  },
  greetingText: {
    fontSize: 20,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  emailText: {
    fontSize: 13,
    color: colors.textSecondary,
    marginTop: 2,
  },
  logoutBtn: {
    padding: 8,
    borderRadius: 8,
    backgroundColor: colors.statusDangerBg,
    borderWidth: 1,
    borderColor: colors.statusDangerBorder,
  },
  periodRow: {
    flexDirection: 'row',
    backgroundColor: colors.bgSurfaceSubtle,
    borderRadius: 12,
    padding: 4,
    marginBottom: 18,
  },
  periodPill: {
    flex: 1,
    paddingVertical: 8,
    alignItems: 'center',
    borderRadius: 8,
  },
  periodPillActive: {
    backgroundColor: colors.bgCard,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
    elevation: 2,
  },
  periodPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  periodPillTextActive: {
    color: colors.textPrimary,
    fontWeight: '700',
  },
  loaderBox: {
    padding: 40,
    alignItems: 'center',
  },
  loaderText: {
    color: colors.textSecondary,
    marginTop: 12,
    fontSize: 14,
  },
  heroCard: {
    backgroundColor: colors.bgHeroDark,
    borderRadius: 16,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: colors.bgHeroDark,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  heroCardNegative: {
    borderWidth: 2,
    borderColor: colors.statusDangerText,
  },
  heroCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  heroNetLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: '#D8DBE9',
    letterSpacing: 0.8,
  },
  marginBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 12,
  },
  marginBadgePositive: {
    backgroundColor: colors.statusPaidBg,
  },
  marginBadgeNegative: {
    backgroundColor: colors.statusDangerBg,
  },
  marginBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    marginLeft: 4,
  },
  heroSubtext: {
    fontSize: 12,
    color: '#A3A8A6',
    marginTop: 4,
  },
  statsTwoCol: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  statCard: {
    flex: 1,
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  statBadgeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  incomeIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.statusPaidBg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  expenseIconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.statusDangerBg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  countBadgeIncome: {
    backgroundColor: colors.statusPaidBg,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  countBadgeIncomeText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.statusPaidText,
  },
  countBadgeExpense: {
    backgroundColor: colors.statusDangerBg,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  countBadgeExpenseText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.statusDangerText,
  },
  statLabel: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: colors.textPrimary,
    marginBottom: 12,
    marginTop: 4,
  },
  ledgerCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginBottom: 16,
  },
  ledgerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 8,
    paddingLeft: 10,
  },
  ledgerRowCash: {
    borderLeftWidth: 3,
    borderLeftColor: colors.sage,
  },
  ledgerRowBank: {
    borderLeftWidth: 3,
    borderLeftColor: colors.primary,
  },
  ledgerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  ledgerIconCash: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.statusPaidBg,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  ledgerIconBank: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: colors.primarySubtle,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
  },
  accountName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  accountDesc: {
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 1,
  },
  divider: {
    height: 1,
    backgroundColor: colors.borderSubtle,
    marginVertical: 8,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  actionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 14,
    borderRadius: 12,
  },
  actionBtnPrimary: {
    backgroundColor: colors.primary,
  },
  actionBtnPrimaryText: {
    color: '#ffffff',
    fontWeight: '700',
    fontSize: 13,
    marginLeft: 6,
  },
  actionBtnSecondary: {
    backgroundColor: colors.primarySubtle,
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  actionBtnSecondaryText: {
    color: colors.primary,
    fontWeight: '700',
    fontSize: 13,
    marginLeft: 6,
  },
  pendingBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: Colors.statusOwedBg,
    borderWidth: 1,
    borderColor: Colors.statusOwedBorder,
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
  },
  pendingBannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    marginRight: 10,
  },
  pendingIconCircle: {
    width: 34,
    height: 34,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 10,
    borderWidth: 1,
    borderColor: Colors.statusOwedBorder,
  },
  pendingBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.statusOwedText,
  },
  pendingBannerSub: {
    fontSize: 11,
    color: Colors.textSecondary,
    marginTop: 2,
  },
});

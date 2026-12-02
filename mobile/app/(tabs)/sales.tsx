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
  Platform,
  KeyboardAvoidingView
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSite } from '../../src/context/site-context';
import { ProductItem, getProducts, getProductPlaceholderIcon } from '../../src/services/products';
import { MemberItem, getMembers } from '../../src/services/members';
import { recordSale, getRecentSales, getCashboxSummary, CashboxSummary } from '../../src/services/sales';
import { Sale, SaleItem } from '../../src/types';
import { formatCurrency, formatDateTime } from '../../src/utils/format';
import { FormattedCurrency } from '../../src/components/formatted-currency';
import { useToast } from '../../src/context/toast-context';
import { colors, Colors } from '../../src/theme';

type ViewMode = 'catalog' | 'history';

export default function SalesPosScreen() {
  const { db, currentSite } = useSite();
  const { showToast } = useToast();
  const [viewMode, setViewMode] = useState<ViewMode>('catalog');
  
  // Products & Cart
  const [products, setProducts] = useState<ProductItem[]>([]);
  const [members, setMembers] = useState<MemberItem[]>([]);
  const [cart, setCart] = useState<SaleItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  
  // Cashbox & Sales history
  const [cashbox, setCashbox] = useState<CashboxSummary | null>(null);
  const [salesHistory, setSalesHistory] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [imageErrors, setImageErrors] = useState<Record<string, boolean>>({});

  // Checkout modal
  const [checkoutModalOpen, setCheckoutModalOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState<MemberItem | null>(null);
  const [memberSearch, setMemberSearch] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Card' | 'Bank Transfer'>('Cash');
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Manual Quick Sale Modal
  const [manualModalOpen, setManualModalOpen] = useState(false);
  const [manualAmount, setManualAmount] = useState('');
  const [manualDesc, setManualDesc] = useState('');

  const loadData = useCallback(async () => {
    try {
      const [prods, mems, hist, cb] = await Promise.all([
        getProducts(db),
        getMembers(db),
        getRecentSales(30, db),
        getCashboxSummary(db),
      ]);
      setProducts(prods);
      setMembers(mems);
      setSalesHistory(hist);
      setCashbox(cb);
    } catch (err) {
      console.error('Failed to load POS data:', err);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [db]);

  useEffect(() => {
    setLoading(true);
    loadData();
  }, [loadData, currentSite]);

  const onRefresh = () => {
    setRefreshing(true);
    loadData();
  };

  // Categories extraction
  const categories = useMemo(() => {
    const set = new Set<string>();
    products.forEach(p => {
      if (p.type) set.add(p.type);
    });
    return ['All', ...Array.from(set)];
  }, [products]);

  // Filtered products
  const filteredProducts = useMemo(() => {
    return products.filter(p => {
      const matchesCat = selectedCategory === 'All' || p.type === selectedCategory;
      const matchesSearch = !searchQuery.trim() || 
        p.name.toLowerCase().includes(searchQuery.toLowerCase().trim());
      return matchesCat && matchesSearch;
    });
  }, [products, selectedCategory, searchQuery]);

  // Cart Management
  const handleAddToCart = (product: ProductItem) => {
    setCart(prev => {
      const existing = prev.find(item => item.productId === product.id);
      if (existing) {
        return prev.map(item => 
          item.productId === product.id 
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          price: product.price,
          quantity: 1,
        }
      ];
    });
  };

  const handleUpdateCartQty = (productId: string | undefined, delta: number) => {
    if (!productId) return;
    setCart(prev => {
      return prev
        .map(item => {
          if (item.productId === productId) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean) as SaleItem[];
    });
  };

  const cartTotal = useMemo(() => {
    return cart.reduce((acc, item) => acc + item.price * item.quantity, 0);
  }, [cart]);

  const cartItemCount = useMemo(() => {
    return cart.reduce((acc, item) => acc + item.quantity, 0);
  }, [cart]);

  // Filtered members for checkout picker
  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    const list = members.filter(m => !(m.email || '').includes('@guest.local'));
    if (!q) return list;
    return list.filter(
      m =>
        (m.name || '').toLowerCase().includes(q) ||
        (m.phone || '').toLowerCase().includes(q) ||
        (m.email || '').toLowerCase().includes(q)
    );
  }, [members, memberSearch]);

  // Checkout submission
  const handleCompleteSale = async () => {
    if (cart.length === 0) return;
    setIsSubmitting(true);
    try {
      const desc = cart.map(i => `${i.name} (x${i.quantity})`).join(', ');
      await recordSale({
        amount: cartTotal,
        description: desc,
        paymentMethod,
        memberId: selectedMember?.id,
        memberName: selectedMember?.name || 'Walk-in Guest',
        phone: selectedMember?.phone,
        cart,
      }, db);

      Alert.alert('Sale Completed!', `Total: ${formatCurrency(cartTotal)} via ${paymentMethod}`);
      setCart([]);
      setSelectedMember(null);
      setMemberSearch('');
      setPaymentMethod('Cash');
      setCheckoutModalOpen(false);
      loadData();
    } catch (err: any) {
      console.error('Checkout failed:', err);
      Alert.alert('Checkout Error', err.message || 'Could not complete sale.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Manual sale submission
  const handleManualSale = async () => {
    const amt = parseFloat(manualAmount);
    if (isNaN(amt) || amt <= 0) {
      Alert.alert('Invalid Amount', 'Please enter a valid amount.');
      return;
    }
    setIsSubmitting(true);
    try {
      await recordSale({
        amount: amt,
        description: manualDesc.trim() || 'Quick Cash Sale',
        paymentMethod: 'Cash',
        memberName: 'Walk-in Guest',
      }, db);
      Alert.alert('Quick Sale Logged', `Logged ${formatCurrency(amt)}`);
      setManualAmount('');
      setManualDesc('');
      setManualModalOpen(false);
      loadData();
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to record sale');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Product Tile Renderer
  const renderProductTile = ({ item }: { item: ProductItem }) => {
    const iconConfig = getProductPlaceholderIcon(item.name, item.type);
    const inCart = cart.find(c => c.productId === item.id);
    const hasValidImage = !!item.imageUrl && !imageErrors[item.id];

    return (
      <TouchableOpacity 
        style={[styles.productCard, inCart && styles.productCardInCart]} 
        onPress={() => handleAddToCart(item)}
        activeOpacity={0.7}
      >
        {/* Product Image or Category Illustration */}
        <View style={styles.imageWrapper}>
          {hasValidImage ? (
            <Image 
              source={{ uri: item.imageUrl }} 
              style={styles.productImg} 
              onError={() => setImageErrors(prev => ({ ...prev, [item.id]: true }))}
            />
          ) : (
            <View style={[styles.placeholderBadge, { backgroundColor: iconConfig.bg }]}>
              <Text style={styles.placeholderEmoji}>{iconConfig.emoji}</Text>
              <Ionicons name={iconConfig.name} size={15} color={iconConfig.color} style={{ marginTop: 2 }} />
            </View>
          )}

          {inCart && (
            <View style={styles.cartCountBadge}>
              <Text style={styles.cartCountText}>{inCart.quantity}</Text>
            </View>
          )}
        </View>

        {/* Product Details */}
        <View style={styles.productInfo}>
          <Text style={styles.productName} numberOfLines={2}>{item.name}</Text>
          <View style={styles.priceRow}>
            <Text style={styles.productPrice}>{formatCurrency(item.price)}</Text>
            {item.trackStock && (
              <Text style={[styles.stockText, (item.stockCount || 0) <= 0 && styles.textRed]}>
                {(item.stockCount || 0) > 0 ? `${item.stockCount} left` : 'Out'}
              </Text>
            )}
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View style={styles.container}>
      {/* Cashbox Status Banner */}
      <View style={styles.cashboxBanner}>
        <View style={styles.cashboxLeft}>
          <Ionicons name="cash" size={20} color="#34d399" />
          <View style={{ marginLeft: 8 }}>
            <Text style={styles.cashboxLabel}>Cash in Drawer</Text>
            <Text style={styles.cashboxAmount}>{formatCurrency(cashbox?.cashInDrawer || 0)}</Text>
          </View>
        </View>

        <View style={styles.cashboxRight}>
          <TouchableOpacity 
            style={styles.quickSaleBtn} 
            onPress={() => setManualModalOpen(true)}
          >
            <Ionicons name="flash" size={14} color="#f59e0b" />
            <Text style={styles.quickSaleText}>Quick Cash</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Mode Switcher Tabs */}
      <View style={styles.modeTabsRow}>
        <TouchableOpacity 
          style={[styles.modeTab, viewMode === 'catalog' && styles.modeTabActive]} 
          onPress={() => setViewMode('catalog')}
        >
          <Ionicons 
            name="grid-outline" 
            size={16} 
            color={viewMode === 'catalog' ? '#0f172a' : '#94a3b8'} 
          />
          <Text style={[styles.modeTabText, viewMode === 'catalog' && styles.modeTabTextActive]}>
            POS Menu Catalog
          </Text>
        </TouchableOpacity>

        <TouchableOpacity 
          style={[styles.modeTab, viewMode === 'history' && styles.modeTabActive]} 
          onPress={() => setViewMode('history')}
        >
          <Ionicons 
            name="time-outline" 
            size={16} 
            color={viewMode === 'history' ? '#0f172a' : '#94a3b8'} 
          />
          <Text style={[styles.modeTabText, viewMode === 'history' && styles.modeTabTextActive]}>
            Sales History
          </Text>
        </TouchableOpacity>
      </View>

      {viewMode === 'catalog' ? (
        <>
          {/* Search & Category Pills */}
          <View style={styles.searchBarWrapper}>
            <Ionicons name="search" size={18} color="#64748b" style={{ marginRight: 8 }} />
            <TextInput
              style={styles.searchInput}
              placeholder="Search items, drinks, passes..."
              placeholderTextColor="#64748b"
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            {searchQuery.length > 0 && (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <Ionicons name="close-circle" size={18} color="#94a3b8" />
              </TouchableOpacity>
            )}
          </View>

          {/* Category Filter Horizontal Scroll */}
          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false} 
            style={styles.catScroll}
            contentContainerStyle={styles.catScrollContent}
          >
            {categories.map(cat => {
              const isSelected = selectedCategory === cat;
              return (
                <TouchableOpacity
                  key={cat}
                  style={[styles.catPill, isSelected && styles.catPillActive]}
                  onPress={() => setSelectedCategory(cat)}
                  activeOpacity={0.7}
                >
                  <Text style={[styles.catPillText, isSelected && styles.catPillTextActive]}>
                    {cat}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Product Grid */}
          {loading && !refreshing ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color="#38bdf8" />
              <Text style={styles.loadingText}>Loading POS catalog...</Text>
            </View>
          ) : (
            <FlatList
              data={filteredProducts}
              keyExtractor={item => item.id}
              renderItem={renderProductTile}
              numColumns={2}
              columnWrapperStyle={styles.gridRow}
              contentContainerStyle={styles.gridContent}
              refreshControl={
                <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#38bdf8" />
              }
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <Ionicons name="cube-outline" size={48} color="#475569" />
                  <Text style={styles.emptyTitle}>No Products Found</Text>
                  <Text style={styles.emptySub}>No active products matching your filters.</Text>
                </View>
              }
            />
          )}

          {/* Floating Cart Checkout Bar */}
          {cart.length > 0 && (
            <View style={styles.cartBar}>
              <View style={styles.cartBarLeft}>
                <View style={styles.cartBadge}>
                  <Text style={styles.cartBadgeText}>{cartItemCount}</Text>
                </View>
                <View>
                  <Text style={styles.cartBarTotalLabel}>Total Due</Text>
                  <Text style={styles.cartBarTotal}>{formatCurrency(cartTotal)}</Text>
                </View>
              </View>

              <TouchableOpacity 
                style={styles.checkoutBtn}
                onPress={() => setCheckoutModalOpen(true)}
              >
                <Text style={styles.checkoutBtnText}>Checkout</Text>
                <Ionicons name="arrow-forward" size={18} color="#ffffff" style={{ marginLeft: 6 }} />
              </TouchableOpacity>
            </View>
          )}
        </>
      ) : (
        /* History View */
        <FlatList
          data={salesHistory}
          keyExtractor={item => item.id || Math.random().toString()}
          contentContainerStyle={{ padding: 16, paddingBottom: 40 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#38bdf8" />
          }
          renderItem={({ item }) => (
            <View style={styles.historyCard}>
              <View style={styles.histTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.histClient}>{item.memberName || 'Walk-in Guest'}</Text>
                  <Text style={styles.histDesc}>{item.description}</Text>
                </View>
                <Text style={styles.histAmount}>+{formatCurrency(item.amount)}</Text>
              </View>
              <View style={styles.histBottom}>
                <View style={styles.methodTag}>
                  <Text style={styles.methodTagText}>{item.paymentMethod || 'Cash'}</Text>
                </View>
                <Text style={styles.histDate}>{formatDateTime(item.timestamp)}</Text>
              </View>
            </View>
          )}
          ListEmptyComponent={
            <View style={styles.emptyBox}>
              <Ionicons name="cart-outline" size={48} color="#475569" />
              <Text style={styles.emptyTitle}>No Sales Yet</Text>
            </View>
          }
        />
      )}

      {/* Checkout Drawer Modal */}
      <Modal
        visible={checkoutModalOpen}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setCheckoutModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.checkoutModal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Current Sale Cart</Text>
              <TouchableOpacity onPress={() => setCheckoutModalOpen(false)}>
                <Ionicons name="close-circle" size={26} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            {/* Cart Items List */}
            <ScrollView style={{ maxHeight: 200, marginBottom: 12 }}>
              {cart.map(item => (
                <View key={item.productId} style={styles.cartItemRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cartItemName}>{item.name}</Text>
                    <Text style={styles.cartItemPrice}>{formatCurrency(item.price)} each</Text>
                  </View>
                  <View style={styles.qtyControl}>
                    <TouchableOpacity 
                      style={styles.qtyBtn} 
                      onPress={() => handleUpdateCartQty(item.productId, -1)}
                    >
                      <Ionicons name="remove" size={14} color={Colors.textPrimary} />
                    </TouchableOpacity>
                    <Text style={styles.qtyNumber}>{item.quantity}</Text>
                    <TouchableOpacity 
                      style={styles.qtyBtn} 
                      onPress={() => handleUpdateCartQty(item.productId, 1)}
                    >
                      <Ionicons name="add" size={14} color={Colors.textPrimary} />
                    </TouchableOpacity>
                  </View>
                  <Text style={styles.cartItemSubtotal}>
                    {formatCurrency(item.price * item.quantity)}
                  </Text>
                </View>
              ))}
            </ScrollView>

            {/* Customer Picker with Search */}
            <Text style={styles.fieldLabel}>Customer / Member</Text>
            <View style={styles.memberSearchBox}>
              <Ionicons name="search" size={14} color={Colors.textSecondary} style={{ marginRight: 6 }} />
              <TextInput
                style={styles.memberSearchInput}
                placeholder="Search customer by name or phone..."
                placeholderTextColor={Colors.textSecondary}
                value={memberSearch}
                onChangeText={setMemberSearch}
              />
              {memberSearch.length > 0 && (
                <TouchableOpacity onPress={() => setMemberSearch('')}>
                  <Ionicons name="close-circle" size={15} color={Colors.textSecondary} />
                </TouchableOpacity>
              )}
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 14 }}>
              <TouchableOpacity
                style={[styles.memberPill, !selectedMember && styles.memberPillActive]}
                onPress={() => setSelectedMember(null)}
              >
                <Text style={[styles.memberPillText, !selectedMember && styles.textWhite]}>
                  Walk-in Guest
                </Text>
              </TouchableOpacity>
              {filteredMembers.map(m => {
                const isSelected = selectedMember?.id === m.id;
                return (
                  <TouchableOpacity
                    key={m.id}
                    style={[styles.memberPill, isSelected && styles.memberPillActive]}
                    onPress={() => setSelectedMember(m)}
                  >
                    <Text style={[styles.memberPillText, isSelected && styles.textWhite]}>
                      {m.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>

            {/* Payment Method Selector */}
            <Text style={styles.fieldLabel}>Payment Method</Text>
            <View style={styles.methodRow}>
              {(['Cash', 'Card', 'Bank Transfer'] as const).map(method => {
                const isSelected = paymentMethod === method;
                return (
                  <TouchableOpacity
                    key={method}
                    style={[styles.methodPill, isSelected && styles.methodPillActive]}
                    onPress={() => setPaymentMethod(method)}
                  >
                    <Ionicons 
                      name={method === 'Cash' ? 'cash-outline' : method === 'Card' ? 'card-outline' : 'business-outline'} 
                      size={16} 
                      color={isSelected ? '#ffffff' : '#94a3b8'} 
                      style={{ marginBottom: 4 }}
                    />
                    <Text style={[styles.methodPillText, isSelected && styles.textWhite]}>
                      {method}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            {/* Total & Final Button */}
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total Due</Text>
              <Text style={styles.totalValue}>{formatCurrency(cartTotal)}</Text>
            </View>

            <TouchableOpacity
              style={[styles.payBtn, isSubmitting && { opacity: 0.6 }]}
              onPress={handleCompleteSale}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.payBtnText}>Complete & Collect Payment</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Manual Quick Cash Modal */}
      <Modal
        visible={manualModalOpen}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setManualModalOpen(false)}
      >
        <KeyboardAvoidingView 
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.modalBackdrop}
        >
          <View style={styles.checkoutModal}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Quick Cash Sale</Text>
              <TouchableOpacity onPress={() => setManualModalOpen(false)}>
                <Ionicons name="close-circle" size={26} color="#94a3b8" />
              </TouchableOpacity>
            </View>

            <Text style={styles.fieldLabel}>Amount (TND) *</Text>
            <TextInput
              style={styles.amountBigInput}
              placeholder="0.000"
              placeholderTextColor="#64748b"
              keyboardType="decimal-pad"
              value={manualAmount}
              onChangeText={setManualAmount}
              autoFocus
            />

            <Text style={styles.fieldLabel}>Description (Optional)</Text>
            <TextInput
              style={styles.descInput}
              placeholder="e.g. 2 Coffees + Snack"
              placeholderTextColor="#64748b"
              value={manualDesc}
              onChangeText={setManualDesc}
            />

            <TouchableOpacity 
              style={styles.payBtn}
              onPress={handleManualSale}
              disabled={isSubmitting}
            >
              {isSubmitting ? (
                <ActivityIndicator color="#ffffff" />
              ) : (
                <Text style={styles.payBtnText}>Confirm Cash Received</Text>
              )}
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bgCanvas,
  },
  cashboxBanner: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.bgCard,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  cashboxLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cashboxLabel: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  cashboxAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.statusPaidText,
  },
  cashboxRight: {
    flexDirection: 'row',
  },
  quickSaleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(245, 158, 11, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(245, 158, 11, 0.4)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
  },
  quickSaleText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#f59e0b',
    marginLeft: 4,
  },
  modeTabsRow: {
    flexDirection: 'row',
    backgroundColor: colors.bgCanvas,
    padding: 12,
    paddingBottom: 6,
  },
  modeTab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    backgroundColor: colors.bgCard,
    borderRadius: 10,
    marginHorizontal: 4,
  },
  modeTabActive: {
    backgroundColor: Colors.primary,
  },
  modeTabText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
    marginLeft: 6,
  },
  modeTabTextActive: {
    color: '#ffffff',
  },
  searchBarWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgCard,
    marginHorizontal: 16,
    marginTop: 8,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 44,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  searchInput: {
    flex: 1,
    color: colors.textPrimary,
    fontSize: 14,
  },
  catScroll: {
    marginVertical: 8,
    height: 48,
    flexGrow: 0,
  },
  catScrollContent: {
    paddingHorizontal: 16,
    alignItems: 'center',
  },
  catPill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: colors.bgCard,
    marginRight: 8,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    justifyContent: 'center',
    alignItems: 'center',
  },
  catPillActive: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  catPillText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textSecondary,
    includeFontPadding: false,
  },
  catPillTextActive: {
    color: '#ffffff',
  },
  gridContent: {
    paddingHorizontal: 12,
    paddingBottom: 110,
  },
  gridRow: {
    justifyContent: 'space-between',
  },
  productCard: {
    flex: 0.485,
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    padding: 10,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  productCardInCart: {
    borderColor: Colors.primary,
    borderWidth: 1.5,
    backgroundColor: Colors.primarySubtle,
  },
  imageWrapper: {
    width: '100%',
    height: 90,
    borderRadius: 10,
    overflow: 'hidden',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: colors.bgCanvas,
  },
  productImg: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  placeholderBadge: {
    width: 66,
    height: 66,
    borderRadius: 33,
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholderEmoji: {
    fontSize: 26,
    lineHeight: 30,
  },
  cartCountBadge: {
    position: 'absolute',
    top: 6,
    right: 6,
    backgroundColor: Colors.primary,
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cartCountText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
  },
  productInfo: {
    marginTop: 8,
  },
  productName: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textPrimary,
    minHeight: 34,
  },
  priceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
  },
  productPrice: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.statusPaidText,
  },
  stockText: {
    fontSize: 10,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  textRed: { color: Colors.statusDangerText },
  cartBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.bgCard,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  cartBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  cartBadge: {
    backgroundColor: '#38bdf8',
    width: 28,
    height: 28,
    borderRadius: 14,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  cartBadgeText: {
    color: '#0f172a',
    fontWeight: '800',
    fontSize: 14,
  },
  cartBarTotalLabel: {
    fontSize: 11,
    color: colors.textSecondary,
    fontWeight: '600',
  },
  cartBarTotal: {
    fontSize: 18,
    fontWeight: '800',
    color: colors.textPrimary,
  },
  checkoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#10b981',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
  },
  checkoutBtnText: {
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '800',
  },
  centerBox: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 30,
  },
  loadingText: {
    color: colors.textSecondary,
    marginTop: 12,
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
    marginTop: 4,
  },
  historyCard: {
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  histTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  histClient: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  histDesc: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: 2,
  },
  histAmount: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.statusPaidText,
  },
  histBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  methodTag: {
    backgroundColor: Colors.primarySubtle,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  methodTagText: {
    fontSize: 11,
    color: Colors.primary,
    fontWeight: '700',
  },
  histDate: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.7)',
    justifyContent: 'flex-end',
  },
  checkoutModal: {
    backgroundColor: colors.bgCard,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    maxHeight: '90%',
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
    color: colors.textPrimary,
  },
  cartItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: Colors.borderSubtle,
  },
  cartItemName: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.textPrimary,
  },
  cartItemPrice: {
    fontSize: 12,
    color: colors.textSecondary,
  },
  qtyControl: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgCanvas,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    padding: 4,
    marginHorizontal: 12,
  },
  qtyBtn: {
    padding: 4,
  },
  qtyNumber: {
    color: colors.textPrimary,
    fontWeight: '800',
    paddingHorizontal: 8,
    fontSize: 13,
  },
  cartItemSubtotal: {
    fontSize: 14,
    fontWeight: '800',
    color: Colors.primary,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    marginTop: 10,
    marginBottom: 6,
  },
  memberSearchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.bgCanvas,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    paddingHorizontal: 10,
    height: 36,
    marginBottom: 8,
  },
  memberSearchInput: {
    flex: 1,
    fontSize: 12,
    color: Colors.textPrimary,
  },
  memberPill: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: colors.bgCanvas,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    marginRight: 8,
  },
  memberPillActive: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  memberPillText: {
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  textWhite: { color: '#ffffff' },
  methodRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  methodPill: {
    flex: 0.31,
    backgroundColor: colors.bgCanvas,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
  },
  methodPillActive: {
    backgroundColor: '#2563eb',
    borderColor: '#2563eb',
  },
  methodPillText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: 1,
    borderTopColor: Colors.borderSubtle,
  },
  totalLabel: {
    fontSize: 16,
    fontWeight: '700',
    color: colors.textSecondary,
  },
  totalValue: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.statusPaidText,
  },
  payBtn: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    height: 48,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 10,
  },
  payBtnText: {
    color: '#ffffff',
    fontSize: 16,
    fontWeight: '800',
  },
  amountBigInput: {
    backgroundColor: colors.bgCanvas,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.borderSubtle,
    color: Colors.primary,
    fontSize: 24,
    fontWeight: '800',
    paddingHorizontal: 16,
    height: 56,
  },
  descInput: {
    backgroundColor: colors.bgCanvas,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    color: colors.textPrimary,
    fontSize: 14,
    paddingHorizontal: 14,
    height: 46,
    marginBottom: 16,
  },
});

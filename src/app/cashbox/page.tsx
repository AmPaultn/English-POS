'use client';

import { useState, useEffect, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Banknote, ShoppingCart, Users, Clock, X, LogOut, Search, Maximize, Minimize, Loader2, UserX, Calendar, Coffee, Package, Ticket, AlertTriangle, Printer, Camera, Sparkles, Landmark, Puzzle, CalendarDays, CalendarRange, CreditCard, MapPin, Sun, Moon, Settings2, Tag, Percent } from 'lucide-react';
import { APP_CONFIG } from '@/lib/app-config';
import type { Product, SaleItem, Member, Sale } from '@/lib/types';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { useSale } from '@/hooks/useSale';
import { useCollection } from '@/firebase';
import { useFirestore, useUser } from '@/firebase';
import { collection, query, doc, getDoc, where, limit, updateDoc, increment } from 'firebase/firestore';
import { useMemoFirebase } from '@/firebase';
import { SelectCustomerDialog } from '@/components/cashbox/select-customer-dialog';
import { useToast } from '@/hooks/use-toast';
import { PrintReceiptDialog } from '@/components/cashbox/print-receipt-dialog';
import { CashCountDialog } from '@/components/cashbox/cash-count-dialog';
import { ZReportDialog } from '@/components/cashbox/z-report-dialog';
import { BarcodeScanner } from '@/components/check-in/barcode-scanner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import type { CashboxSession, CashboxCheckpointType, Transaction } from '@/lib/types';
import { startOfDay, endOfDay } from 'date-fns';
import { useCashboxCheckpoints, formatCheckpointTime12h, timeToDecimalHours } from '@/lib/use-cashbox-checkpoints';
import { useDeskAreas } from '@/lib/use-desk-areas';


const getProductStyle = (product: Product) => {
    const styles: { [key: string]: { bg: string, border: string, text: string } } = {
      "Day Pass":       { bg: "bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 dark:hover:bg-blue-900/50",   border: "border-l-blue-500",   text: "text-blue-700 dark:text-blue-300" },
      "Week Pass":      { bg: "bg-sky-50 hover:bg-sky-100 dark:bg-sky-900/30 dark:hover:bg-sky-900/50",       border: "border-l-sky-500",    text: "text-sky-700 dark:text-sky-300" },
      "Two Week Pass":  { bg: "bg-cyan-50 hover:bg-cyan-100 dark:bg-cyan-900/30 dark:hover:bg-cyan-900/50",   border: "border-l-cyan-500",   text: "text-cyan-700 dark:text-cyan-300" },
      "Month Pass":     { bg: "bg-purple-50 hover:bg-purple-100 dark:bg-purple-900/30 dark:hover:bg-purple-900/50", border: "border-l-purple-500", text: "text-purple-700 dark:text-purple-300" },
      "Flex Pass":      { bg: "bg-indigo-50 hover:bg-indigo-100 dark:bg-indigo-900/30 dark:hover:bg-indigo-900/50", border: "border-l-indigo-500", text: "text-indigo-700 dark:text-indigo-300" },
      "Add-on":         { bg: "bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-900/30 dark:hover:bg-emerald-900/50", border: "border-l-emerald-500", text: "text-emerald-700 dark:text-emerald-300" },
      "Extras":         { bg: "bg-amber-50 hover:bg-amber-100 dark:bg-amber-900/30 dark:hover:bg-amber-900/50", border: "border-l-amber-500", text: "text-amber-700 dark:text-amber-300" },
      "Other":          { bg: "bg-gray-50 hover:bg-gray-100 dark:bg-gray-900/30 dark:hover:bg-gray-900/50",   border: "border-l-gray-400",   text: "text-gray-700 dark:text-gray-300" },
    };
    const key = product.type || "Other";
    return styles[key] || styles["Other"];
}

function ProductTile({ product, onAddToCart }: { product: Product, onAddToCart: (product: Product) => void }) {
    const style = getProductStyle(product);
    const isOutOfStock = product.trackStock && (product.stockCount || 0) <= 0;

    return (
        <button
            onClick={() => onAddToCart(product)}
            disabled={isOutOfStock}
            className={cn(
                "relative flex items-center justify-between rounded-lg border border-l-4 px-3 py-2.5 text-left transition-all duration-150 cursor-pointer active:scale-[0.97]",
                style.bg, style.border,
                isOutOfStock && "opacity-40 cursor-not-allowed",
            )}
        >
            <div className="flex-1 min-w-0 mr-2">
                <div className={cn("text-sm font-semibold truncate", style.text)}>{product.name}</div>
                {product.trackStock && (
                    <div className={cn("text-[10px] font-medium mt-0.5", (product.stockCount || 0) > 0 ? "text-muted-foreground" : "text-red-600")}>
                        {(product.stockCount || 0) > 0 ? `${product.stockCount} left` : 'Out of stock'}
                    </div>
                )}
            </div>
            <div className="text-sm font-bold text-black whitespace-nowrap">{product.price.toFixed(2)}</div>
        </button>
    )
}

function ProductSkeletonGrid() {
    return (
        <div className="space-y-4 animate-pulse">
            {[1, 2, 3].map(section => (
                <div key={section}>
                    <div className="h-4 bg-muted rounded w-20 mb-2"></div>
                    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2">
                        {Array.from({ length: section === 3 ? 6 : 4 }).map((_, i) => (
                            <div key={i} className="h-12 bg-muted rounded-lg"></div>
                        ))}
                    </div>
                </div>
            ))}
        </div>
    );
}

const tierOrder = ['Day Pass', 'Week Pass', 'Two Week Pass', 'Month Pass', 'Flex Pass', 'Add-on', 'Extras', 'Other'];

export default function CashboxPage() {
  const [cart, setCart] = useState<SaleItem[]>([]);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isCustomerDialogOpen, setIsCustomerDialogOpen] = useState(false);
  const [isScannerOpen, setIsScannerOpen] = useState(false);
  const { createSale, isCreatingSale } = useSale();
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const [lastSale, setLastSale] = useState<Sale | null>(null);
  const [lastCart, setLastCart] = useState<SaleItem[] | null>(null);
  const [isReceiptDialogOpen, setIsReceiptDialogOpen] = useState(false);
  const [redeemAmount, setRedeemAmount] = useState(0);
  const [discount, setDiscount] = useState(0);
  const [promoType, setPromoType] = useState<'percent' | 'amount'>('percent');
  const [promoValueInput, setPromoValueInput] = useState('');
  const [promoReasonInput, setPromoReasonInput] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<{ type: 'percent' | 'amount'; value: number; reason?: string } | null>(null);
  const [isCheckoutDialogOpen, setIsCheckoutDialogOpen] = useState(false);
  const [shouldPrint, setShouldPrint] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [pendingRoomAssignment, setPendingRoomAssignment] = useState<string | null>(null);

  // --- CASH CHECK & CLOSEOUT STATE ---
  const { checkpoints } = useCashboxCheckpoints();
  const { deskAreas, promptAfterCheckout, getDeskAreaName } = useDeskAreas();
  const [isCashCountOpen, setIsCashCountOpen] = useState(false);
  const [cashCountInitialTab, setCashCountInitialTab] = useState<'count' | 'history' | 'schedule'>('count');
  const [selectedCheckpoint, setSelectedCheckpoint] = useState<CashboxCheckpointType>('evening');
  const [selectedCheckpointId, setSelectedCheckpointId] = useState<string | undefined>(undefined);
  const [isZReportOpen, setIsZReportOpen] = useState(false);
  const [activeSession, setActiveSession] = useState<CashboxSession | null>(null);

  // Compute current shift dynamically from configured checkpoints
  const currentShift = useMemo(() => {
    const hours = new Date().getHours();
    const minutes = new Date().getMinutes();
    const timeVal = hours + minutes / 60;

    if (!checkpoints || checkpoints.length === 0) {
      return {
        type: 'adhoc' as CashboxCheckpointType,
        label: 'Active Session',
        nextDue: 'Count cash anytime',
      };
    }

    const sorted = [...checkpoints].sort(
      (a, b) => timeToDecimalHours(a.time) - timeToDecimalHours(b.time)
    );

    const upcoming = sorted.find((cp) => timeToDecimalHours(cp.time) > timeVal);
    const current =
      [...sorted].reverse().find((cp) => timeToDecimalHours(cp.time) <= timeVal) || sorted[0];

    if (upcoming) {
      return {
        type: current.type,
        label: current.name,
        nextDue: `${upcoming.name} due at ${formatCheckpointTime12h(upcoming.time)}`,
      };
    }

    const last = sorted[sorted.length - 1];
    return {
      type: last.type,
      label: last.name,
      nextDue: `${last.name} due now (${formatCheckpointTime12h(last.time)})`,
    };
  }, [checkpoints]);

  const todayStart = useMemo(() => startOfDay(new Date()), []);
  const todayEnd = useMemo(() => endOfDay(new Date()), []);

  const allSalesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'sales'));
  }, [firestore, user]);

  const allTransactionsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'transactions'));
  }, [firestore, user]);

  const { data: allSalesData } = useCollection<Sale>(allSalesQuery);
  const { data: allTransactionsData } = useCollection<Transaction>(allTransactionsQuery);

  const todaySales = useMemo(() => {
    const from = todayStart.getTime();
    const to = todayEnd.getTime();
    return (allSalesData ?? []).filter((s) => {
      const ts = s.timestamp;
      const time = ts?.toMillis?.() ?? (ts?.seconds ? ts.seconds * 1000 : new Date(ts).getTime());
      return time >= from && time <= to;
    });
  }, [allSalesData, todayStart, todayEnd]);

  const todayTransactions = useMemo(() => {
    const from = todayStart.getTime();
    const to = todayEnd.getTime();
    return (allTransactionsData ?? []).filter((t) => {
      const ts = t.date;
      const time = ts?.toMillis?.() ?? (ts?.seconds ? ts.seconds * 1000 : new Date(ts).getTime());
      return time >= from && time <= to;
    });
  }, [allTransactionsData, todayStart, todayEnd]);

  const saleableItemsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'saleableItems'));
  }, [firestore, user]);

  const { data: products, isLoading: isLoadingProducts } = useCollection<Product>(saleableItemsQuery);


  const groupedAndSortedProducts = useMemo(() => {
    if (!products) return { tiers: [], products: {} };

    const grouped: Record<string, Product[]> = {};

    products.forEach(product => {
      // ONLY SHOW ACTIVE PRODUCTS
      if (product.isActive === false) return; 
      
      const type = product.type || 'Other';
      if (!grouped[type]) grouped[type] = [];
      grouped[type].push(product);
    });

    const sortedTiers = Object.keys(grouped).sort((a, b) => {
        const indexA = tierOrder.indexOf(a);
        const indexB = tierOrder.indexOf(b);
        if (indexA === -1) return 1;
        if (indexB === -1) return -1;
        return indexA - indexB;
    });

    return { tiers: sortedTiers, products: grouped };
  }, [products]);

  const handleToggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen();
      setIsFullscreen(true);
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen();
        setIsFullscreen(false);
      }
    }
  };

  useEffect(() => {
    const handleFullscreenChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
    };
  }, []);

  const handleAddToCart = (product: Product) => {
    if (product.type === 'Month Pass' && !selectedMember) {
        toast({
            variant: "destructive",
            title: "Customer Required",
            description: "Please select a customer before adding a month pass.",
        });
        setIsCustomerDialogOpen(true);
        return;
    }

    setCart((prevCart) => {
      const existingItem = prevCart.find(
        (item) => item.productId === product.id
      );
      
      const currentQty = existingItem ? existingItem.quantity : 0;
      
      if (product.trackStock && currentQty >= (product.stockCount || 0)) {
          toast({ variant: 'destructive', title: 'Out of Stock', description: `Cannot add more ${product.name}. Only ${product.stockCount || 0} left in stock.` });
          return prevCart;
      }

      if (existingItem) {
        return prevCart.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [
        ...prevCart,
        {
          productId: product.id,
          name: product.name,
          quantity: 1,
          price: product.price,
        },
      ];
    });
  };

  const handleRemoveFromCart = (productId: string) => {
    setCart((prevCart) => prevCart.filter((item) => item.productId !== productId));
  };
  
  const handleUpdateQuantity = (productId: string, quantity: number) => {
    if (quantity <= 0) {
      handleRemoveFromCart(productId);
      return;
    }
    
    const product = products?.find(p => p.id === productId);
    if (product?.trackStock && quantity > (product.stockCount || 0)) {
        toast({ variant: 'destructive', title: 'Out of Stock', description: `Cannot set quantity to ${quantity}. Only ${product.stockCount || 0} left in stock.` });
        return;
    }

    setCart((prevCart) =>
      prevCart.map((item) =>
        item.productId === productId ? { ...item, quantity } : item
      )
    );
  };

  const subtotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);

  const rawPromoAmount = appliedPromo
    ? appliedPromo.type === 'percent'
      ? subtotal * (appliedPromo.value / 100)
      : appliedPromo.value
    : 0;
  const promoDiscountAmount = Math.min(
    subtotal,
    Math.max(0, Number(rawPromoAmount.toFixed(2)))
  );
  const effectiveLoyaltyDiscount = Math.min(
    discount,
    Math.max(0, Number((subtotal - promoDiscountAmount).toFixed(2)))
  );
  const totalDiscount = Number((promoDiscountAmount + effectiveLoyaltyDiscount).toFixed(2));
  const total = Math.max(0, Number((subtotal - totalDiscount).toFixed(2)));

  useEffect(() => {
    if (cart.length === 0) {
      if (appliedPromo) setAppliedPromo(null);
      if (discount > 0) setDiscount(0);
    }
  }, [cart.length, appliedPromo, discount]);

  const handleApplyPromo = () => {
    const val = Number(promoValueInput);
    if (!Number.isFinite(val) || val <= 0) {
      setAppliedPromo(null);
      return;
    }
    if (promoType === 'percent' && val > 100) {
      toast({ variant: 'destructive', title: 'Invalid Percentage', description: 'Percentage discount cannot exceed 100%.' });
      return;
    }
    if (promoType === 'amount' && val > subtotal) {
      toast({ variant: 'destructive', title: 'Invalid Discount', description: `Discount cannot exceed subtotal (${subtotal.toFixed(2)} ${APP_CONFIG.currency.symbol}).` });
      return;
    }
    setAppliedPromo({
      type: promoType,
      value: val,
      reason: promoReasonInput.trim() || undefined,
    });
  };

  const handleClearPromo = () => {
    setAppliedPromo(null);
    setPromoValueInput('');
    setPromoReasonInput('');
  };

  const handleApplyDiscount = () => {
    if (!selectedMember) return;
    const pointsToRedeem = Number(redeemAmount);
    if (pointsToRedeem <= 0) {
        setDiscount(0);
        return;
    };
    if (pointsToRedeem > (selectedMember.loyaltyPoints || 0)) {
        toast({ variant: 'destructive', title: 'Not enough points' });
        return;
    }
    const maxRedeemable = Math.max(0, Number((subtotal - promoDiscountAmount).toFixed(2)));
    if (pointsToRedeem > maxRedeemable) {
        toast({ variant: 'destructive', title: 'Cannot redeem more than remaining total' });
        return;
    }
    setDiscount(pointsToRedeem);
  };

  const handleCheckout = async (paymentMethod: 'Cash' | 'Bank Transfer' | 'Paypal', printReceipt: boolean) => {
    if (cart.length === 0) return;
    setIsCheckoutDialogOpen(false);

    const description = cart.map(item => `${item.quantity}x ${item.name}`).join(', ');

    const saleData: Partial<Sale> = {
      amount: total,
      description,
      paymentMethod,
      status: 'active',
      discountAmount: totalDiscount,
      pointsRedeemed: effectiveLoyaltyDiscount, // 1 point = 1 Dinar
      ...(promoDiscountAmount > 0 && appliedPromo
        ? {
            promoDiscountAmount,
            promoDiscountType: appliedPromo.type,
            promoDiscountValue: appliedPromo.value,
            ...(appliedPromo.reason ? { promoDiscountLabel: appliedPromo.reason } : {}),
          }
        : {}),
    };

    if (selectedMember) {
      saleData.memberId = selectedMember.id;
      saleData.memberName = selectedMember.name;
      if (selectedMember.phone) {
        saleData.phone = selectedMember.phone;
      }
    } else {
      const containsDayPass = cart.some(item => products?.find(p => p.id === item.productId)?.type === 'Day Pass');
      if (containsDayPass) {
        saleData.memberName = 'Day Client';
      }
    }

    const createdSale = await createSale(saleData as Omit<Sale, 'id' | 'timestamp'>, cart);
    
    if (createdSale) {
        if (printReceipt) {
            setLastSale(createdSale);
            setLastCart(cart);
            setIsReceiptDialogOpen(true);
        }

        // Check if the sale contained a day pass — if so, assign linked space automatically or prompt
        const matchedDayPassProduct = cart
          .map(item => products?.find(p => p.id === item.productId))
          .find(p => p?.type === 'Day Pass');

        if (matchedDayPassProduct && createdSale.memberId) {
            if (matchedDayPassProduct.defaultDeskAreaId) {
                toast({
                    title: 'Auto-Assigned to Space',
                    description: `${matchedDayPassProduct.name} automatically assigned to ${getDeskAreaName(matchedDayPassProduct.defaultDeskAreaId)}.`,
                });
            } else if (!promptAfterCheckout || deskAreas.length <= 1) {
                const defaultAreaId = deskAreas[0]?.id || 'open_space';
                if (firestore) {
                    updateDoc(doc(firestore, 'members', createdSale.memberId), {
                        roomAssignment: defaultAreaId,
                    }).catch(() => {});
                }
            } else {
                setPendingRoomAssignment(createdSale.memberId);
            }
        }

        if (selectedMember && firestore) {
            const memberRef = doc(firestore, 'members', selectedMember.id);
            const memberSnap = await getDoc(memberRef);
            if (memberSnap.exists()) {
                setSelectedMember({ id: memberSnap.id, ...memberSnap.data() } as Member);
            }
        }
    }
    
    setCart([]);
    setSelectedMember(null);
    setDiscount(0);
    setRedeemAmount(0);
    setAppliedPromo(null);
    setPromoValueInput('');
    setPromoReasonInput('');
  };

  const handleClientSelect = (member: Member | null) => {
    setSelectedMember(member);
    setIsCustomerDialogOpen(false);
    setDiscount(0);
    setRedeemAmount(0);
  }

  const handleRoomAssignment = async (room: string) => {
      if (!firestore || !pendingRoomAssignment) return;
      try {
          const memberRef = doc(firestore, 'members', pendingRoomAssignment);
          await updateDoc(memberRef, { roomAssignment: room });
          toast({ title: 'Desk Assigned', description: `Customer assigned to ${getDeskAreaName(room)}.` });
      } catch (e: any) {
          toast({ variant: 'destructive', title: 'Error', description: e.message });
      } finally {
          setPendingRoomAssignment(null);
      }
  };

  const handleBarcodeScanned = async (barcode: string) => {
    setIsScannerOpen(false);
    if (!firestore) return;

    const memberRef = doc(firestore, 'members', barcode);
    try {
        const memberSnap = await getDoc(memberRef);
        if (memberSnap.exists()) {
            const memberData = { id: memberSnap.id, ...memberSnap.data() } as Member;
            setSelectedMember(memberData);
            toast({ title: 'Member Selected', description: `${memberData.name} has been selected for this sale.` });
        } else {
            toast({ variant: 'destructive', title: 'Error', description: 'Member not found.' });
        }
    } catch (error: any) {
        toast({ variant: 'destructive', title: 'Error', description: error.message });
    }
  };

  const handleManualCheckIn = async () => {
      if (!selectedMember || !firestore) return;
      
      let checkInUpdate: any = { 
          isCheckedIn: true,
          checkInTime: new Date().toISOString()
      };

      const isFlexPass = selectedMember.passType?.toLowerCase().includes('flex') || 
                        selectedMember.passType?.toLowerCase().includes('pack') ||
                        selectedMember.remainingPasses !== undefined;

      if (isFlexPass) {
          if ((selectedMember.remainingPasses || 0) <= 0) {
              toast({ variant: 'destructive', title: 'No Passes Remaining', description: `${selectedMember.name} has used all their passes.` });
              return;
          }
          checkInUpdate.remainingPasses = increment(-1);
      }
      
      try {
          await updateDoc(doc(firestore, 'members', selectedMember.id), checkInUpdate);
          toast({ 
              title: 'Check-in Successful', 
              description: `${selectedMember.name} has been manually checked in.${isFlexPass ? ` (${(selectedMember.remainingPasses || 0) - 1} left)` : ''}` 
          });
          
          // Update local state to reflect the change
          const memberRef = doc(firestore, 'members', selectedMember.id);
          const memberSnap = await getDoc(memberRef);
          if (memberSnap.exists()) {
               setSelectedMember({ id: memberSnap.id, ...memberSnap.data() } as Member);
          }
      } catch (e: any) {
          toast({ variant: 'destructive', title: 'Error', description: e.message });
      }
  };


  const renderProductTier = (tier: string) => {
    let items = groupedAndSortedProducts.products[tier]?.sort((a,b) => a.name.localeCompare(b.name)) || [];
    
    // Filter by search query
    if (searchQuery.trim()) {
      items = items.filter(p => p.name.toLowerCase().includes(searchQuery.toLowerCase()));
    }
    if (items.length === 0) return null;

      return (
        <div key={tier} className="mb-4">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5 px-1">{tier}</h3>
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2">
                {items.map(p => <ProductTile key={p.id} product={p} onAddToCart={handleAddToCart} />)}
            </div>
        </div>
      )
  }

  return (
    <>
    <div className="h-screen w-screen flex bg-muted/40">
      {/* Main POS Section */}
      <main className="flex-1 flex flex-col">
        <header className="flex items-center justify-between p-4 border-b bg-background shadow-sm">
           <h1 className="text-xl font-bold text-primary">Point of Sale</h1>
           <div className="relative w-full max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input placeholder="Search products..." className="pl-10" value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)} />
           </div>
           <div className="flex items-center gap-2">
            <Button variant="outline" size="icon" onClick={handleToggleFullscreen}>
                {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
                <span className="sr-only">{isFullscreen ? 'Exit Fullscreen' : 'Enter Fullscreen'}</span>
            </Button>
            <a href="/staff">
                <Button variant="outline" className="border-primary/20 hover:bg-primary/5">
                    <Clock className="mr-2 h-4 w-4 text-primary" />
                    Staff Portal
                </Button>
            </a>
            <a href="/dashboard">
                <Button variant="outline">
                    <LogOut className="mr-2 h-4 w-4" />
                    Exit POS
                </Button>
            </a>
           </div>
        </header>
        {/* SHIFT STATUS & CHECKPOINT BANNER */}
        <div className="bg-background border-b px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="flex h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
            <span className="font-semibold text-slate-800">
              Active Shift: <strong className="text-primary">{currentShift.label}</strong>
            </span>
            <span className="text-muted-foreground hidden sm:inline">•</span>
            <span className="text-muted-foreground hidden sm:inline">{currentShift.nextDue}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs gap-1.5 border-emerald-300 bg-emerald-50/50 hover:bg-emerald-100/50 text-emerald-900"
              onClick={() => {
                setSelectedCheckpoint('adhoc');
                setSelectedCheckpointId('adhoc');
                setCashCountInitialTab('count');
                setIsCashCountOpen(true);
              }}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              Count Cash
            </Button>
            {checkpoints.map((cp) => {
              const isCloseout = cp.type === 'evening' || cp.isCloseout;
              const isOpening = cp.type === 'opening';
              return (
                <Button
                  key={cp.id}
                  variant={isCloseout ? 'default' : 'outline'}
                  size="sm"
                  className={cn(
                    'h-7 text-xs gap-1.5',
                    isCloseout
                      ? 'bg-slate-900 text-white hover:bg-slate-800 shadow-sm'
                      : isOpening
                      ? 'border-amber-300 bg-amber-50/50 hover:bg-amber-100/50 text-amber-900'
                      : 'border-blue-300 bg-blue-50/50 hover:bg-blue-100/50 text-blue-900'
                  )}
                  onClick={() => {
                    setSelectedCheckpoint(cp.type);
                    setSelectedCheckpointId(cp.id);
                    setCashCountInitialTab('count');
                    setIsCashCountOpen(true);
                  }}
                >
                  <span
                    className={cn(
                      'h-1.5 w-1.5 rounded-full',
                      isCloseout ? 'bg-purple-400' : isOpening ? 'bg-amber-500' : 'bg-blue-500'
                    )}
                  />
                  {formatCheckpointTime12h(cp.time)} {cp.name}
                </Button>
              );
            })}
            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs gap-1 text-muted-foreground hover:text-foreground px-2"
              title="Customize number of cash counts, times & names"
              onClick={() => {
                setCashCountInitialTab('schedule');
                setIsCashCountOpen(true);
              }}
            >
              <Settings2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
        <div className="flex-1 px-4 py-3 overflow-y-auto">
            {isLoadingProducts ? <ProductSkeletonGrid /> : (
                <ScrollArea className="h-full -mr-4 pr-4">
                    {groupedAndSortedProducts.tiers.map(tier => renderProductTier(tier))}
                </ScrollArea>
            )}
        </div>
      </main>

      {/* Right Sidebar Section */}
      <aside className="w-[400px] bg-background border-l flex flex-col">
        {/* Current Sale Cart */}
        <div className="flex-1 flex flex-col">
            <header className="p-4 border-b">
                <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                        <ShoppingCart className="h-6 w-6 text-primary" />
                        <h2 className="text-lg font-semibold">Current Sale</h2>
                    </div>
                    <Badge variant={cart.length > 0 ? 'default' : 'secondary'} className="transition-colors">{cart.length} items</Badge>
                </div>
            </header>
            <div className="flex-1 overflow-y-auto">
                <ScrollArea className={cn("h-full", {'p-4': cart.length > 0})}>
                {cart.length === 0 ? (
                    <div className="text-center text-muted-foreground py-16 px-4">
                    <ShoppingCart className="mx-auto h-12 w-12 text-gray-300 dark:text-gray-700" />
                    <p className="mt-4 text-sm">Your cart is empty.</p>
                    <p className="text-xs text-muted-foreground">Select products to get started.</p>
                    </div>
                ) : (
                    <Table>
                    <TableHeader>
                        <TableRow>
                        <TableHead className="w-auto">Product</TableHead>
                        <TableHead className="w-16 text-center">Qty</TableHead>
                        <TableHead className="text-right w-24">Total</TableHead>
                        <TableHead className="w-8"></TableHead>
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {cart.map((item) => (
                        <TableRow key={item.productId}>
                            <TableCell className="font-medium truncate py-2">{item.name}</TableCell>
                            <TableCell className="py-2">
                            <input
                                type="number"
                                value={item.quantity}
                                onChange={(e) => handleUpdateQuantity(item.productId, parseInt(e.target.value) || 0)}
                                className="w-14 bg-transparent border-input border rounded-md px-2 py-1 text-center"
                                min="1"
                            />
                            </TableCell>
                            <TableCell className="text-right py-2 font-semibold text-white">
                            {(item.price * item.quantity).toFixed(2)} TND
                            </TableCell>
                            <TableCell className="py-2">
                            <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive/50 hover:text-destructive" onClick={() => handleRemoveFromCart(item.productId)}>
                                <X className="h-4 w-4" />
                            </Button>
                            </TableCell>
                        </TableRow>
                        ))}
                    </TableBody>
                    </Table>
                )}
                </ScrollArea>
            </div>
            <div className="p-4 border-t mt-auto space-y-4 bg-muted/30">
                {cart.length > 0 && (
                    <div className="space-y-2 pb-2 border-b">
                        <div className="flex items-center justify-between text-sm">
                            <span className="font-medium text-muted-foreground flex items-center gap-1.5">
                                <Tag className="h-3.5 w-3.5" /> Promotional Discount
                            </span>
                            <div className="inline-flex rounded-md border bg-background p-0.5">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={promoType === 'percent' ? 'default' : 'ghost'}
                                    className="h-6 px-2 text-xs"
                                    onClick={() => setPromoType('percent')}
                                >
                                    <Percent className="h-3 w-3 mr-1" />%
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={promoType === 'amount' ? 'default' : 'ghost'}
                                    className="h-6 px-2 text-xs"
                                    onClick={() => setPromoType('amount')}
                                >
                                    {APP_CONFIG.currency.symbol}
                                </Button>
                            </div>
                        </div>
                        <div className="flex gap-2 items-center">
                            <Input
                                type="number"
                                min="0"
                                step="any"
                                max={promoType === 'percent' ? 100 : subtotal}
                                placeholder={promoType === 'percent' ? 'e.g. 15%' : `e.g. 10 ${APP_CONFIG.currency.symbol}`}
                                value={promoValueInput}
                                onChange={(e) => setPromoValueInput(e.target.value)}
                                className="h-9"
                            />
                            <Input
                                type="text"
                                placeholder="Note (optional)"
                                value={promoReasonInput}
                                onChange={(e) => setPromoReasonInput(e.target.value)}
                                className="h-9"
                            />
                            <Button onClick={handleApplyPromo} size="sm" variant="secondary">Apply</Button>
                            {appliedPromo && (
                                <Button
                                    onClick={handleClearPromo}
                                    size="icon"
                                    variant="ghost"
                                    className="h-9 w-9 shrink-0 text-muted-foreground hover:text-destructive"
                                    title="Remove promotional discount"
                                >
                                    <X className="h-4 w-4" />
                                </Button>
                            )}
                        </div>
                    </div>
                )}
                {selectedMember && (
                    <div className='space-y-2'>
                        <div className="flex justify-between items-center text-sm">
                            <span className='font-medium text-muted-foreground'>Loyalty Points</span>
                            <Badge variant="secondary" className='text-base'>{selectedMember.loyaltyPoints?.toFixed(2) || '0.00'}</Badge>
                        </div>
                        <div className="flex gap-2 items-center">
                            <Input
                                type="number"
                                placeholder="Points to redeem"
                                value={redeemAmount}
                                onChange={(e) => setRedeemAmount(Number(e.target.value))}
                                className="h-9"
                            />
                            <Button onClick={handleApplyDiscount} size="sm" variant="secondary">Apply</Button>
                        </div>
                    </div>
                )}
                <div className='space-y-1 text-sm'>
                    <div className="flex justify-between w-full text-white">
                        <span>Subtotal</span>
                        <span>{subtotal.toFixed(2)} {APP_CONFIG.currency.symbol}</span>
                    </div>
                    {promoDiscountAmount > 0 && appliedPromo && (
                        <div className="flex justify-between w-full text-emerald-600 dark:text-emerald-400">
                            <span>
                                Promo Discount ({appliedPromo.type === 'percent' ? `${appliedPromo.value}%` : `${appliedPromo.value.toFixed(2)} ${APP_CONFIG.currency.symbol}`}
                                {appliedPromo.reason ? ` · ${appliedPromo.reason}` : ''})
                            </span>
                            <span>-{promoDiscountAmount.toFixed(2)} {APP_CONFIG.currency.symbol}</span>
                        </div>
                    )}
                     {effectiveLoyaltyDiscount > 0 && (
                        <div className="flex justify-between w-full text-primary">
                            <span>Loyalty Discount</span>
                            <span>-{effectiveLoyaltyDiscount.toFixed(2)} {APP_CONFIG.currency.symbol}</span>
                        </div>
                    )}
                </div>
                <div className="flex justify-between font-semibold text-lg w-full border-t pt-2 text-white">
                    <span>Total</span>
                    <span>{total.toFixed(2)} {APP_CONFIG.currency.symbol}</span>
                </div>
                 <Button 
                    size="lg" 
                    disabled={cart.length === 0 || isCreatingSale} 
                    className="w-full text-lg h-14" 
                    onClick={() => setIsCheckoutDialogOpen(true)}
                >
                    {isCreatingSale ? <Loader2 className="animate-spin" /> : 'Checkout'}
                </Button>
            </div>
        </div>

        {/* Customer & Actions */}
        <div className="p-4 border-t space-y-4">
             <Card>
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <div className="flex items-center gap-2">
                        <Users className="h-5 w-5 text-primary" />
                        <CardTitle className="text-base">Customer</CardTitle>
                    </div>
                    {selectedMember && (
                         <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive/70 hover:text-destructive" onClick={() => handleClientSelect(null)}>
                            <UserX className="h-4 w-4" />
                            <span className="sr-only">Remove Customer</span>
                        </Button>
                    )}
                </CardHeader>
                <CardContent>
                    {selectedMember ? (
                        <div className="space-y-3">
                            <div>
                                <div className="font-semibold">{selectedMember.name}</div>
                                 <div className="text-xs text-muted-foreground flex items-center gap-1">
                                    <Sparkles className="w-3 h-3 text-amber-500" />
                                    <span>{selectedMember.loyaltyPoints?.toFixed(2) || '0.00'} points</span>
                                </div>
                            </div>
                            
                            {(selectedMember.passType?.toLowerCase().includes('flex') || selectedMember.passType?.toLowerCase().includes('pack') || selectedMember.remainingPasses !== undefined || selectedMember.passType?.toLowerCase().includes('month')) && (
                                <div className="flex gap-2 items-center pt-2 border-t">
                                     <div className="text-xs flex-1">
                                        <div className="font-semibold">{selectedMember.passType}</div>
                                        {selectedMember.remainingPasses !== undefined ? (
                                             <div className="text-muted-foreground">{selectedMember.remainingPasses} visits left</div>
                                        ) : (
                                             <div className="text-muted-foreground">{selectedMember.passExpiryDate ? new Date(selectedMember.passExpiryDate as string).toLocaleDateString() : 'Active'}</div>
                                        )}
                                     </div>
                                     <Button 
                                        size="sm" 
                                        onClick={handleManualCheckIn} 
                                        disabled={selectedMember.isCheckedIn}
                                     >
                                         {selectedMember.isCheckedIn ? 'Checked In' : 'Check In'}
                                     </Button>
                                </div>
                            )}
                        </div>
                    ) : (
                        <div className='grid grid-cols-2 gap-2'>
                        <SelectCustomerDialog 
                            onClientSelect={handleClientSelect}
                            open={isCustomerDialogOpen}
                            onOpenChange={setIsCustomerDialogOpen}
                        >
                            <Button variant="outline" className="w-full">
                                Select Customer
                            </Button>
                        </SelectCustomerDialog>
                        <Button variant="outline" onClick={() => setIsScannerOpen(true)} className="w-full">
                            <Camera className="mr-2 h-4 w-4" />
                            Scan Member
                        </Button>
                        </div>
                    )}
                </CardContent>
            </Card>
              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2 pb-2">
                  <div className="flex items-center gap-2">
                    <Banknote className="h-5 w-5 text-primary" />
                    <CardTitle className="text-base">Daily Cash Checkpoints</CardTitle>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setCashCountInitialTab('schedule');
                      setIsCashCountOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] uppercase font-mono hover:bg-slate-100 transition-colors"
                    title="Customize number of counts, times & names"
                  >
                    <Settings2 className="h-3 w-3 text-primary" />
                    {checkpoints.length}/Day
                  </button>
                </CardHeader>
                <CardContent className="grid grid-cols-2 gap-2">
                  {checkpoints.map((cp) => {
                    const isCloseout = cp.type === 'evening' || cp.isCloseout;
                    const isOpening = cp.type === 'opening';
                    const Icon = isCloseout ? Moon : isOpening ? Sun : Clock;
                    return (
                      <Button
                        key={cp.id}
                        variant={isCloseout ? 'default' : 'outline'}
                        className={cn(
                          'text-xs h-9 justify-start px-2.5 truncate',
                          isCloseout
                            ? 'col-span-2 h-10 font-bold bg-slate-900 text-white hover:bg-slate-800 shadow-sm justify-center'
                            : isOpening
                            ? 'border-amber-300 hover:bg-amber-50 text-amber-900'
                            : 'border-blue-300 hover:bg-blue-50 text-blue-900'
                        )}
                        onClick={() => {
                          setSelectedCheckpoint(cp.type);
                          setSelectedCheckpointId(cp.id);
                          setCashCountInitialTab('count');
                          setIsCashCountOpen(true);
                        }}
                      >
                        <Icon
                          className={cn(
                            'mr-1.5 h-3.5 w-3.5 shrink-0',
                            isCloseout
                              ? 'text-purple-400 mr-2 h-4 w-4'
                              : isOpening
                              ? 'text-amber-500'
                              : 'text-blue-500'
                          )}
                        />
                        <span className="truncate">
                          {formatCheckpointTime12h(cp.time)} {cp.name}
                        </span>
                      </Button>
                    );
                  })}
                  <Button
                    variant="outline"
                    className="text-xs h-9 justify-start px-2.5 border-emerald-300 hover:bg-emerald-50 text-emerald-900"
                    onClick={() => {
                      setSelectedCheckpoint('adhoc');
                      setSelectedCheckpointId('adhoc');
                      setCashCountInitialTab('count');
                      setIsCashCountOpen(true);
                    }}
                  >
                    <Banknote className="mr-1.5 h-3.5 w-3.5 text-emerald-600" />
                    Anytime Count
                  </Button>
                  <Button
                    variant="outline"
                    className="text-xs h-9 justify-start px-2.5 border-slate-300 hover:bg-slate-50 text-slate-800"
                    onClick={() => {
                      setSelectedCheckpoint('adhoc');
                      setCashCountInitialTab('history');
                      setIsCashCountOpen(true);
                    }}
                  >
                    <Calendar className="mr-1.5 h-3.5 w-3.5 text-slate-600" />
                    Count History
                  </Button>
                  <Button
                    variant="secondary"
                    className="col-span-2 text-xs h-8"
                    onClick={() => {
                      // Live X-Report preview
                      const cashSales = todaySales
                        .filter((s) => s.paymentMethod === 'Cash')
                        .reduce((sum, s) => sum + (s.amount ?? 0), 0);
                      const nonCashSales = todaySales
                        .filter((s) => s.paymentMethod !== 'Cash')
                        .reduce((sum, s) => sum + (s.amount ?? 0), 0);
                      const cashExpenses = todayTransactions
                        .filter((t) => t.paymentAccount === 'Cash Box' && t.type === 'debit')
                        .reduce((sum, t) => sum + (t.amount ?? 0), 0);

                      const previewSession: CashboxSession = {
                        id: 'preview',
                        date: new Date().toISOString().split('T')[0],
                        checkpointType: 'midday',
                        title: 'Live Mid-Day Session X-Report',
                        timestamp: new Date(),
                        cashierName: user?.displayName || user?.email?.split('@')[0] || 'Staff Member',
                        openingFloat: 150,
                        expectedCash: 150 + cashSales - cashExpenses,
                        actualCash: 150 + cashSales - cashExpenses,
                        variance: 0,
                        cashSalesTotal: cashSales,
                        cardSalesTotal: nonCashSales,
                        bankSalesTotal: 0,
                        totalSalesTTC: cashSales + nonCashSales,
                        cashExpensesTotal: cashExpenses,
                        retainedFloat: 150,
                        depositAmount: Math.max(0, cashSales - cashExpenses),
                        status: 'draft',
                      };
                      setActiveSession(previewSession);
                      setIsZReportOpen(true);
                    }}
                  >
                    <Printer className="mr-2 h-3.5 w-3.5 text-muted-foreground" />
                    Live Session X-Report
                  </Button>
                </CardContent>
            </Card>
        </div>
      </aside>
    </div>
    {lastSale && lastCart && (
        <PrintReceiptDialog
            open={isReceiptDialogOpen}
            onOpenChange={setIsReceiptDialogOpen}
            sale={lastSale}
            cart={lastCart}
        />
    )}
    <CashCountDialog
        open={isCashCountOpen}
        onOpenChange={setIsCashCountOpen}
        checkpointType={selectedCheckpoint}
        checkpointId={selectedCheckpointId}
        initialTab={cashCountInitialTab}
        todaySales={todaySales}
        todayTransactions={todayTransactions}
        onSessionSaved={(session, shouldOpenSlip) => {
          setActiveSession(session);
          if (shouldOpenSlip !== false) {
            setIsZReportOpen(true);
          }
        }}
    />
    <ZReportDialog
        open={isZReportOpen}
        onOpenChange={setIsZReportOpen}
        session={activeSession}
    />
    <BarcodeScanner 
        open={isScannerOpen}
        onOpenChange={setIsScannerOpen}
        onBarcodeScanned={handleBarcodeScanned}
    />

     <Dialog open={isCheckoutDialogOpen} onOpenChange={setIsCheckoutDialogOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Complete Sale</DialogTitle>
          <DialogDescription>
            Total due: <span className="font-bold text-foreground">{total.toFixed(2)} {APP_CONFIG.currency.symbol}</span>
            {totalDiscount > 0 && (
              <span className="ml-2 text-xs text-emerald-600 dark:text-emerald-400">
                (saved {totalDiscount.toFixed(2)} {APP_CONFIG.currency.symbol})
              </span>
            )}
            . Please select a payment method.
          </DialogDescription>
        </DialogHeader>
        <div className="py-4 grid grid-cols-1 gap-3">
           <Button variant="outline" size="lg" className="h-14 text-lg" onClick={() => handleCheckout('Cash', shouldPrint)}>
                <Banknote className="mr-4"/> Cash
            </Button>
            <Button variant="outline" size="lg" className="h-14 text-lg" onClick={() => handleCheckout('Bank Transfer', shouldPrint)}>
                <Landmark className="mr-4"/> Bank Transfer
            </Button>
            <Button variant="outline" size="lg" className="h-14 text-lg" onClick={() => handleCheckout('Paypal', shouldPrint)}>
                <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="mr-4"><path d="M19.1 7.4c-.2-.6-.6-1-1.2-1.2l-3.3-.9a.6.6 0 0 0-.6.1l-2.9 2.3c-.3.2-.7.3-1 .2L6.6 7c-.9-.3-1.8.2-2.1 1.1l-1.3 4.2c-.3.8.2 1.7 1 2.1l3.2 1.2c.4.2.9.1 1.2-.2l3-3.6c.2-.3.6-.4.9-.3l3.2 1.2c.8.3 1.7-.2 2-1l1.4-4.2c.3-.8-.2-1.7-1-2.1z"/><path d="M10.8 15.2l-3.2-1.2c-.4-.1-.9 0-1.2.2L3.6 18c-.3.4-.2.9.2 1.2l3.2 1.2c.4.2.9.1 1.2-.2l3-3.6c.3-.4.2-.9-.1-1.2z"/></svg>
                 Paypal
            </Button>
        </div>
        <DialogFooter className="sm:justify-between items-center">
            <div className="flex items-center space-x-2">
                <Checkbox id="print-receipt" checked={shouldPrint} onCheckedChange={(checked) => setShouldPrint(Boolean(checked))} />
                <Label htmlFor="print-receipt">Print Receipt</Label>
            </div>
            <Button variant="secondary" onClick={() => setIsCheckoutDialogOpen(false)}>Cancel</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    <Dialog open={!!pendingRoomAssignment} onOpenChange={(o) => !o && setPendingRoomAssignment(null)}>
      <DialogContent className="sm:max-w-md">
          <DialogHeader>
              <DialogTitle>Select Desk Location</DialogTitle>
              <DialogDescription>
                  Where would the customer like to sit?
              </DialogDescription>
          </DialogHeader>
          <div className="grid grid-cols-2 gap-3 py-4">
              {deskAreas.map((area, idx) => (
                  <Button
                      key={area.id}
                      variant="outline"
                      className="h-24 flex flex-col gap-1.5 border-2 hover:border-primary hover:bg-primary/5"
                      onClick={() => handleRoomAssignment(area.id)}
                  >
                      <MapPin className={cn("w-5 h-5", idx % 2 === 0 ? "text-blue-500" : "text-purple-500")} />
                      <span className="text-base font-bold truncate max-w-full">{area.name}</span>
                      <span className="text-[10px] text-muted-foreground uppercase tracking-widest truncate max-w-full">
                          {area.subtitle || `${area.capacity} Desks`}
                      </span>
                  </Button>
              ))}
          </div>
          <DialogFooter className="flex items-center justify-between sm:justify-between">
              <a
                  href="/settings#space-capacity"
                  className="text-xs text-primary hover:underline flex items-center gap-1"
              >
                  <Settings2 className="h-3.5 w-3.5" />
                  Edit Desk Areas in Settings
              </a>
              <Button variant="ghost" onClick={() => setPendingRoomAssignment(null)}>Skip</Button>
          </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}

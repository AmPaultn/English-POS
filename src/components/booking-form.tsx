'use client';

import { useState, useEffect, useMemo } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, addDoc, query, where, getDocs } from 'firebase/firestore';
import { Resource, Reservation, Member, Product } from '@/lib/types';
import { Loader2, CheckCircle2, Users, Calendar as CalendarIcon, Smartphone, Search, User, X, Phone, Presentation, MapPin, Lock } from 'lucide-react';
import { format, addMinutes, startOfToday, startOfWeek, endOfWeek, startOfDay, endOfDay } from 'date-fns';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import Image from 'next/image';

const getCost = (rate: number, duration: number) => rate * duration;
const getDefaultStartTime = () => {
    const now = new Date();
    let hours = now.getHours();
    if (hours < 8 || hours >= 20) return "09:00";
    return `${hours.toString().padStart(2, '0')}:00`;
};

const getRoomIcon = (type?: string) => {
    switch(type) {
        case 'booth': return Phone;
        case 'meeting': return Users;
        case 'conference': return Presentation;
        default: return MapPin;
    }
};

const DURATION_OPTIONS = [
    { v: '0.5', l: '30m' }, { v: '1', l: '1h' }, { v: '1.5', l: '1.5h' },
    { v: '2', l: '2h' }, { v: '3', l: '3h' }, { v: '4', l: '4h' },
    { v: '5', l: '5h' }, { v: '6', l: '6h' }, { v: 'open', l: 'Until Close' }
];

function TimePickerButtons({ startTime, onTimeChange, timeSlots }: { startTime: string, onTimeChange: (st: string) => void, timeSlots: string[] }) {
    const [h24, m] = startTime.split(':').map(Number);
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    const mm = m.toString().padStart(2, '0');

    const hours = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const minutes = ['00', '15', '30', '45'];

    const handleTimeChange = (newH12: number, newM: string, newAMPM: string) => {
        let newH24 = newH12 % 12;
        if (newAMPM === 'PM') newH24 += 12;
        const newTimeStr = `${newH24.toString().padStart(2, '0')}:${newM}`;
        onTimeChange(newTimeStr);
    };

    const isTimeAvailable = (h: number, m: string, p: string) => {
        let h24_test = h % 12;
        if (p === 'PM') h24_test += 12;
        const timeStr = `${h24_test.toString().padStart(2, '0')}:${m}`;
        return timeSlots.includes(timeStr);
    };

    return (
        <div className="space-y-1.5 w-full">
            <div className="bg-white border border-slate-200 rounded-xl p-3 shadow-sm space-y-3">
                <div className="flex items-center gap-4">
                    <div className="space-y-1 flex-1 min-w-0">
                        <Label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">Hour</Label>
                        <div className="flex flex-wrap gap-1">
                            {hours.map(h => {
                                const active = h === h12;
                                const anyAvailable = minutes.some(min => isTimeAvailable(h, min, 'AM') || isTimeAvailable(h, min, 'PM'));
                                return (
                                    <Button 
                                        key={h} 
                                        type="button"
                                        variant={active ? 'default' : 'outline'}
                                        className={cn(
                                            "w-8 h-8 text-xs font-bold rounded-md transition-all p-0", 
                                            active ? "shadow-sm" : "hover:bg-slate-50",
                                            !anyAvailable && "opacity-20 grayscale pointer-events-none"
                                        )}
                                        onClick={() => {
                                            const firstM = minutes.find(min => isTimeAvailable(h, min, ampm)) || 
                                                           minutes.find(min => isTimeAvailable(h, min, ampm === 'AM' ? 'PM' : 'AM')) || 
                                                           '00';
                                            const firstP = isTimeAvailable(h, firstM, ampm) ? ampm : (ampm === 'AM' ? 'PM' : 'AM');
                                            handleTimeChange(h, firstM, firstP);
                                        }}
                                        disabled={!anyAvailable}
                                    >
                                        {h}
                                    </Button>
                                );
                            })}
                        </div>
                    </div>
                    <div className="flex items-baseline gap-0.5 leading-none shrink-0">
                        <span className="text-3xl font-black text-primary tracking-tighter">
                            {h12}:{mm}
                        </span>
                        <span className="text-sm font-black text-primary/40 uppercase">
                            {ampm}
                        </span>
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1">
                        <Label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">Minute</Label>
                        <div className="flex gap-1">
                            {minutes.map(min => {
                                const active = min === mm;
                                const available = isTimeAvailable(h12, min, ampm);
                                return (
                                    <Button 
                                        key={min} 
                                        type="button"
                                        variant={active ? 'default' : 'outline'}
                                        className={cn(
                                            "flex-1 h-8 text-xs font-bold rounded-md transition-all",
                                            active ? "shadow-sm" : "hover:bg-slate-50",
                                            !available && "opacity-20 grayscale pointer-events-none"
                                        )}
                                        onClick={() => handleTimeChange(h12, min, ampm)}
                                        disabled={!available}
                                    >
                                        {min}
                                    </Button>
                                );
                            })}
                        </div>
                    </div>

                    <div className="space-y-1">
                        <Label className="text-[10px] font-bold text-slate-400 uppercase tracking-widest px-1">Period</Label>
                        <div className="flex gap-1">
                            {['AM', 'PM'].map(p => {
                                const active = p === ampm;
                                const available = minutes.some(min => isTimeAvailable(h12, min, p));
                                return (
                                    <Button 
                                        key={p} 
                                        type="button"
                                        variant={active ? 'default' : 'outline'}
                                        className={cn(
                                            "flex-1 h-8 text-xs font-bold rounded-md transition-all",
                                            active ? "shadow-sm" : "hover:bg-slate-50",
                                            !available && "opacity-20 grayscale pointer-events-none"
                                        )}
                                        onClick={() => {
                                            const firstM = isTimeAvailable(h12, mm, p) ? mm : (minutes.find(min => isTimeAvailable(h12, min, p)) || '00');
                                            handleTimeChange(h12, firstM, p);
                                        }}
                                        disabled={!available}
                                    >
                                        {p}
                                    </Button>
                                );
                            })}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
}

export function BookingForm({ 
    onCancel, 
    initialPhone = '', 
    initialName = '', 
    hideSidebar = false,
    isPortal = false 
}: { 
    onCancel: () => void, 
    initialPhone?: string, 
    initialName?: string, 
    hideSidebar?: boolean,
    isPortal?: boolean
}) {
  const [selectedResource, setSelectedResource] = useState<Resource | null>(null);
  const [date, setDate] = useState<Date>(new Date());
  const [startTime, setStartTime] = useState(getDefaultStartTime());
  const [duration, setDuration] = useState("1"); 
  const [guest, setGuest] = useState({ name: initialName, phone: initialPhone });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [matchedMember, setMatchedMember] = useState<Member | null>(null);
  const [quotaStats, setQuotaStats] = useState<any>(null);

  const firestore = useFirestore();
  const { toast } = useToast();
  const { user } = useUser();
  
  // SECURE VISIBILITY CHECK
  const adminEmailsString = process.env.NEXT_PUBLIC_ADMIN_EMAILS || '';
  const adminEmails = adminEmailsString.split(',').map(e => e.trim().toLowerCase());
  const isAdmin = adminEmails.includes(user?.email?.toLowerCase() || '');

  const resourcesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'resources') : null, [firestore]);
  const { data: allResources } = useCollection<Resource>(resourcesQuery);
  
  // Filter out internal resources unless the user is a logged-in admin!
  const displayedResources = useMemo(() => {
      return allResources?.filter(r => isAdmin || r.isPublic !== false) || [];
  }, [allResources, isAdmin]);

  const cleanPhone = guest.phone.replace(/\s/g, '');
  const shouldFetchUserData = cleanPhone.length >= 5;

  const memQuery = useMemoFirebase(() => (firestore && shouldFetchUserData) ? collection(firestore, 'members') : null, [firestore, shouldFetchUserData]);
  const { data: members } = useCollection<Member>(memQuery);

  const prodQuery = useMemoFirebase(() => firestore ? collection(firestore, 'saleableItems') : null, [firestore]);
  const { data: products } = useCollection<Product>(prodQuery);

  const resQuery = useMemoFirebase(() => {
      if(!firestore) return null;
      const start = startOfDay(date).toISOString();
      const end = endOfDay(date).toISOString();
      return query(collection(firestore, 'reservations'), where('startTime', '>=', start), where('startTime', '<=', end));
  }, [firestore, date]);
  const { data: dayReservations } = useCollection<Reservation>(resQuery);

  const timeSlots = useMemo(() => {
      const now = new Date();
      const selectedDate = new Date(date);
      const isToday = selectedDate.toDateString() === now.toDateString();
      const currentHour = now.getHours();
      const currentMinute = now.getMinutes();

      return Array.from({ length: 4 * 12 + 1 }).map((_, i) => {
          const totalMinutes = (8 * 60) + (i * 15);
          const hours = Math.floor(totalMinutes / 60);
          const minutes = totalMinutes % 60;
          if (hours >= 20 && minutes > 0) return null; 
          if (isToday) {
              if (hours < currentHour || (hours === currentHour && minutes <= currentMinute)) return null;
          }
          return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
      }).filter(Boolean) as string[];
  }, [date]);

  useEffect(() => {
      if (timeSlots.length > 0 && !timeSlots.includes(startTime)) setStartTime(timeSlots[0]);
  }, [timeSlots, startTime]);

  const dateStr = format(date, 'yyyy-MM-dd');
  const dateTimeStr = `${dateStr}T${startTime}:00+01:00`;
  const startDateTime = new Date(dateTimeStr);
  
  let calculatedDuration = parseFloat(duration) || 1;
  if (duration === 'open') {
      const closingTime = new Date(`${dateStr}T20:00:00+01:00`); 
      calculatedDuration = (closingTime.getTime() - startDateTime.getTime()) / 36e5;
      if (calculatedDuration <= 0) calculatedDuration = 1; 
  }
  const endDateTime = addMinutes(startDateTime, calculatedDuration * 60);

  const isRoomAvailable = (roomId: string) => {
      if (!dayReservations) return true;
      const reqStart = startDateTime.getTime();
      const reqEnd = endDateTime.getTime();
      return !dayReservations.some(res => {
          if (res.resourceId !== roomId) return false;
          if (res.status === 'cancelled') return false;
          const rStart = new Date(res.startTime).getTime();
          const rEnd = new Date(res.endTime).getTime();
          return (rStart < reqEnd) && (rEnd > reqStart);
      });
  };

  useEffect(() => {
      if (selectedResource && !isRoomAvailable(selectedResource.id)) setSelectedResource(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startTime, duration, date, dayReservations]);

  useEffect(() => {
      if (shouldFetchUserData && members) {
          const match = members.find(m => (m.phone || '').replace(/\s/g, '') === cleanPhone);
          setMatchedMember(match || null);
          if (match && !guest.name && !isPortal) setGuest(prev => ({...prev, name: match.name})); 
      } else {
          setMatchedMember(null); setQuotaStats(null);
      }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guest.phone, members, shouldFetchUserData, isPortal]);

  useEffect(() => {
      async function fetchQuotaStats() {
          if (!firestore || !matchedMember || !matchedMember.passType || !products || !displayedResources) {
              setQuotaStats(null); return;
          }
          const product = products.find(p => p.name === matchedMember.passType);
          if (!product) { setQuotaStats(null); return; }

          const passStart = matchedMember.passStartDate ? new Date(matchedMember.passStartDate) : new Date(0);
          const passEnd = matchedMember.passExpiryDate ? new Date(matchedMember.passExpiryDate) : new Date(8640000000000000);
          const isPassActive = date >= startOfDay(passStart) && date <= endOfDay(passEnd);

          if (!isPassActive) {
              setQuotaStats({ isPassActive: false, booth: { used:0, limit:0 }, meeting: { used:0, limit:0 }, conference: { used:0, limit:0 } });
              return;
          }

          const dayStart = startOfDay(date), dayEnd = endOfDay(date);
          const weekStart = startOfWeek(date, { weekStartsOn: 1 }), weekEnd = endOfWeek(date, { weekStartsOn: 1 });

          const q = query(collection(firestore, 'reservations'), where('memberId', '==', matchedMember.id));
          const snap = await getDocs(q);

          let boothUsed = 0, meetingUsed = 0, confUsed = 0;
          const resourceMap = new Map(allResources?.map(r => [r.id, r.type]) || []);

          snap.forEach(doc => {
              const data = doc.data();
              if (data.status !== 'cancelled' && data.status !== 'refunded') {
                  const resStart = new Date(data.startTime);
                  const dur = (new Date(data.endTime).getTime() - resStart.getTime()) / 36e5;
                  const rType = resourceMap.get(data.resourceId);

                  if (rType === 'booth' && resStart >= dayStart && resStart <= dayEnd) boothUsed += dur;
                  if (rType === 'meeting' && resStart >= weekStart && resStart <= weekEnd) meetingUsed += dur;
                  if (rType === 'conference' && resStart >= passStart && resStart <= passEnd) confUsed += dur;
              }
          });

          setQuotaStats({
              isPassActive,
              booth: { used: boothUsed, limit: product.includedBoothHoursPerDay || 0 },
              meeting: { used: meetingUsed, limit: product.includedMeetingRoomHoursPerWeek || 0 },
              conference: { used: confUsed, limit: product.includedConferenceRoomHoursPerPass || 0 }
          });
      }
      fetchQuotaStats();
  }, [matchedMember, date, firestore, products, displayedResources, allResources]);

  const getRoomCostAndQuota = (room: Resource) => {
      let limit = 0; let used = 0;
      let isExpired = quotaStats ? !quotaStats.isPassActive : false;
      let billableDuration = calculatedDuration;

      if (quotaStats && quotaStats.isPassActive && matchedMember) {
          const stats = quotaStats[room.type as keyof typeof quotaStats] as {used: number, limit: number} | undefined;
          if (stats && stats.limit > 0) {
              limit = stats.limit; used = stats.used;
              if (used < limit) {
                  const remainingFree = limit - used;
                  billableDuration = Math.max(0, calculatedDuration - remainingFree);
              }
          }
      }
      
      const isFree = billableDuration === 0 && calculatedDuration > 0;
      const originalCost = getCost(room.ratePerHour, calculatedDuration);
      const cost = getCost(room.ratePerHour, billableDuration);
      
      return { isFree, cost, originalCost, isExpired, limit, used };
  };

  const isFormValid = guest.phone.length >= 8 && guest.name.length > 0 && selectedResource && timeSlots.length > 0;

  const handleSubmit = async () => {
    if (!firestore || !selectedResource || !isFormValid) return;
    setIsSubmitting(true);
    try {
      const { cost } = getRoomCostAndQuota(selectedResource);
      
      await addDoc(collection(firestore, 'reservations'), {
        resourceId: selectedResource.id,
        memberId: matchedMember ? matchedMember.id : 'guest', 
        guestName: guest.name,
        guestPhone: guest.phone,
        startTime: startDateTime.toISOString(), 
        endTime: endDateTime.toISOString(),
        status: 'pending',
        totalPrice: cost, 
        createdAt: new Date().toISOString()
      });
      setIsSuccess(true);
    } catch (e: any) {
      toast({ variant: "destructive", title: "Error", description: e.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSuccess) {
    return (
      <div className="fixed inset-0 z-[100] flex flex-col items-center justify-center bg-slate-900/80 backdrop-blur-md text-center animate-in fade-in zoom-in duration-300">
        <Card className="p-16 max-w-xl shadow-2xl border-0 flex flex-col items-center rounded-[2rem] mx-4">
            <div className="w-24 h-24 bg-green-100 rounded-full flex items-center justify-center mb-8"><CheckCircle2 className="w-12 h-12 text-green-600" /></div>
            <h2 className="text-4xl font-black text-slate-900 mb-4 tracking-tight">Request Sent!</h2>
            <p className="text-lg text-slate-500 mt-2 mb-10 leading-relaxed">We have received your booking for <strong className="text-slate-800">{selectedResource?.name}</strong>. Confirmation will be sent to <strong className="text-slate-800">{guest.phone}</strong> shortly.</p>
            <Button onClick={onCancel} size="lg" variant="outline" className="w-full h-16 text-xl font-bold rounded-xl border-2 hover:bg-slate-50">Return to Dashboard</Button>
        </Card>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center w-full h-full overflow-hidden animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="flex w-full h-full max-w-[1700px] shadow-2xl">
          <div className={cn("flex-1 flex flex-col bg-slate-50 relative w-full h-full overflow-hidden", hideSidebar ? "rounded-none md:rounded-2xl md:m-4" : "rounded-l-none xl:rounded-l-2xl")}>
              
              <div className="flex justify-between items-center px-4 lg:px-6 h-12 border-b bg-white shrink-0 shadow-sm z-10">
                  <h2 className="text-sm lg:text-base font-black text-slate-800 tracking-widest uppercase">New Reservation</h2>
                  <Button variant="ghost" size="icon" onClick={onCancel} className="hover:bg-slate-200 rounded-full text-slate-500 w-8 h-8"><X className="w-4 h-4 lg:w-5 lg:h-5"/></Button>
              </div>
              
              <div className="flex-1 flex flex-col px-4 lg:px-6 py-3 gap-3 overflow-hidden">
                  
                  <div className={cn("grid gap-3 shrink-0", isPortal ? "grid-cols-1" : "grid-cols-1 md:grid-cols-3")}>
                      {!isPortal && (
                          <>
                              <div className="space-y-1">
                                  <Label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Phone Number</Label>
                                  <div className="relative">
                                      <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400"/>
                                      <Input value={guest.phone} onChange={e => setGuest({...guest, phone: e.target.value})} placeholder="50 123 456" className="pl-9 h-9 text-sm bg-white shadow-sm border-slate-200 rounded-lg font-medium" />
                                  </div>
                                  {matchedMember && <div className="text-[10px] text-green-600 font-bold flex items-center px-1"><CheckCircle2 className="w-3 h-3 mr-1"/> Recognized: {matchedMember.name}</div>}
                              </div>
                              <div className="space-y-1">
                                  <Label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Name (Guest)</Label>
                                  <Input value={guest.name} onChange={e => setGuest({...guest, name: e.target.value})} placeholder="Jane Doe" className="h-9 text-sm bg-white shadow-sm border-slate-200 rounded-lg font-medium" disabled={!!matchedMember} />
                              </div>
                          </>
                      )}
                      
                      <div className="space-y-1">
                          <Label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Date</Label>
                          <Popover>
                              <PopoverTrigger asChild>
                                  <Button variant="outline" className="w-full h-9 justify-start text-left font-medium text-sm bg-white shadow-sm border-slate-200 rounded-lg"><CalendarIcon className="mr-2 h-3.5 w-3.5 text-slate-400" />{format(date, "PPP")}</Button>
                              </PopoverTrigger>
                              <PopoverContent className="w-auto p-0 rounded-2xl shadow-xl border-0">
                                  <Calendar mode="single" selected={date} onSelect={(d) => d && setDate(d)} disabled={(d) => d < startOfToday()} initialFocus className="p-4" />
                              </PopoverContent>
                          </Popover>
                      </div>
                  </div>

                  <div className="shrink-0"><TimePickerButtons startTime={startTime} onTimeChange={setStartTime} timeSlots={timeSlots} /></div>

                  <div className="space-y-1 shrink-0">
                      <Label className="text-xs font-bold text-slate-500 uppercase tracking-widest">Duration</Label>
                      <div className="flex flex-wrap gap-1.5">
                          {DURATION_OPTIONS.map(opt => (
                              <Button key={opt.v} type="button" variant={duration === opt.v ? 'default' : 'outline'} className={cn("h-8 text-xs font-bold px-3 shadow-sm transition-all rounded-md border", duration === opt.v ? "bg-primary text-primary-foreground border-primary" : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100 hover:border-slate-300")} onClick={() => setDuration(opt.v)}>
                                  {opt.l}
                              </Button>
                          ))}
                      </div>
                  </div>

                  <div className="space-y-1 flex-1 flex flex-col min-h-0">
                      <Label className="text-xs font-bold text-slate-500 uppercase tracking-widest shrink-0">Select Workspace</Label>
                      <div className="grid grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2 overflow-y-auto flex-1 pb-1" style={{ scrollbarWidth: 'none' }}>
                          {displayedResources?.map(room => {
                              const { isFree, cost, originalCost, isExpired, limit, used } = getRoomCostAndQuota(room);
                              const isAvailable = isRoomAvailable(room.id);
                              const isSelected = selectedResource?.id === room.id;
                              const Icon = getRoomIcon(room.type);
                              const hasDiscount = cost < originalCost;

                              return (
                                  <Card key={room.id} onClick={() => isAvailable && setSelectedResource(room)} className={cn("transition-all duration-150 border-2 overflow-hidden flex flex-col p-2.5 shadow-sm rounded-lg min-h-[80px]", !isAvailable ? "opacity-50 cursor-not-allowed bg-slate-100 border-slate-200" : isSelected ? "border-primary bg-primary/5 ring-1 ring-primary shadow-md cursor-pointer" : "border-slate-200 hover:border-primary/40 bg-white cursor-pointer hover:shadow-md")}>
                                      <div className="flex justify-between items-start mb-1">
                                          <div className="font-bold text-xs flex items-center gap-1.5 truncate pr-2"><Icon className="w-3.5 h-3.5 shrink-0" style={{ color: room.color || '#64748b' }} /><span className="truncate">{room.name}</span></div>
                                          <div className="text-[9px] font-bold text-slate-600 flex items-center shrink-0 bg-slate-100 px-1.5 py-0.5 rounded"><Users className="w-2.5 h-2.5 mr-0.5"/>{room.capacity}</div>
                                      </div>
                                      <div className="mt-auto flex justify-between items-end">
                                          <div className="flex flex-col gap-1 w-full pr-1">
                                              {!isAvailable ? <div className="text-[10px] font-black text-red-600 flex items-center uppercase tracking-wider"><Lock className="w-3 h-3 mr-1"/> Booked</div> : matchedMember && limit > 0 ? (
                                                  <div className="text-[10px] font-bold leading-tight">
                                                      {isExpired ? <span className="text-red-500 uppercase">Pass Inactive</span> : isFree ? <span className="text-green-600 flex items-center uppercase"><CheckCircle2 className="w-3 h-3 mr-1"/> Included</span> : <span className="text-amber-600">Quota: {used.toFixed(1)}/{limit}h</span>}
                                                  </div>
                                              ) : duration === 'open' && <div className="text-[9px] text-slate-400 uppercase tracking-widest font-bold">Est. cost</div>}
                                          </div>
                                          <div className="text-right leading-none shrink-0">
                                              {hasDiscount && isAvailable && <span className="text-[10px] font-bold line-through text-slate-400 mr-1 block mb-0.5">{originalCost.toFixed(2)}</span>}
                                              <span className={cn("text-xl font-black tracking-tighter", !isAvailable ? "text-slate-400" : isSelected ? "text-primary" : "text-slate-800")}>{cost.toFixed(2)}</span>
                                              <span className="text-[9px] font-bold text-muted-foreground ml-0.5">TND</span>
                                          </div>
                                      </div>
                                  </Card>
                              )
                          })}
                      </div>
                  </div>
              </div>

              <div className="px-4 lg:px-6 py-3 border-t bg-white shrink-0 flex flex-row justify-between items-center gap-4 z-20 shadow-[0_-10px_40px_rgba(0,0,0,0.03)]">
                  <div className="flex flex-col">
                      {!isFormValid ? <span className="text-sm font-bold text-slate-400">Complete form to reserve</span> : <><span className="text-sm font-black text-slate-900 tracking-tight leading-none">Booking {selectedResource?.name}</span><span className="text-[10px] text-slate-500 font-bold mt-0.5 uppercase tracking-wider">{startTime} ({duration === 'open' ? 'Until Close' : `${duration} Hrs`})</span></>}
                  </div>
                  <Button size="lg" className="px-10 h-10 text-sm font-black tracking-widest uppercase shadow-lg transition-transform hover:scale-[1.02] rounded-lg" onClick={handleSubmit} disabled={!isFormValid || isSubmitting}>{isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : 'Confirm'}</Button>
              </div>
          </div>

          {!hideSidebar && (
              <div className="hidden xl:flex w-[320px] shrink-0 bg-slate-900 text-white flex-col items-center justify-center p-8 text-center z-20 relative overflow-hidden rounded-r-2xl">
                  <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(255,255,255,0.02)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.02)_1px,transparent_1px)] bg-[size:24px_24px] opacity-20"></div>
                  <div className="bg-white p-5 rounded-[2rem] shadow-2xl mb-8 relative z-10"><Image src="/qrcode.png" alt="Scan to book on mobile" width={180} height={180} className="rounded-xl" /></div>
                  <div className="flex items-center justify-center gap-2 mb-3 relative z-10"><Smartphone className="w-6 h-6 text-primary" /><h3 className="text-xl font-black uppercase tracking-widest text-white">Book via Mobile</h3></div>
                  <p className="text-xs font-medium text-slate-400 leading-relaxed px-2 relative z-10">Scan this QR code to open the booking flow instantly on your personal device.</p>
              </div>
          )}
      </div>
    </div>
  );
}
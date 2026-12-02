'use client';

import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, where, orderBy } from 'firebase/firestore';
import { Resource, Reservation } from '@/lib/types';
import { Rocket, Maximize2, Minimize2 } from 'lucide-react';
import { startOfToday } from 'date-fns';
import { cn } from '@/lib/utils';
import Image from 'next/image';
import { BookingForm } from '@/components/booking-form';
import { APP_CONFIG } from '@/lib/app-config';

const TUNISIA_TIMEZONE = 'Africa/Tunis';

const formatTunisiaTime = (date: Date) => {
  return new Intl.DateTimeFormat('en-GB', { timeZone: TUNISIA_TIMEZONE, hour: '2-digit', minute: '2-digit', hour12: false }).format(date);
};

const formatTunisiaDate = (date: Date) => {
    return new Intl.DateTimeFormat('en-GB', { timeZone: TUNISIA_TIMEZONE, day: '2-digit', month: 'short', year: 'numeric' }).format(date);
};

export default function PublicBookingPage() {
  const [view, setView] = useState<'board' | 'book'>('board');
  const [mounted, setMounted] = useState(false);
  const [currentTime, setCurrentTime] = useState(new Date());
  const [isFullScreen, setIsFullScreen] = useState(false);
  const firestore = useFirestore();

  useEffect(() => {
    setMounted(true);
    const timer = setInterval(() => setCurrentTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const toggleFullScreen = () => {
    if (!document.fullscreenElement) {
        document.documentElement.requestFullscreen();
        setIsFullScreen(true);
    } else {
        if (document.exitFullscreen) {
            document.exitFullscreen();
            setIsFullScreen(false);
        }
    }
  };

  const resourcesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'resources') : null, [firestore]);
  const reservationsQuery = useMemoFirebase(() => {
      if(!firestore) return null;
      return query(collection(firestore, 'reservations'), where('startTime', '>=', startOfToday().toISOString()), orderBy('startTime', 'asc'));
  }, [firestore]);

  const { data: resources } = useCollection<Resource>(resourcesQuery);
  const { data: reservations } = useCollection<Reservation>(reservationsQuery);

  // Filter reservations to only show those within the next 12 hours
  const displayItems = reservations?.filter(res => {
      const start = new Date(res.startTime);
      const now = new Date();
      const twelveHoursFromNow = new Date(now.getTime() + (12 * 60 * 60 * 1000));
      
      return (
          start.getTime() > now.getTime() - (60 * 60 * 1000) && // Started recently (within last hour)
          start.getTime() <= twelveHoursFromNow.getTime() &&    // Starts within the next 12 hours
          res.status !== 'cancelled'
      );
  }).slice(0, 8) || []; 

  if (view === 'book') {
      return <BookingForm onCancel={() => setView('board')} />;
  }

  if (!mounted) return null; 

  return (
    <div className="h-screen bg-slate-950 text-slate-100 font-mono flex flex-col overflow-hidden relative">
      <header className="flex flex-col md:flex-row justify-between items-center px-6 py-4 border-b border-slate-800 bg-slate-900/50 backdrop-blur-sm">
        <div className="flex items-center gap-4">
            <Rocket className="w-10 h-10 text-primary rotate-45" />
            <div>
                <h1 className="text-2xl md:text-4xl font-black tracking-widest uppercase text-white">Reservations</h1>
                <p className="text-xs md:text-sm text-primary tracking-[0.3em] uppercase mt-1">{APP_CONFIG.business.name}</p>
            </div>
        </div>
        
        <div className="flex items-center gap-6 mt-4 md:mt-0">
            <div className="hidden lg:flex flex-col items-end text-right">
                <div className="bg-white p-1 rounded">
                    <Image src="/qrcode.png" alt="Scan" width={60} height={60} className="w-14 h-14" />
                </div>
            </div>
            <div className="text-right">
                <div className="text-4xl font-bold text-white tracking-widest">
                    {formatTunisiaTime(currentTime)}
                </div>
                <div className="text-sm text-primary uppercase tracking-widest mt-1">
                    {formatTunisiaDate(currentTime)}
                </div>
            </div>
            <Button variant="ghost" size="icon" onClick={toggleFullScreen} className="text-slate-500 hover:text-white ml-2 hidden md:flex">
                {isFullScreen ? <Minimize2 className="w-5 h-5"/> : <Maximize2 className="w-5 h-5"/>}
            </Button>
        </div>
      </header>

      <main className="flex-1 flex flex-col relative bg-slate-900/80">
        <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%),linear-gradient(90deg,rgba(255,0,0,0.06),rgba(0,255,0,0.02),rgba(0,0,255,0.06))] z-10 bg-[length:100%_2px,3px_100%] opacity-20"></div>
        
        <div className="grid grid-cols-12 gap-4 px-6 py-3 bg-slate-800 text-primary font-bold text-sm md:text-lg tracking-widest border-b border-slate-700">
            <div className="col-span-3">TIME</div>
            <div className="col-span-4">DESTINATION (ROOM)</div>
            <div className="col-span-2">STATUS</div>
            <div className="col-span-3 text-right">DATE</div>
        </div>

        <div className="divide-y divide-slate-800/50 flex-1 overflow-hidden pb-4">
            {displayItems.length === 0 ? (
                <div className="flex items-center justify-center h-64 text-slate-600 tracking-widest animate-pulse text-xl">
                    NO SCHEDULED MEETINGS
                </div>
            ) : (
                displayItems.map((item) => {
                    const start = new Date(item.startTime);
                    const end = new Date(item.endTime);
                    const now = new Date();
                    let status = "ON TIME";
                    let statusColor = "text-green-500";

                    if (now >= start && now < end) {
                        status = "BOARDING";
                        statusColor = "text-primary animate-pulse"; 
                    } else if (item.status === 'pending') {
                        status = "DELAYED";
                        statusColor = "text-yellow-500";
                    }

                    const resource = resources?.find(r => r.id === item.resourceId);

                    return (
                      <div key={item.id} className="grid grid-cols-12 gap-4 px-6 py-2 md:py-3 text-sm md:text-lg tracking-widest items-center hover:bg-slate-800/30 transition-colors">
                      <div className="col-span-3 text-white">
                          {formatTunisiaTime(start)} - {formatTunisiaTime(end)}
                      </div>
                      <div className="col-span-4 text-white truncate font-semibold uppercase flex items-center gap-3">
                          <div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: resource?.color || '#3b82f6' }} />
                          {resource?.name || "UNKNOWN ROOM"}
                      </div>
                      <div className={cn("col-span-2 font-bold", statusColor)}>{status}</div>
                      <div className="col-span-3 text-right text-slate-500 uppercase">
                          {formatTunisiaDate(start)}
                      </div>
                  </div>
                    )
                })
            )}
            {Array.from({length: Math.max(0, 8 - displayItems.length)}).map((_, i) => (
                <div key={i} className="grid grid-cols-12 gap-4 px-6 py-2 md:py-3 text-sm md:text-lg tracking-widest items-center opacity-10">
                    <div className="col-span-3">--:-- - --:--</div>
                    <div className="col-span-4">---</div>
                    <div className="col-span-2">---</div>
                    <div className="col-span-3 text-right">-- --- ----</div>
                </div>
            ))}
        </div>
      </main>

      <div className="fixed bottom-8 right-8 z-50">
         <Button 
            onClick={() => setView('book')}
            className="h-16 w-16 md:h-auto md:w-auto rounded-full md:rounded-lg shadow-[0_0_20px_rgba(37,99,235,0.5)] bg-primary hover:bg-blue-600 border-2 border-white/20 transition-all hover:scale-105"
        >
            <span className="hidden md:inline text-lg font-bold px-6 uppercase tracking-widest">Book a Space </span>
            <span className="md:hidden"><Rocket className="w-8 h-8" /></span>
        </Button>
      </div>
    </div>
  );
}
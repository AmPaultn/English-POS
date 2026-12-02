'use client';

import { useState, useEffect } from 'react';
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import { Resource, Reservation, GalleryImage } from '@/lib/types';
import { format, startOfToday, endOfToday } from 'date-fns';
import { Maximize2, Minimize2, Rocket, Pointer } from 'lucide-react';
import Image from 'next/image';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { BookingForm } from '@/components/booking-form';
import { Logo } from '@/components/logo';
import { APP_CONFIG } from '@/lib/app-config';

export default function DisplayPage() {
    const firestore = useFirestore();
    const [time, setTime] = useState(new Date());
    const [slideIndex, setSlideIndex] = useState(0);
    const [isBookingOpen, setIsBookingOpen] = useState(false);
    const [isFullscreen, setIsFullscreen] = useState(false);

    // Keep the clock ticking
    useEffect(() => {
        const timer = setInterval(() => setTime(new Date()), 1000);
        return () => clearInterval(timer);
    }, []);

    // Fullscreen Event Listener
    useEffect(() => {
        const handleFullscreenChange = () => setIsFullscreen(!!document.fullscreenElement);
        document.addEventListener('fullscreenchange', handleFullscreenChange);
        return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
    }, []);

    const toggleFullscreen = () => {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(err => console.error(err));
        } else {
            if (document.exitFullscreen) document.exitFullscreen();
        }
    };

    // 1. Fetch Resources
    const resourcesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'resources') : null, [firestore]);
    const { data: resources } = useCollection<Resource>(resourcesQuery);

    // 2. Fetch Today's Reservations
    const todayStart = startOfToday().toISOString();
    const todayEnd = endOfToday().toISOString();
    const resQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'reservations'), where('startTime', '>=', todayStart), where('startTime', '<=', todayEnd)) : null, [firestore, todayStart, todayEnd]);
    const { data: reservations } = useCollection<Reservation>(resQuery);

    // Filter upcoming/active reservations & drop finished ones off the board
    const displayItems = reservations
        ?.filter(r => r.status !== 'cancelled' && new Date(r.endTime) > time)
        .sort((a,b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime()) || [];

    // 3. Fetch Announcement Images
    const galleryQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'gallery')) : null, [firestore]);
    const { data: allImages } = useCollection<GalleryImage>(galleryQuery);
    const announcementImages = allImages?.filter(img => img.category === 'announcement') || [];

    const totalSlides = 1 + announcementImages.length;

    // Carousel Logic: Change slide every 15 seconds (PAUSED if booking form is open)
    useEffect(() => {
        if (totalSlides <= 1 || isBookingOpen) return;
        const timer = setInterval(() => {
            setSlideIndex(prev => (prev + 1) % totalSlides);
        }, 15000);
        return () => clearInterval(timer);
    }, [totalSlides, isBookingOpen]);

    // Inactivity Timeout: If someone opens the form and walks away, close it after 60s
    useEffect(() => {
        let timeout: NodeJS.Timeout;
        if (isBookingOpen) {
            const resetTimeout = () => {
                clearTimeout(timeout);
                timeout = setTimeout(() => setIsBookingOpen(false), 60000);
            };
            window.addEventListener('touchstart', resetTimeout);
            window.addEventListener('click', resetTimeout);
            resetTimeout(); 
            return () => {
                clearTimeout(timeout);
                window.removeEventListener('touchstart', resetTimeout);
                window.removeEventListener('click', resetTimeout);
            };
        }
    }, [isBookingOpen]);

    // Formatters
    const formatTime = (d: Date | string) => format(new Date(d), 'HH:mm');
    const formatDate = (d: Date | string) => format(new Date(d), 'dd MMM yyyy');

    return (
        <>
            {/* The Interactive Booking Overlay */}
            {isBookingOpen && (
                <div className="fixed inset-0 z-[100]">
                    <BookingForm 
                        onCancel={() => setIsBookingOpen(false)} 
                        hideSidebar={true} 
                        isPortal={false} 
                    />
                </div>
            )}

            {/* RENDER: Image Slide */}
            {slideIndex > 0 && announcementImages.length > 0 ? (
                <div className="h-screen w-screen relative bg-black overflow-hidden animate-in fade-in duration-1000">
                    <div className="absolute top-8 right-8 z-50">
                        <Button variant="ghost" size="icon" onClick={toggleFullscreen} className="text-white/50 hover:text-white hover:bg-white/20 rounded-full h-14 w-14 transition-colors">
                            {isFullscreen ? <Minimize2 className="w-8 h-8" /> : <Maximize2 className="w-8 h-8" />}
                        </Button>
                    </div>

                    <img src={announcementImages[slideIndex - 1].url} className="w-full h-full object-cover" alt="Announcement" />
                    
                    {/* Compact Floating Booking Action Box */}
                    <div 
                        className="absolute bottom-8 right-8 bg-slate-900/80 backdrop-blur-md p-2 pr-6 rounded-full border border-white/10 shadow-[0_0_30px_rgba(0,0,0,0.5)] flex items-center gap-4 cursor-pointer hover:bg-slate-800 transition-colors animate-in slide-in-from-bottom-8 z-50"
                        onClick={() => setIsBookingOpen(true)}
                    >
                        <div className="bg-white p-1 rounded-full shrink-0">
                            <Image src="/qrcode.png" alt="QR Code" width={50} height={50} className="rounded-full" />
                        </div>
                        <div className="flex flex-col">
                            <span className="text-[10px] text-slate-400 font-bold uppercase tracking-widest leading-none">Scan or</span>
                            <span className="text-base font-black text-white uppercase tracking-widest mt-0.5 flex items-center">
                                Tap to Book <Pointer className="w-4 h-4 ml-2 text-primary"/>
                            </span>
                        </div>
                    </div>
                </div>
            ) : (
                /* RENDER: Room Status Board (Slide 0) -> Airport Arrivals Aesthetic */
                <div className="min-h-screen w-screen bg-slate-950 text-slate-100 font-mono flex flex-col overflow-hidden relative animate-in fade-in duration-500">
                    <header className="flex flex-col md:flex-row justify-between items-center px-8 py-6 border-b border-slate-800 bg-slate-900/50 backdrop-blur-sm shrink-0 z-20">
                        <div className="flex items-center gap-5">
                            <Logo className="w-12 h-12 text-primary" />
                            <div>
                                <h1 className="text-3xl md:text-4xl font-black tracking-widest uppercase text-white">Reservations</h1>
                                <p className="text-xs md:text-sm text-primary tracking-[0.3em] uppercase mt-1">{APP_CONFIG.business.name}</p>
                            </div>
                        </div>
                        
                        <div className="flex items-center gap-8 mt-4 md:mt-0">
                            <div className="hidden lg:flex flex-col items-end text-right">
                                <div className="bg-white p-1.5 rounded-lg">
                                    <Image src="/qrcode.png" alt="Scan" width={60} height={60} className="w-12 h-12" />
                                </div>
                            </div>
                            <div className="text-right">
                                <div className="text-5xl font-bold text-white tracking-widest tabular-nums leading-none">
                                    {formatTime(time)}
                                </div>
                                <div className="text-sm text-primary uppercase tracking-widest mt-2 font-bold">
                                    {formatDate(time)}
                                </div>
                            </div>
                            <Button variant="ghost" size="icon" onClick={toggleFullscreen} className="text-slate-500 hover:text-white hidden md:flex h-12 w-12 rounded-full">
                                {isFullscreen ? <Minimize2 className="w-6 h-6"/> : <Maximize2 className="w-6 h-6"/>}
                            </Button>
                        </div>
                    </header>

                    <main className="flex-1 flex flex-col relative bg-slate-900/80 overflow-hidden">
                        {/* CRT Scanline Overlay Effect */}
                        <div className="absolute inset-0 pointer-events-none bg-[linear-gradient(rgba(18,16,16,0)_50%,rgba(0,0,0,0.25)_50%),linear-gradient(90deg,rgba(255,0,0,0.06),rgba(0,255,0,0.02),rgba(0,0,255,0.06))] z-10 bg-[length:100%_2px,3px_100%] opacity-20"></div>
                        
                        <div className="grid grid-cols-12 gap-4 px-8 py-4 bg-slate-800 text-primary font-bold text-sm md:text-xl tracking-widest border-b border-slate-700 shrink-0 shadow-lg relative z-20">
                            <div className="col-span-3">TIME</div>
                            <div className="col-span-4">DESTINATION (ROOM)</div>
                            <div className="col-span-2">STATUS</div>
                            <div className="col-span-3 text-right">DATE</div>
                        </div>

                        <div className="divide-y divide-slate-800/50 flex-1 overflow-y-auto pb-32 relative z-20" style={{ scrollbarWidth: 'none' }}>
                            {displayItems.length === 0 ? (
                                <div className="flex items-center justify-center h-full text-slate-600 tracking-[0.5em] animate-pulse text-2xl font-bold mt-20">
                                    NO SCHEDULED MEETINGS
                                </div>
                            ) : (
                                displayItems.map((item) => {
                                    const start = new Date(item.startTime);
                                    const end = new Date(item.endTime);
                                    let status = "ON TIME";
                                    let statusColor = "text-green-500";

                                    if (time >= start && time < end) {
                                        status = "BOARDING";
                                        statusColor = "text-primary animate-pulse"; 
                                    } else if (item.status === 'pending') {
                                        status = "DELAYED";
                                        statusColor = "text-yellow-500";
                                    }

                                    const resource = resources?.find(r => r.id === item.resourceId);

                                    return (
                                      <div key={item.id} className="grid grid-cols-12 gap-4 px-8 py-5 text-lg md:text-2xl tracking-widest items-center hover:bg-slate-800/30 transition-colors">
                                          <div className="col-span-3 text-white font-medium tabular-nums">
                                              {formatTime(start)} - {formatTime(end)}
                                          </div>
                                          <div className="col-span-4 text-white truncate font-bold uppercase flex items-center gap-4">
                                              <div className="w-4 h-4 rounded-full shrink-0 shadow-[0_0_10px_currentColor]" style={{ backgroundColor: resource?.color || '#3b82f6', color: resource?.color || '#3b82f6' }} />
                                              {resource?.name || "UNKNOWN ROOM"}
                                          </div>
                                          <div className={cn("col-span-2 font-black", statusColor)}>{status}</div>
                                          <div className="col-span-3 text-right text-slate-500 uppercase font-medium">
                                              {formatDate(start)}
                                          </div>
                                      </div>
                                    )
                                })
                            )}
                            
                            {/* Empty Board Rows for aesthetic */}
                            {Array.from({length: Math.max(0, 10 - displayItems.length)}).map((_, i) => (
                                <div key={i} className="grid grid-cols-12 gap-4 px-8 py-5 text-lg md:text-2xl tracking-widest items-center opacity-10 font-medium">
                                    <div className="col-span-3 tabular-nums">--:-- - --:--</div>
                                    <div className="col-span-4">---</div>
                                    <div className="col-span-2">---</div>
                                    <div className="col-span-3 text-right">-- --- ----</div>
                                </div>
                            ))}
                        </div>
                    </main>

                    {/* Floating Booking Button */}
                    <div className="fixed bottom-10 right-10 z-50">
                        <Button 
                            size="lg"
                            onClick={() => setIsBookingOpen(true)}
                            className="h-20 rounded-2xl shadow-[0_0_30px_rgba(37,99,235,0.4)] bg-primary hover:bg-blue-600 border-2 border-white/20 transition-transform hover:scale-105"
                        >
                            <span className="hidden md:flex items-center text-xl font-black px-6 uppercase tracking-widest">
                                Book a Space <Pointer className="w-6 h-6 ml-3" />
                            </span>
                            <span className="md:hidden"><Pointer className="w-8 h-8" /></span>
                        </Button>
                    </div>
                </div>
            )}
        </>
    );
}
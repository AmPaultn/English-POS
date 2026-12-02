'use client';

import { useState, useEffect, useCallback } from 'react';
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useFirestore, useUser, useCollection, useMemoFirebase } from '@/firebase';
import { doc, onSnapshot, collection, addDoc, serverTimestamp, query, orderBy, limit, updateDoc } from 'firebase/firestore';
import {
    Lock,
    Unlock,
    ShieldAlert,
    DoorOpen,
    Loader2,
    Wifi,
    WifiOff,
    RefreshCw,
    Settings,
    AlertTriangle,
    FileText,
    CheckCircle,
    XCircle,
    Activity,
    Clock,
    Camera,
    Video,
    VideoOff,
    CreditCard,
    Search,
    UserCheck,
    X
} from 'lucide-react';
import { format } from 'date-fns';
import Link from 'next/link';

type DoorState = 'locked' | 'unlocked' | 'always_open' | 'lockdown';
type BridgeStatus = 'unknown' | 'online' | 'offline';

interface AccessControlConfig {
    bridgeUrl: string;
    doorStationIp: string;
    doorStationPort: string;
    doorId: string;
    username: string;
    password: string;
    isEnabled: boolean;
}

const DEFAULT_CONFIG: AccessControlConfig = {
    bridgeUrl: 'http://localhost:3000',
    doorStationIp: '192.168.1.100',
    doorStationPort: '80',
    doorId: '1',
    username: 'admin',
    password: '',
    isEnabled: false,
};

export default function AdminDoorControlPage() {
    const { toast } = useToast();
    const firestore = useFirestore();
    const { user } = useUser();
    
    // Config state
    const [config, setConfig] = useState<AccessControlConfig>(DEFAULT_CONFIG);
    const [doorState, setDoorState] = useState<DoorState>('locked');
    const [bridgeStatus, setBridgeStatus] = useState<BridgeStatus>('unknown');
    const [isLoading, setIsLoading] = useState(false);
    const [isTesting, setIsTesting] = useState(false);
    const [lastAction, setLastAction] = useState<string | null>(null);
    const [relockCountdown, setRelockCountdown] = useState<number | null>(null);

    // Camera Snapshot state
    const [snapshotSrc, setSnapshotSrc] = useState<string | null>(null);
    const [isFetchingSnapshot, setIsFetchingSnapshot] = useState(false);
    const [autoRefresh, setAutoRefresh] = useState(false);
    const [snapshotError, setSnapshotError] = useState<string | null>(null);
    const [lastSnapshotTime, setLastSnapshotTime] = useState<string | null>(null);

    // Card Programmer states
    const [isScanning, setIsScanning] = useState(false);
    const [scannedCardNo, setScannedCardNo] = useState<string | null>(null);
    const [selectedMember, setSelectedMember] = useState<any | null>(null);
    const [isProgramming, setIsProgramming] = useState(false);
    const [scanStartTime, setScanStartTime] = useState<string | null>(null);
    const [memberSearch, setMemberSearch] = useState('');

    // Fetch real-time Access Logs from Firestore
    const accessLogsQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(
            collection(firestore, 'accessLog'),
            orderBy('timestamp', 'desc'),
            limit(15)
        );
    }, [firestore]);

    const { data: logs, isLoading: logsLoading } = useCollection<any>(accessLogsQuery);

    // Fetch members for Card Programmer
    const membersQuery = useMemoFirebase(() => {
        if (!firestore) return null;
        return query(collection(firestore, 'members'));
    }, [firestore]);

    const { data: membersList, isLoading: isMembersLoading } = useCollection<any>(membersQuery);

    // Load configuration from Firestore
    useEffect(() => {
        if (!firestore) return;
        const unsub = onSnapshot(doc(firestore, 'settings', 'access-control'), (snap) => {
            if (snap.exists()) {
                setConfig({ ...DEFAULT_CONFIG, ...snap.data() } as AccessControlConfig);
            }
        });
        return () => unsub();
    }, [firestore]);

    // Check doorbell health directly
    useEffect(() => {
        if (!config.doorStationIp || !config.username || !config.password || !config.isEnabled) {
            setBridgeStatus('unknown');
            return;
        }

        const checkHealth = async () => {
            try {
                const res = await fetch('/api/admin/door-control/health', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        ip: config.doorStationIp,
                        port: config.doorStationPort,
                        username: config.username,
                        password: config.password,
                    }),
                    signal: AbortSignal.timeout(5000),
                });
                if (res.ok) {
                    const data = await res.json();
                    if (data.success && data.status === 'online') {
                        setBridgeStatus('online');
                        return;
                    }
                }
                setBridgeStatus('offline');
            } catch {
                setBridgeStatus('offline');
            }
        };

        checkHealth();
        const interval = setInterval(checkHealth, 20000); // Check every 20s
        return () => clearInterval(interval);
    }, [config.doorStationIp, config.doorStationPort, config.username, config.password, config.isEnabled]);

    // Poll for card swipes when isScanning is active
    useEffect(() => {
        if (!isScanning || !scanStartTime) return;

        let active = true;
        let timer: NodeJS.Timeout;

        const poll = async () => {
            try {
                const res = await fetch('/api/admin/door-control/read-card', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        ip: config.doorStationIp,
                        port: config.doorStationPort,
                        username: config.username,
                        password: config.password,
                        scanStart: scanStartTime,
                    }),
                });

                if (!active) return;

                const data = await res.json();
                if (data.success && data.cardNo) {
                    setScannedCardNo(data.cardNo);
                    setIsScanning(false);
                    toast({
                        title: 'Card Scanned',
                        description: `Card number ${data.cardNo} detected from doorbell.`,
                    });
                } else {
                    // Continue polling
                    timer = setTimeout(poll, 1500);
                }
            } catch (err: any) {
                console.error('Error polling card:', err);
                if (active) {
                    timer = setTimeout(poll, 2500); // retry slightly slower on error
                }
            }
        };

        poll();

        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [isScanning, scanStartTime, config, toast]);

    // Relock Countdown Timer Effect
    useEffect(() => {
        if (relockCountdown === null) return;
        if (relockCountdown <= 0) {
            setRelockCountdown(null);
            setDoorState('locked');
            return;
        }
        const timer = setTimeout(() => {
            setRelockCountdown(relockCountdown - 1);
        }, 1000);
        return () => clearTimeout(timer);
    }, [relockCountdown]);

    // Fetch Doorbell Camera Snapshot
    const fetchCameraSnapshot = useCallback(async () => {
        if (!config.isEnabled) return;
        setIsFetchingSnapshot(true);
        setSnapshotError(null);
        try {
            const res = await fetch('/api/admin/door-control/snapshot', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    bridgeUrl: config.bridgeUrl,
                    ip: config.doorStationIp,
                    port: config.doorStationPort,
                    username: config.username,
                    password: config.password,
                    channelId: '101',
                }),
                signal: AbortSignal.timeout(10000),
            });
            const data = await res.json();
            if (data.success && data.image) {
                setSnapshotSrc(`data:${data.mimeType};base64,${data.image}`);
                setLastSnapshotTime(new Date().toLocaleTimeString());
            } else {
                setSnapshotError(data.error || 'Failed to capture snapshot.');
            }
        } catch (err: any) {
            setSnapshotError(err.message || 'Connection timeout while fetching camera frame.');
        } finally {
            setIsFetchingSnapshot(false);
        }
    }, [config]);

    // Auto-Refresh Effect for Camera Feed
    useEffect(() => {
        if (!autoRefresh || !config.isEnabled || bridgeStatus !== 'online') {
            return;
        }

        // Fetch immediately on toggle
        fetchCameraSnapshot();

        const timer = setInterval(() => {
            fetchCameraSnapshot();
        }, 5000); // auto-refresh every 5s

        return () => clearInterval(timer);
    }, [autoRefresh, config.isEnabled, bridgeStatus, fetchCameraSnapshot]);

    const testBridgeConnection = async () => {
        setIsTesting(true);
        try {
            const res = await fetch('/api/admin/door-control/health', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ip: config.doorStationIp,
                    port: config.doorStationPort,
                    username: config.username,
                    password: config.password,
                }),
                signal: AbortSignal.timeout(5000),
            });
            if (res.ok) {
                const data = await res.json();
                if (data.success && data.status === 'online') {
                    setBridgeStatus('online');
                    toast({ title: 'Doorbell Online', description: 'Direct connection to HikVision Doorbell is active.' });
                    return;
                }
            }
            setBridgeStatus('offline');
            toast({ variant: 'destructive', title: 'Connection Error', description: 'Doorbell responded with error or unexpected status.' });
        } catch (error: any) {
            setBridgeStatus('offline');
            toast({ variant: 'destructive', title: 'Doorbell Offline', description: error.message || 'Could not reach Doorbell directly.' });
        } finally {
            setIsTesting(false);
        }
    };

    const handleProgramCard = async () => {
        if (!selectedMember || !scannedCardNo) return;
        setIsProgramming(true);
        try {
            // 1. Call API to enroll user & card on the HikVision door station
            const res = await fetch('/api/admin/door-control/program-card', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    ip: config.doorStationIp,
                    port: config.doorStationPort,
                    username: config.username,
                    password: config.password,
                    memberId: selectedMember.id,
                    cardNo: scannedCardNo,
                    memberName: selectedMember.name,
                }),
            });

            const data = await res.json();

            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Failed to program card on door station.');
            }

            // 2. Update Member document in Firestore (client-side updateDoc)
            await updateDoc(doc(firestore, 'members', selectedMember.id), {
                cardNumber: scannedCardNo,
            });

            // 3. Log card programming action to accessLog
            await addDoc(collection(firestore, 'accessLog'), {
                action: 'card_enroll',
                source: 'dashboard',
                success: true,
                memberName: selectedMember.name,
                memberId: selectedMember.id,
                cardNumber: scannedCardNo,
                timestamp: serverTimestamp(),
            });

            toast({
                title: 'Card Programmed Successfully',
                description: `Card ${scannedCardNo} has been assigned to ${selectedMember.name} and uploaded to Door Station.`,
            });

            // Reset Card Programmer state
            setScannedCardNo(null);
            setSelectedMember(null);
            setMemberSearch('');
        } catch (err: any) {
            console.error('Error programming card:', err);
            toast({
                variant: 'destructive',
                title: 'Programming Failed',
                description: err.message || 'Could not program card.',
            });
        } finally {
            setIsProgramming(false);
        }
    };

    const sendCommand = async (action: string) => {
        if (!config.isEnabled) {
            toast({ variant: 'destructive', title: 'Access Control Disabled', description: 'Please enable it in Settings page first.' });
            return;
        }

        setIsLoading(true);
        try {
            const res = await fetch('/api/admin/door-control', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    bridgeUrl: config.bridgeUrl,
                    ip: config.doorStationIp,
                    port: config.doorStationPort,
                    username: config.username,
                    password: config.password,
                    doorId: config.doorId,
                    action,
                }),
            });

            const data = await res.json();

            if (data.success) {
                const stateMap: Record<string, DoorState> = {
                    open: 'unlocked',
                    close: 'locked',
                    alwaysOpen: 'always_open',
                    alwaysClose: 'lockdown',
                };
                
                const nextState = stateMap[action] || 'locked';
                setDoorState(nextState);
                
                const timeStr = new Date().toLocaleTimeString();
                setLastAction(`${action.toUpperCase()} command executed at ${timeStr}`);
                
                // Track manual action in Firestore accessLog
                if (firestore) {
                    const logActionMap: Record<string, string> = {
                        open: 'manual_unlock',
                        close: 'manual_lock',
                        alwaysOpen: 'always_open',
                        alwaysClose: 'lockdown',
                    };
                    
                    await addDoc(collection(firestore, 'accessLog'), {
                        action: logActionMap[action] || 'manual_unlock',
                        source: 'dashboard',
                        success: true,
                        memberName: user?.displayName || user?.email || 'Administrator',
                        memberId: user?.uid || 'admin',
                        timestamp: serverTimestamp(),
                    });
                }

                toast({ title: 'Success', description: `Relay command '${action}' completed.` });

                // Handle visual 5 second auto-relock countdown for open action
                if (action === 'open') {
                    setRelockCountdown(5);
                } else {
                    setRelockCountdown(null);
                }
            } else {
                toast({ variant: 'destructive', title: 'Command Failed', description: data.error || 'Bridge returned an error.' });
                
                // Log failed attempt
                if (firestore) {
                    await addDoc(collection(firestore, 'accessLog'), {
                        action: 'deny',
                        source: 'dashboard',
                        success: false,
                        reason: data.error || 'Bridge returned an error.',
                        memberName: user?.displayName || user?.email || 'Administrator',
                        memberId: user?.uid || 'admin',
                        timestamp: serverTimestamp(),
                    });
                }
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Network Error', description: error.message });
        } finally {
            setIsLoading(false);
        }
    };

    const stateConfig = {
        locked: { 
            color: 'bg-slate-600 border-slate-700', 
            label: 'SECURED', 
            icon: Lock, 
            ring: 'ring-slate-200/50',
            glow: 'shadow-slate-500/20',
            textColor: 'text-slate-700',
            description: 'Relay is locked. Door strike is secure.'
        },
        unlocked: { 
            color: 'bg-emerald-500 border-emerald-600', 
            label: 'ACCESS GRANTED', 
            icon: Unlock, 
            ring: 'ring-emerald-200/60 animate-ping',
            glow: 'shadow-emerald-500/40 shadow-lg animate-pulse',
            textColor: 'text-emerald-600',
            description: 'Relay is temporarily active. Strike released.'
        },
        always_open: { 
            color: 'bg-amber-500 border-amber-600', 
            label: 'ALWAYS OPEN', 
            icon: DoorOpen, 
            ring: 'ring-amber-200/50',
            glow: 'shadow-amber-500/30',
            textColor: 'text-amber-600',
            description: 'Relay is permanently released for free access.'
        },
        lockdown: { 
            color: 'bg-red-600 border-red-700', 
            label: 'LOCKDOWN ACTIVE', 
            icon: ShieldAlert, 
            ring: 'ring-red-200/50 animate-pulse',
            glow: 'shadow-red-500/40 shadow-lg',
            textColor: 'text-red-600',
            description: 'System locked down. Remote credentials restricted.'
        },
    };

    const filteredMembers = (membersList || [])
        .filter((m: any) => {
            // Filter out temporary day-pass guests
            const isGuest = m.email?.includes('@guest.local') || m.name?.includes('Walk-in');
            if (isGuest) return false;

            if (!memberSearch) return true;
            
            const name = m.name ? m.name.toLowerCase() : '';
            const email = m.email ? m.email.toLowerCase() : '';
            const searchLower = memberSearch.toLowerCase();
            return name.includes(searchLower) || email.includes(searchLower);
        })
        .sort((a: any, b: any) => (a.name || '').localeCompare(b.name || ''));

    const currentState = stateConfig[doorState];
    const StateIcon = currentState.icon;

    return (
        <div className="space-y-6 max-w-7xl mx-auto p-4 md:p-6">
            {/* Header Area */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-200 pb-5">
                <div>
                    <h1 className="text-3xl font-extrabold tracking-tight bg-gradient-to-r from-slate-900 to-slate-700 bg-clip-text text-transparent flex items-center gap-2">
                        <Lock className="w-8 h-8 text-cyan-600" /> Door & Access Control
                    </h1>
                    <p className="text-muted-foreground mt-1">
                        Control relay states and monitor HikVision doorbell activity stream.
                    </p>
                </div>
                
                <div className="flex items-center gap-2">
                    {/* Doorbell Status */}
                    {bridgeStatus === 'online' ? (
                        <Badge className="bg-emerald-50 text-emerald-700 hover:bg-emerald-50 border-emerald-200 border px-3 py-1 font-semibold flex items-center gap-1.5 shadow-sm">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                            Doorbell Online
                        </Badge>
                    ) : bridgeStatus === 'offline' ? (
                        <Badge className="bg-red-50 text-red-700 hover:bg-red-50 border-red-200 border px-3 py-1 font-semibold flex items-center gap-1.5 shadow-sm">
                            <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                            Doorbell Offline
                        </Badge>
                    ) : (
                        <Badge className="bg-slate-50 text-slate-500 hover:bg-slate-50 border-slate-200 border px-3 py-1 font-semibold flex items-center gap-1.5 shadow-sm">
                            <span className="w-2 h-2 rounded-full bg-slate-400" />
                            Doorbell Status Unknown
                        </Badge>
                    )}

                    {/* Enabled status */}
                    {config.isEnabled ? (
                        <Badge className="bg-cyan-50 text-cyan-700 hover:bg-cyan-50 border-cyan-200 border px-3 py-1 font-semibold shadow-sm">
                            Integration Active
                        </Badge>
                    ) : (
                        <Badge className="bg-amber-50 text-amber-700 hover:bg-amber-50 border-amber-200 border px-3 py-1 font-semibold shadow-sm">
                            Disabled
                        </Badge>
                    )}
                </div>
            </div>

            {/* Grid Layout - 3 Symmetric Columns */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                
                {/* Column 1: Relay Controller & Card Programmer */}
                <div className="space-y-6 flex flex-col">
                    {/* Relay Controller */}
                    <Card className="border-none shadow-xl bg-gradient-to-b from-white/70 to-white/50 backdrop-blur-md ring-1 ring-slate-200 overflow-hidden flex flex-col justify-between">
                        <div>
                            <CardHeader className="border-b border-slate-100 bg-slate-50/30">
                                <CardTitle className="text-lg font-bold flex items-center gap-2">
                                    <Activity className="w-5 h-5 text-cyan-600" /> Relay Controller
                                </CardTitle>
                                <CardDescription>
                                    Trigger secure door relay pulses or lockdowns.
                                </CardDescription>
                            </CardHeader>
                            
                            <CardContent className="pt-8 px-6 space-y-6 flex flex-col items-center">
                                {/* Visual State Indicator */}
                                <div className="relative flex flex-col items-center">
                                    <div className={`relative w-36 h-36 rounded-full flex items-center justify-center border-4 ${currentState.color} ${currentState.glow} transition-all duration-500 z-10`}>
                                        <div className="absolute inset-0 rounded-full border-8 border-white/20" />
                                        <StateIcon className="w-12 h-12 text-white transition-transform duration-300 hover:scale-115" />
                                        
                                        {relockCountdown !== null && (
                                            <div className="absolute -bottom-1 bg-slate-900 text-white text-[10px] font-extrabold px-2.5 py-0.5 rounded-full shadow-md animate-bounce">
                                                Securing: {relockCountdown}s
                                            </div>
                                        )}
                                    </div>
                                    <div className={`absolute inset-0 rounded-full w-36 h-36 ring-8 ${currentState.ring} -z-0`} />
                                </div>

                                <div className="text-center space-y-1.5 max-w-sm">
                                    <h3 className={`text-xl font-black tracking-widest ${currentState.textColor}`}>
                                        {currentState.label}
                                    </h3>
                                    <p className="text-xs text-slate-500 leading-relaxed">
                                        {currentState.description}
                                    </p>
                                </div>

                                {/* Relock progress bar */}
                                {relockCountdown !== null && (
                                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                                        <div 
                                            className="h-full bg-emerald-500 transition-all duration-1000 ease-linear"
                                            style={{ width: `${(relockCountdown / 5) * 100}%` }}
                                        />
                                    </div>
                                )}
                            </CardContent>
                        </div>

                        {/* Actions group */}
                        <div className="p-6 bg-slate-50/20 border-t border-slate-100/50 space-y-3">
                            <div className="grid grid-cols-2 gap-2">
                                <Button
                                    id="page-door-unlock-btn"
                                    size="sm"
                                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-5 shadow-sm"
                                    onClick={() => sendCommand('open')}
                                    disabled={isLoading || bridgeStatus === 'offline' || !config.isEnabled}
                                >
                                    {isLoading ? <Loader2 className="w-4 h-4 animate-spin mr-1.5" /> : <Unlock className="w-4 h-4 mr-1.5" />}
                                    Unlock Door
                                </Button>

                                <Button
                                    id="page-door-lock-btn"
                                    size="sm"
                                    variant="outline"
                                    className="border-slate-300 hover:bg-slate-50 font-bold py-5"
                                    onClick={() => sendCommand('close')}
                                    disabled={isLoading || bridgeStatus === 'offline' || !config.isEnabled}
                                >
                                    <Lock className="w-4 h-4 mr-1.5 text-slate-600" />
                                    Lock / Secure
                                </Button>
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <Button
                                    id="page-door-always-open-btn"
                                    variant="ghost"
                                    size="sm"
                                    className="text-amber-700 hover:text-amber-800 hover:bg-amber-50 font-semibold border border-dashed border-amber-200 py-4 text-xs"
                                    onClick={() => sendCommand('alwaysOpen')}
                                    disabled={isLoading || bridgeStatus === 'offline' || !config.isEnabled}
                                >
                                    <DoorOpen className="w-3.5 h-3.5 mr-1" /> Always Open
                                </Button>
                                <Button
                                    id="page-door-lockdown-btn"
                                    variant="ghost"
                                    size="sm"
                                    className="text-red-700 hover:text-red-800 hover:bg-red-50 font-semibold border border-dashed border-red-200 py-4 text-xs"
                                    onClick={() => sendCommand('alwaysClose')}
                                    disabled={isLoading || bridgeStatus === 'offline' || !config.isEnabled}
                                >
                                    <ShieldAlert className="w-3.5 h-3.5 mr-1" /> Lockdown
                                </Button>
                            </div>

                            {lastAction && (
                                <p className="text-[10px] text-slate-400 font-semibold text-center mt-2 leading-none">
                                    {lastAction}
                                </p>
                            )}
                        </div>
                    </Card>

                    {/* Card Programmer */}
                    <Card className="border-none shadow-xl bg-gradient-to-b from-white/70 to-white/50 backdrop-blur-md ring-1 ring-slate-200 overflow-hidden flex flex-col justify-between">
                        <CardHeader className="border-b border-slate-100 bg-slate-50/30 pb-3">
                            <CardTitle className="text-lg font-bold flex items-center gap-2">
                                <CreditCard className="w-5 h-5 text-cyan-600" /> Card Programmer
                            </CardTitle>
                            <CardDescription>
                                Enroll member access cards using the doorbell scanner.
                            </CardDescription>
                        </CardHeader>
                        
                        <CardContent className="p-6 space-y-4">
                            {isScanning ? (
                                <div className="flex flex-col items-center justify-center py-6 px-4 border border-dashed border-cyan-200 bg-cyan-50/20 rounded-xl space-y-4 animate-pulse">
                                    <Loader2 className="w-8 h-8 animate-spin text-cyan-600" />
                                    <div className="text-center">
                                        <p className="text-sm font-bold text-cyan-800">Scanning Mode Active</p>
                                        <p className="text-xs text-cyan-600 mt-1">Swipe card on physical doorbell reader now...</p>
                                    </div>
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        className="border-cyan-300 hover:bg-cyan-50 font-bold"
                                        onClick={() => setIsScanning(false)}
                                    >
                                        <X className="w-4 h-4 mr-1.5" /> Cancel Scan
                                    </Button>
                                </div>
                            ) : !scannedCardNo ? (
                                <div className="flex flex-col items-center justify-center py-6 px-4 border border-dashed border-slate-200 bg-slate-50/50 rounded-xl space-y-3">
                                    <CreditCard className="w-8 h-8 text-slate-400" />
                                    <div className="text-center">
                                        <p className="text-xs font-semibold text-slate-500">No active card scan</p>
                                        <p className="text-[10px] text-slate-400 mt-0.5">Click scan to capture swipe event from physical doorbell reader.</p>
                                    </div>
                                    <Button
                                        size="sm"
                                        className="bg-cyan-600 hover:bg-cyan-700 text-white font-bold w-full"
                                        onClick={() => {
                                            setScanStartTime(new Date().toISOString());
                                            setScannedCardNo(null);
                                            setIsScanning(true);
                                            setSelectedMember(null);
                                            setMemberSearch('');
                                        }}
                                        disabled={bridgeStatus !== 'online' || !config.isEnabled}
                                    >
                                        <Wifi className="w-4 h-4 mr-1.5" /> Scan New Card
                                    </Button>
                                </div>
                            ) : (
                                <div className="space-y-4">
                                    <div className="flex items-center justify-between p-3 bg-emerald-50 border border-emerald-200 rounded-xl">
                                        <div className="flex items-center gap-2">
                                            <CheckCircle className="w-5 h-5 text-emerald-600" />
                                            <div>
                                                <p className="text-xs font-bold text-emerald-800">Card Detected</p>
                                                <p className="text-[11px] font-mono text-emerald-600 font-bold">{scannedCardNo}</p>
                                            </div>
                                        </div>
                                        <Button
                                            size="sm"
                                            variant="ghost"
                                            className="text-slate-500 hover:text-slate-800 hover:bg-slate-100 font-semibold h-7 text-[10px] px-2 border"
                                            onClick={() => {
                                                setScanStartTime(new Date().toISOString());
                                                setScannedCardNo(null);
                                                setIsScanning(true);
                                                setSelectedMember(null);
                                                setMemberSearch('');
                                            }}
                                        >
                                            Rescan
                                        </Button>
                                    </div>

                                    {/* Member assignment search input */}
                                    <div className="space-y-1.5 relative">
                                        <label className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Assign to Member</label>
                                        
                                        {!selectedMember ? (
                                            <>
                                                <div className="relative">
                                                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
                                                    <input
                                                        type="text"
                                                        placeholder="Search members by name/email..."
                                                        className="w-full bg-white border border-slate-200 rounded-lg pl-9 pr-3 py-1.5 text-sm outline-none focus:border-cyan-500 focus:ring-1 focus:ring-cyan-500/20 transition-all font-medium"
                                                        value={memberSearch}
                                                        onChange={(e) => setMemberSearch(e.target.value)}
                                                    />
                                                </div>
                                                
                                                {memberSearch && (
                                                    <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-lg shadow-lg z-20 max-h-40 overflow-y-auto divide-y divide-slate-100">
                                                        {isMembersLoading ? (
                                                            <div className="p-3 text-center text-xs text-slate-400">Loading...</div>
                                                        ) : filteredMembers.length === 0 ? (
                                                            <div className="p-3 text-center text-xs text-slate-400 font-medium">No members found</div>
                                                        ) : (
                                                            filteredMembers.map((m: any) => (
                                                                <div
                                                                    key={m.id}
                                                                    className="p-2 hover:bg-slate-50 cursor-pointer flex items-center justify-between text-left"
                                                                    onClick={() => {
                                                                        setSelectedMember(m);
                                                                        setMemberSearch('');
                                                                    }}
                                                                >
                                                                    <div>
                                                                        <p className="text-xs font-bold text-slate-800">{m.name}</p>
                                                                        <p className="text-[10px] text-slate-400 truncate max-w-[180px]">{m.email}</p>
                                                                    </div>
                                                                    {m.cardNumber ? (
                                                                        <Badge variant="outline" className="text-[9px] bg-slate-50 text-slate-400 scale-90 border">
                                                                            Card: {m.cardNumber.substring(0, 5)}...
                                                                        </Badge>
                                                                    ) : (
                                                                        <Badge variant="outline" className="text-[9px] bg-amber-50 text-amber-600 scale-90 border-amber-200 border">
                                                                            No Card
                                                                        </Badge>
                                                                    )}
                                                                </div>
                                                            ))
                                                        )}
                                                    </div>
                                                )}
                                            </>
                                        ) : (
                                            <div className="flex items-center justify-between p-2.5 bg-slate-50 border border-slate-200 rounded-lg">
                                                <div>
                                                    <p className="text-xs font-bold text-slate-800">{selectedMember.name}</p>
                                                    <p className="text-[10px] text-slate-400 truncate max-w-[200px]">{selectedMember.email}</p>
                                                    {selectedMember.cardNumber && (
                                                        <p className="text-[9px] text-amber-600 font-semibold mt-0.5">
                                                            Will overwrite existing card: {selectedMember.cardNumber}
                                                        </p>
                                                    )}
                                                </div>
                                                <Button
                                                    size="sm"
                                                    variant="ghost"
                                                    className="h-7 w-7 p-0 rounded-full hover:bg-slate-200 text-slate-500 flex items-center justify-center shrink-0"
                                                    onClick={() => setSelectedMember(null)}
                                                >
                                                    <X className="w-3.5 h-3.5" />
                                                </Button>
                                            </div>
                                        )}
                                    </div>

                                    {scannedCardNo && selectedMember && (
                                        <div className="pt-3 border-t border-slate-100 flex items-center gap-2">
                                            <Button
                                                size="sm"
                                                className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold w-full py-4 shadow-sm"
                                                onClick={handleProgramCard}
                                                disabled={isProgramming}
                                            >
                                                {isProgramming ? (
                                                    <>
                                                        <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />
                                                        Programming...
                                                    </>
                                                ) : (
                                                    <>
                                                        <UserCheck className="w-4 h-4 mr-1.5" />
                                                        Program & Link Card
                                                    </>
                                                )}
                                            </Button>
                                        </div>
                                    )}
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>

                {/* Column 2: Camera Snapshot Monitor */}
                <div className="space-y-6 flex flex-col">
                    <Card className="border-none shadow-xl bg-gradient-to-b from-white/70 to-white/50 backdrop-blur-md ring-1 ring-slate-200 overflow-hidden flex-1 flex flex-col justify-between">
                        <div>
                            <CardHeader className="border-b border-slate-100 bg-slate-50/30">
                                <CardTitle className="text-lg font-bold flex items-center justify-between">
                                    <span className="flex items-center gap-2">
                                        <Camera className="w-5 h-5 text-cyan-600" /> Camera Monitor
                                    </span>
                                    {autoRefresh && config.isEnabled && bridgeStatus === 'online' && (
                                        <Badge className="bg-emerald-500 hover:bg-emerald-600 text-white border-none text-[9px] px-2 py-0.5 animate-pulse">
                                            LIVE UPDATE
                                        </Badge>
                                    )}
                                </CardTitle>
                                <CardDescription>
                                    Visual connectivity check of the door camera channel.
                                </CardDescription>
                            </CardHeader>
                            
                            <CardContent className="pt-6 px-6 space-y-4">
                                {/* Video View Window */}
                                <div className="relative aspect-[16/10] bg-slate-950 rounded-lg overflow-hidden border border-slate-800/80 shadow-inner flex items-center justify-center">
                                    {snapshotSrc ? (
                                        // eslint-disable-next-line @next/next/no-img-element
                                        <img 
                                            src={snapshotSrc} 
                                            alt="Doorbell Snapshot" 
                                            className="w-full h-full object-cover transition-opacity duration-300"
                                        />
                                    ) : snapshotError ? (
                                        <div className="p-4 text-center space-y-2">
                                            <VideoOff className="w-8 h-8 text-red-500 mx-auto" />
                                            <p className="text-xs text-slate-300 font-bold">Camera Stream Error</p>
                                            <p className="text-[10px] text-red-400 max-w-[200px] mx-auto leading-normal">{snapshotError}</p>
                                        </div>
                                    ) : (
                                        <div className="text-center space-y-2">
                                            <Camera className="w-8 h-8 text-slate-700 mx-auto animate-pulse" />
                                            <p className="text-xs text-slate-500 font-medium">Camera Feed Ready</p>
                                            <p className="text-[10px] text-slate-600 max-w-[200px] mx-auto">Click "Capture Frame" to pull snapshot.</p>
                                        </div>
                                    )}

                                    {/* Glassmorphic Time overlay */}
                                    {lastSnapshotTime && !snapshotError && (
                                        <div className="absolute bottom-2 left-2 bg-slate-900/60 backdrop-blur-md border border-white/10 px-2 py-0.5 rounded text-[9px] font-mono text-white/90">
                                            Refreshed: {lastSnapshotTime}
                                        </div>
                                    )}

                                    {/* Spinner Overlay */}
                                    {isFetchingSnapshot && (
                                        <div className="absolute inset-0 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center">
                                            <div className="flex items-center gap-2 text-white bg-slate-900/80 border border-white/15 px-3 py-2 rounded-lg shadow-xl">
                                                <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
                                                <span className="text-xs font-semibold">Capturing image...</span>
                                            </div>
                                        </div>
                                    )}
                                </div>

                                <div className="text-xs text-slate-500 leading-normal bg-slate-50/50 p-2.5 rounded-lg border border-slate-100/60">
                                    <p className="font-bold flex items-center gap-1 text-[11px] text-slate-600">
                                        <Video className="w-3.5 h-3.5 text-cyan-600" /> Channel 101 Streaming
                                    </p>
                                    <p className="text-[10px] text-slate-400 mt-0.5">Loads static frames directly from doorbell ISAPI image buffers. Prevents video stream overhead on POS server.</p>
                                </div>
                            </CardContent>
                        </div>

                        {/* Camera Actions */}
                        <div className="p-6 bg-slate-50/20 border-t border-slate-100/50 flex items-center justify-between gap-3">
                            <Button
                                id="page-camera-snapshot-btn"
                                size="sm"
                                variant="outline"
                                className="flex-1 border-slate-300 hover:bg-slate-50 font-bold py-5 shadow-sm gap-1.5"
                                onClick={fetchCameraSnapshot}
                                disabled={isFetchingSnapshot || bridgeStatus === 'offline' || !config.isEnabled}
                            >
                                <Camera className="w-4 h-4" />
                                Capture Frame
                            </Button>

                            <Button
                                id="page-camera-auto-btn"
                                size="sm"
                                variant={autoRefresh ? 'default' : 'outline'}
                                className={`flex-1 font-bold py-5 shadow-sm gap-1.5 transition-all ${autoRefresh ? 'bg-cyan-600 hover:bg-cyan-700 text-white' : 'border-slate-300 hover:bg-slate-50'}`}
                                onClick={() => setAutoRefresh(!autoRefresh)}
                                disabled={bridgeStatus === 'offline' || !config.isEnabled}
                            >
                                <RefreshCw className={`w-4 h-4 ${autoRefresh && 'animate-spin'}`} />
                                {autoRefresh ? 'Auto Update: On' : 'Auto Update: Off'}
                            </Button>
                        </div>
                    </Card>
                </div>

                {/* Column 3: Live Access Logs feed */}
                <div className="space-y-6 flex flex-col h-[calc(100vh-210px)] min-h-[500px]">
                    <Card className="border-none shadow-xl bg-gradient-to-b from-white/70 to-white/50 backdrop-blur-md ring-1 ring-slate-200 overflow-hidden flex-1 flex flex-col justify-between">
                        <CardHeader className="border-b border-slate-100 bg-slate-50/30 flex flex-row items-center justify-between shrink-0 pb-3">
                            <div>
                                <CardTitle className="text-lg font-bold flex items-center gap-2">
                                    <FileText className="w-5 h-5 text-slate-500" /> Access Logs
                                </CardTitle>
                                <CardDescription>
                                    Real-time swipe & control stream.
                                </CardDescription>
                            </div>
                            <Activity className="w-4 h-4 text-cyan-600 animate-pulse" />
                        </CardHeader>
                        
                        <CardContent className="flex-1 overflow-y-auto pt-4 px-4 pb-2 space-y-3">
                            {logsLoading ? (
                                <div className="flex flex-col items-center justify-center h-full py-12 text-slate-400 gap-2">
                                    <Loader2 className="w-6 h-6 animate-spin text-slate-300" />
                                    <span className="text-xs font-semibold">Subscribing to access logs...</span>
                                </div>
                            ) : logs && logs.length > 0 ? (
                                logs.map((log) => {
                                    const date = log.timestamp?.toDate ? log.timestamp.toDate() : new Date(log.timestamp);
                                    const timeStr = date ? format(date, 'MMM d, HH:mm:ss') : 'N/A';
                                    
                                    const actionLabels: Record<string, { label: string, color: string }> = {
                                        manual_unlock: { label: 'Manual Unlock', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                                        manual_lock: { label: 'Manual Lock', color: 'bg-slate-50 text-slate-700 border-slate-200' },
                                        always_open: { label: 'Free Access', color: 'bg-amber-50 text-amber-700 border-amber-200' },
                                        lockdown: { label: 'Lockdown', color: 'bg-red-50 text-red-700 border-red-200' },
                                        unlock: { label: 'Unlock Pulse', color: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                                        deny: { label: 'Denied', color: 'bg-red-50 text-red-700 border-red-200' },
                                        card_swipe: { label: 'Card Swipe', color: 'bg-blue-50 text-blue-700 border-blue-200' },
                                        card_enroll: { label: 'Card Programmed', color: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
                                    };
                                    
                                    const logStyle = actionLabels[log.action] || { label: log.action, color: 'bg-slate-50 text-slate-500 border-slate-200' };

                                    return (
                                        <div 
                                            key={log.id} 
                                            className="p-3 border border-slate-100 bg-white/70 hover:bg-white transition-colors rounded-lg shadow-sm flex items-start gap-3"
                                        >
                                            <div className="mt-0.5">
                                                {log.success ? (
                                                    <CheckCircle className="w-4 h-4 text-emerald-500" />
                                                ) : (
                                                    <XCircle className="w-4 h-4 text-red-500" />
                                                )}
                                            </div>
                                            
                                            <div className="flex-1 min-w-0 space-y-1">
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className="font-bold text-xs text-slate-800 truncate">
                                                        {log.memberName || 'Unknown'}
                                                    </span>
                                                    <Badge variant="outline" className={`text-[9px] uppercase tracking-wider px-1.5 py-0 ${logStyle.color}`}>
                                                        {logStyle.label}
                                                    </Badge>
                                                </div>
                                                
                                                {log.cardNumber && (
                                                    <p className="text-[10px] font-mono text-slate-400">Card: {log.cardNumber}</p>
                                                )}
                                                
                                                {log.reason && (
                                                    <p className="text-[10px] text-red-500 font-semibold bg-red-50/50 px-1.5 py-0.5 rounded border border-red-100 max-w-fit">
                                                        Reason: {log.reason}
                                                    </p>
                                                )}

                                                <div className="flex items-center gap-1 text-[9px] text-slate-400 font-medium">
                                                    <Clock className="w-3 h-3 text-slate-300" />
                                                    <span>{timeStr}</span>
                                                    {log.source && (
                                                        <>
                                                            <span>•</span>
                                                            <span className="capitalize">{log.source}</span>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })
                            ) : (
                                <div className="flex flex-col items-center justify-center h-full py-12 text-slate-400 text-center gap-2">
                                    <Activity className="w-8 h-8 text-slate-200" />
                                    <p className="text-xs font-medium italic">No access logs found.</p>
                                    <p className="text-[10px] text-slate-400 max-w-[180px]">Manual door operations and card swipes will be recorded here.</p>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                </div>
            </div>

            {/* Hardware Diagnostics Card - Full Width Footer style */}
            <Card className="border-none shadow-lg bg-white/60 backdrop-blur-md ring-1 ring-slate-200/80">
                <CardHeader className="pb-3 border-b border-slate-100">
                    <CardTitle className="text-lg font-bold flex items-center justify-between">
                        <span className="flex items-center gap-2">
                            <Settings className="w-5 h-5 text-slate-500" /> Hardware Diagnostics & Config Link
                        </span>
                        <Link href="/settings">
                            <Button size="sm" variant="ghost" className="h-8 font-semibold text-cyan-600 hover:text-cyan-700 hover:bg-cyan-50">
                                Edit Settings <Settings className="w-3.5 h-3.5 ml-1" />
                            </Button>
                        </Link>
                    </CardTitle>
                </CardHeader>
                <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-4 gap-4">
                    <div>
                        <span className="text-xs uppercase tracking-wider text-slate-400 font-bold">Bridge URL (Bypassed)</span>
                        <p className="text-sm font-semibold text-slate-700 font-mono mt-0.5">{config.bridgeUrl || 'Not configured'}</p>
                    </div>
                    <div>
                        <span className="text-xs uppercase tracking-wider text-slate-400 font-bold">Door Station IP</span>
                        <p className="text-sm font-semibold text-slate-700 font-mono mt-0.5">{config.doorStationIp || 'Not configured'}:{config.doorStationPort || '80'}</p>
                    </div>
                    <div>
                        <span className="text-xs uppercase tracking-wider text-slate-400 font-bold">Relay Channel / Door ID</span>
                        <p className="text-sm font-semibold text-slate-700 font-mono mt-0.5">{config.doorId || '1'}</p>
                    </div>
                    <div className="flex items-end justify-between">
                        <div>
                            <span className="text-xs uppercase tracking-wider text-slate-400 font-bold">ISAPI Credentials</span>
                            <p className="text-sm font-semibold text-slate-700 mt-0.5">User: {config.username || 'admin'}</p>
                        </div>
                        
                        <Button 
                            size="sm" 
                            variant="outline" 
                            onClick={testBridgeConnection} 
                            disabled={isTesting || !config.isEnabled}
                            className="h-8 text-xs font-bold gap-1 shadow-sm shrink-0"
                        >
                            {isTesting ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                            Test Sync
                        </Button>
                    </div>

                    {!config.isEnabled && (
                        <div className="md:col-span-4 p-3 bg-amber-50 border border-amber-200 rounded-lg flex gap-2.5 items-start mt-2">
                            <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                            <div className="text-xs text-amber-800">
                                <p className="font-bold">Integration is Disabled</p>
                                <p className="mt-0.5">Go to the Settings page, toggle "Enable Door Control" and save configuration parameters to begin remote operations.</p>
                            </div>
                        </div>
                    )}
                </CardContent>
            </Card>
        </div>
    );
}

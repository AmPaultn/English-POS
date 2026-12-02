'use client';

import { useState, useEffect } from 'react';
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
import { useFirestore } from '@/firebase';
import { doc, onSnapshot } from 'firebase/firestore';
import { Lock, Unlock, ShieldAlert, DoorOpen, Loader2, Wifi, WifiOff } from 'lucide-react';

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

export default function DoorControlCard() {
    const { toast } = useToast();
    const firestore = useFirestore();
    const [config, setConfig] = useState<AccessControlConfig>(DEFAULT_CONFIG);
    const [doorState, setDoorState] = useState<DoorState>('locked');
    const [bridgeStatus, setBridgeStatus] = useState<BridgeStatus>('unknown');
    const [isLoading, setIsLoading] = useState(false);
    const [lastAction, setLastAction] = useState<string | null>(null);

    // Load config from Firestore
    useEffect(() => {
        if (!firestore) return;
        const unsub = onSnapshot(doc(firestore, 'settings', 'access-control'), (snap) => {
            if (snap.exists()) {
                setConfig({ ...DEFAULT_CONFIG, ...snap.data() } as AccessControlConfig);
            }
        });
        return () => unsub();
    }, [firestore]);

    // Check bridge health
    useEffect(() => {
        if (!config.bridgeUrl || !config.isEnabled) {
            setBridgeStatus('unknown');
            return;
        }

        const checkHealth = async () => {
            try {
                const res = await fetch(`${config.bridgeUrl}/health`, { signal: AbortSignal.timeout(3000) });
                if (res.ok) {
                    setBridgeStatus('online');
                } else {
                    setBridgeStatus('offline');
                }
            } catch {
                setBridgeStatus('offline');
            }
        };

        checkHealth();
        const interval = setInterval(checkHealth, 30000); // Check every 30s
        return () => clearInterval(interval);
    }, [config.bridgeUrl, config.isEnabled]);

    const sendCommand = async (action: string) => {
        if (!config.isEnabled) {
            toast({ variant: 'destructive', title: 'Access Control Disabled', description: 'Enable it in Settings first.' });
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
                setDoorState(stateMap[action] || 'locked');
                setLastAction(`${action.toUpperCase()} at ${new Date().toLocaleTimeString()}`);
                toast({ title: 'Command Sent', description: `Door ${action} command executed successfully.` });

                // Auto-relock after 5 seconds for single unlock
                if (action === 'open') {
                    setTimeout(() => setDoorState('locked'), 5000);
                }
            } else {
                toast({ variant: 'destructive', title: 'Command Failed', description: data.error || 'Bridge returned an error.' });
            }
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Network Error', description: error.message });
        } finally {
            setIsLoading(false);
        }
    };

    if (!config.isEnabled) {
        return (
            <Card className="border-none shadow-md bg-white/50 ring-1 ring-slate-200 opacity-60">
                <CardHeader className="pb-2">
                    <CardTitle className="text-lg flex items-center gap-2">
                        <Lock className="w-5 h-5 text-slate-400" /> Door Control
                    </CardTitle>
                    <CardDescription>Configure in Settings → Access Control.</CardDescription>
                </CardHeader>
                <CardContent>
                    <div className="flex items-center justify-center py-4 text-sm text-slate-400 italic">
                        Access control is not configured.
                    </div>
                </CardContent>
            </Card>
        );
    }

    const stateConfig = {
        locked: { color: 'bg-slate-600', label: 'LOCKED', icon: Lock, ring: 'ring-slate-300' },
        unlocked: { color: 'bg-emerald-500', label: 'UNLOCKED', icon: Unlock, ring: 'ring-emerald-300' },
        always_open: { color: 'bg-amber-500', label: 'ALWAYS OPEN', icon: DoorOpen, ring: 'ring-amber-300' },
        lockdown: { color: 'bg-red-600', label: 'LOCKDOWN', icon: ShieldAlert, ring: 'ring-red-300' },
    };

    const currentState = stateConfig[doorState];
    const StateIcon = currentState.icon;

    return (
        <Card className="border-none shadow-md bg-white/50 ring-1 ring-slate-200 overflow-hidden">
            <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                    <div>
                        <CardTitle className="text-lg flex items-center gap-2">
                            <Lock className="w-5 h-5 text-cyan-600" /> Door Control
                        </CardTitle>
                        <CardDescription>DS-KV6113-WPE1(C) · {config.doorStationIp}</CardDescription>
                    </div>
                    <div className="flex items-center gap-2">
                        {bridgeStatus === 'online' ? (
                            <Badge variant="outline" className="text-[9px] border-emerald-200 text-emerald-700 bg-emerald-50 gap-1">
                                <Wifi className="w-3 h-3" /> Bridge
                            </Badge>
                        ) : bridgeStatus === 'offline' ? (
                            <Badge variant="outline" className="text-[9px] border-red-200 text-red-700 bg-red-50 gap-1">
                                <WifiOff className="w-3 h-3" /> Offline
                            </Badge>
                        ) : (
                            <Badge variant="outline" className="text-[9px] text-slate-400 gap-1">
                                <WifiOff className="w-3 h-3" /> Unknown
                            </Badge>
                        )}
                    </div>
                </div>
            </CardHeader>
            <CardContent className="space-y-4">
                {/* State Indicator */}
                <div className="flex items-center justify-center py-3">
                    <div className={`w-20 h-20 rounded-full ${currentState.color} flex items-center justify-center ring-4 ${currentState.ring} transition-all duration-500`}>
                        <StateIcon className="w-8 h-8 text-white" />
                    </div>
                </div>
                <div className="text-center">
                    <span className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500">
                        {currentState.label}
                    </span>
                </div>

                {/* Action Buttons */}
                <div className="grid grid-cols-2 gap-2">
                    <Button
                        id="door-unlock-btn"
                        size="sm"
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold gap-1"
                        onClick={() => sendCommand('open')}
                        disabled={isLoading || bridgeStatus === 'offline'}
                    >
                        {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Unlock className="w-4 h-4" />}
                        Unlock
                    </Button>
                    <Button
                        id="door-lock-btn"
                        size="sm"
                        variant="outline"
                        className="font-bold gap-1"
                        onClick={() => sendCommand('close')}
                        disabled={isLoading || bridgeStatus === 'offline'}
                    >
                        <Lock className="w-4 h-4" /> Lock
                    </Button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                    <Button
                        id="door-always-open-btn"
                        size="sm"
                        variant="ghost"
                        className="text-amber-600 hover:bg-amber-50 hover:text-amber-700 font-bold gap-1 text-[11px]"
                        onClick={() => sendCommand('alwaysOpen')}
                        disabled={isLoading || bridgeStatus === 'offline'}
                    >
                        <DoorOpen className="w-3.5 h-3.5" /> Always Open
                    </Button>
                    <Button
                        id="door-lockdown-btn"
                        size="sm"
                        variant="ghost"
                        className="text-red-600 hover:bg-red-50 hover:text-red-700 font-bold gap-1 text-[11px]"
                        onClick={() => sendCommand('alwaysClose')}
                        disabled={isLoading || bridgeStatus === 'offline'}
                    >
                        <ShieldAlert className="w-3.5 h-3.5" /> Lockdown
                    </Button>
                </div>

                {/* Last Action */}
                {lastAction && (
                    <div className="text-center text-[9px] text-slate-400 font-medium">
                        Last: {lastAction}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}

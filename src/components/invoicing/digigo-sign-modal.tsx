'use client';

import { useState, useEffect } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { 
  ShieldCheck, 
  Key, 
  Lock, 
  Smartphone, 
  CheckCircle2, 
  Loader2, 
  FileText,
  AlertCircle,
  ExternalLink
} from 'lucide-react';
import type { Invoice, Member } from '@/lib/types';
import { APP_CONFIG, formatCurrency } from '@/lib/app-config';

interface DigiGoSignModalProps {
  isOpen: boolean;
  onClose: () => void;
  invoice: Invoice | null;
  customer?: Member | null;
  onSignedSuccess: () => void;
}

export function DigiGoSignModal({
  isOpen,
  onClose,
  invoice,
  customer,
  onSignedSuccess,
}: DigiGoSignModalProps) {
  const { toast } = useToast();

  const [step, setStep] = useState<'init' | 'otp' | 'success'>('init');
  const [isLoading, setIsLoading] = useState(false);
  const [pinCode, setPinCode] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [txId, setTxId] = useState('');
  const [docHash, setDocHash] = useState('');
  const [isSandbox, setIsSandbox] = useState(true);
  const [signedDetails, setSignedDetails] = useState<{
    signedAt?: string;
    signerName?: string;
    certSerial?: string;
  } | null>(null);

  useEffect(() => {
    if (isOpen && invoice) {
      if (invoice.digigoStatus === 'signed') {
        setSignedDetails({
          signedAt: invoice.digigoSignedAt,
          signerName: invoice.digigoSignerName,
          certSerial: invoice.digigoCertSerial,
        });
        setDocHash(invoice.digigoHash || '');
        setStep('success');
      } else {
        setStep('init');
        setPinCode('');
        setOtpCode('');
        setTxId('');
        setDocHash('');
        setSignedDetails(null);
      }
    }
  }, [isOpen, invoice]);

  if (!invoice) return null;

  const handleStartSigning = async () => {
    if (!pinCode || pinCode.length < 4) {
      toast({
        variant: 'destructive',
        title: 'Code PIN requis',
        description: 'Veuillez saisir votre code PIN DigiGo (4 à 8 chiffres) pour soumettre vos identifiants.',
      });
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch('/api/digigo/sign-invoice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId: invoice.id,
          invoiceData: invoice,
          pinCode,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Impossible d\'initier la signature DigiGo.');
      }

      setTxId(data.txId || '');
      setDocHash(data.hash || '');
      setIsSandbox(data.isSandbox ?? true);

      if (!data.isSandbox && data.authorizeUrl) {
        // In production: open TunTrust authorization window
        window.open(data.authorizeUrl, '_blank', 'width=600,height=700');
      }

      setStep('otp');
      toast({
        title: 'Identifiants Soumis · OTP Déclenché',
        description: 'Vos identifiants ont été validés par DigiGo. Le code OTP a été transmis par SMS.',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erreur DigiGo',
        description: err.message,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleConfirmOtp = async () => {
    if (!otpCode || otpCode.length < 4) {
      toast({
        variant: 'destructive',
        title: 'Code OTP requis',
        description: 'Veuillez saisir le code OTP reçu par SMS ou notification.',
      });
      return;
    }

    setIsLoading(true);
    try {
      const res = await fetch('/api/digigo/complete-signature', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoiceId: invoice.id,
          code: `otp_${otpCode}_${txId}`,
          hash: docHash,
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Échec de la validation de la signature.');
      }

      setSignedDetails({
        signedAt: data.signedAt,
        signerName: data.signerName,
        certSerial: data.certSerial,
      });

      setStep('success');
      toast({
        title: 'Facture Signée avec Succès !',
        description: `La facture #${invoice.id} est maintenant légalement scellée avec TunTrust DigiGo.`,
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erreur de Signature',
        description: err.message,
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleReset = () => {
    const wasSuccess = step === 'success';
    setStep('init');
    setPinCode('');
    setOtpCode('');
    setTxId('');
    setDocHash('');
    setSignedDetails(null);
    onClose();
    if (wasSuccess) {
      onSignedSuccess();
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && handleReset()}>
      <DialogContent className="max-w-lg bg-slate-900 border-slate-800 text-slate-100 p-6">
        <DialogHeader>
          <div className="flex items-center gap-3 pb-2 border-b border-slate-800">
            <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold flex items-center gap-2">
                Signature Électronique TunTrust DigiGo
                <Badge variant="outline" className="bg-cyan-500/10 text-cyan-400 border-cyan-500/30 text-[10px]">
                  PAdES Qualifié
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Apposition de signature légale qualifiée (Loi n° 2000-83) pour la facture #{invoice.id}.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {step === 'init' && (
          <div className="space-y-4 py-3 text-xs">
            {/* Invoice Recap */}
            <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 space-y-2.5">
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Numéro Facture :</span>
                <span className="font-mono font-bold text-slate-100">#{invoice.id}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Client :</span>
                <span className="font-semibold text-slate-200">{customer?.name || invoice.customerId}</span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">Net à Payer (TTC + Timbre) :</span>
                <span className="font-mono font-extrabold text-cyan-400 text-sm">
                  {formatCurrency(invoice.netToPay ?? invoice.total)}
                </span>
              </div>
            </div>

            {/* Signatory Info */}
            <div className="p-3.5 rounded-xl bg-cyan-950/20 border border-cyan-800/30 space-y-2">
              <div className="flex items-center gap-2 font-semibold text-cyan-300 text-xs">
                <Key className="h-4 w-4" /> Signataire Habilité (Représentant Légal)
              </div>
              <div className="text-[11px] text-slate-300 space-y-1 pl-6">
                <p><strong>Titulaire :</strong> Authorized Signatory (configured in Settings)</p>
                <p><strong>Organisation :</strong> {APP_CONFIG.business.legalName} (MF: {APP_CONFIG.business.taxId})</p>
                <p><strong>Autorité racine :</strong> TunTrust (Agence Nationale de Certification Électronique)</p>
              </div>
            </div>

            {/* Security Notice: OTP is triggered after credential submission */}
            <div className="rounded-lg bg-cyan-950/30 p-3 border border-cyan-800/40 text-[11px] text-cyan-200/90 leading-relaxed space-y-1">
              <p className="font-semibold text-cyan-300 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-cyan-400" /> Étape 1 : Soumission des Identifiants
              </p>
              <p className="text-slate-300">
                Conformément au protocole officiel TunTrust, <strong>le code OTP SMS n'est envoyé qu'après soumission et vérification de vos identifiants signataire</strong> (Code PIN secret).
              </p>
            </div>

            {/* PIN Code Field */}
            <div className="space-y-1.5 pt-1">
              <Label className="text-xs font-semibold flex items-center gap-1.5">
                <Key className="h-3.5 w-3.5 text-cyan-400" /> Code PIN DigiGo du Signataire *
              </Label>
              <Input
                type="password"
                maxLength={8}
                placeholder="••••"
                value={pinCode}
                onChange={(e) => setPinCode(e.target.value)}
                className="bg-slate-950/80 border-slate-700 font-mono tracking-widest text-center text-sm h-10"
              />
              <p className="text-[10px] text-muted-foreground">Code secret personnel associé à votre certificat qualifié DigiGo.</p>
            </div>

            {/* Direct Link to TunTrust Web Portal */}
            <div className="p-3 rounded-xl bg-slate-950/70 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-xs text-slate-200">Portail Web TunTrust DigiGo</span>
                <Badge variant="outline" className="text-[10px] text-cyan-400 border-cyan-800 bg-cyan-950/30">
                  Signature PDF Directe
                </Badge>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Vous avez une session active sur TunTrust ? Vous pouvez également signer le fichier PDF directement sur le portail officiel DigiGo :
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => window.open('https://digigo.tuntrust.tn/signDocument/signaturePDF', '_blank')}
                className="text-xs gap-1.5 border-slate-700 bg-slate-900 hover:bg-slate-800 text-cyan-300 w-full"
              >
                <ExternalLink className="h-3.5 w-3.5" /> Ouvrir digigo.tuntrust.tn/signDocument/signaturePDF
              </Button>
            </div>

            <DialogFooter className="pt-2">
              <Button variant="outline" onClick={handleReset} className="border-slate-700 text-xs">
                Annuler
              </Button>
              <Button
                onClick={handleStartSigning}
                disabled={isLoading}
                className="bg-cyan-600 hover:bg-cyan-500 text-white font-semibold gap-2 text-xs shadow-lg shadow-cyan-900/30"
              >
                {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Smartphone className="h-4 w-4" />}
                Soumettre les Identifiants & Obtenir l'OTP
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === 'otp' && (
          <div className="space-y-4 py-3 text-xs">
            {isSandbox ? (
              <div className="p-3 rounded-lg bg-cyan-950/40 border border-cyan-800/40 text-cyan-300 space-y-2">
                <div className="flex items-center gap-2 font-semibold text-xs text-cyan-400">
                  <AlertCircle className="h-4 w-4" />
                  Mode Simulation Sandbox (Pas de SMS Réel Envoyé)
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  L'application est actuellement configurée en mode test local. Les passerelles SMS de TunTrust ne sont pas sollicitées et <strong>aucun SMS n'est transmis à votre téléphone</strong>.
                </p>
                <div className="pt-1 flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">Code de test :</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setOtpCode('123456')}
                    className="h-6 text-[11px] px-2.5 bg-cyan-900/40 border-cyan-700 text-cyan-200 hover:bg-cyan-800"
                  >
                    Insérer le code 123456
                  </Button>
                </div>
              </div>
            ) : (
              <div className="p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-300 flex items-start gap-2.5">
                <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-emerald-400" />
                <div>
                  <p className="font-semibold">Requête Transmise à TunTrust Production</p>
                  <p className="text-[11px] text-emerald-200/80 mt-0.5">
                    Vos identifiants ont été acceptés par DigiGo. Un code SMS temporaire (OTP) à usage unique a été transmis au numéro mobile du signataire enregistré <strong>(+216 55 580 049)</strong>.
                  </p>
                </div>
              </div>
            )}

            {/* Document Fingerprint */}
            <div className="p-2.5 rounded-lg bg-slate-950/70 border border-slate-800 font-mono text-[10px] text-slate-400 truncate">
              <span className="text-muted-foreground mr-1">Empreinte SHA-256 :</span> {docHash || 'Calculée...'}
            </div>

            {/* OTP Field */}
            <div className="space-y-1.5 pt-1">
              <Label className="text-xs font-semibold flex items-center gap-1.5">
                <Smartphone className="h-3.5 w-3.5 text-cyan-400" /> Code OTP SMS (6 chiffres) *
              </Label>
              <Input
                type="text"
                maxLength={6}
                placeholder={isSandbox ? "123456 (Sandbox)" : "123456"}
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value)}
                className="bg-slate-950/80 border-slate-700 font-mono tracking-widest text-center text-sm h-10"
              />
              {isSandbox && (
                <p className="text-[10px] text-cyan-400/90 font-mono">
                  En mode Sandbox, saisissez le code fictif 123456 pour finaliser le scellement.
                </p>
              )}
            </div>

            <DialogFooter className="pt-3">
              <Button variant="outline" onClick={() => setStep('init')} className="border-slate-700 text-xs">
                ← Modifier le PIN
              </Button>
              <Button
                onClick={handleConfirmOtp}
                disabled={isLoading}
                className="bg-cyan-600 hover:bg-cyan-500 text-white font-semibold gap-2 text-xs shadow-lg shadow-cyan-900/30"
              >
                {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                Valider l'OTP & Apposer la Signature
              </Button>
            </DialogFooter>
          </div>
        )}

        {step === 'success' && (
          <div className="space-y-4 py-4 text-xs text-center">
            <div className="mx-auto w-14 h-14 rounded-full bg-emerald-500/10 border-2 border-emerald-500/30 flex items-center justify-center text-emerald-400 shadow-lg shadow-emerald-950/50">
              <CheckCircle2 className="h-8 w-8" />
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-100">Facture Signée avec Succès</h3>
              <p className="text-xs text-muted-foreground mt-1">
                Le certificat qualifié TunTrust DigiGo a été scellé sur la facture #{invoice.id}.
              </p>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950/60 border border-slate-800 text-left space-y-1.5 font-mono text-[11px] text-slate-300">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Signataire :</span>
                <span className="font-semibold text-slate-100">{signedDetails?.signerName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">N° Certificat :</span>
                <span className="text-cyan-400">{signedDetails?.certSerial}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Horodatage :</span>
                <span>{new Date(signedDetails?.signedAt || Date.now()).toLocaleString('fr-TN')}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Standard :</span>
                <span className="text-emerald-400">PAdES-BASELINE-B / TunTrust PKI</span>
              </div>
            </div>

            <DialogFooter className="pt-2 justify-center">
              <Button
                onClick={handleReset}
                className="bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs px-6"
              >
                Terminer
              </Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import {
  ShieldCheck,
  Key,
  Smartphone,
  Lock,
  Loader2,
  ExternalLink,
  AlertCircle,
  CheckCircle2,
  HelpCircle,
} from 'lucide-react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { DigiGoConfig } from '@/lib/types';

export function DigiGoSettings() {
  const firestore = useFirestore();
  const { toast } = useToast();

  const [isSaving, setIsSaving] = useState(false);

  // General DigiGo Settings
  const [environment, setEnvironment] = useState<'sandbox' | 'production'>('sandbox');
  const [clientId, setClientId] = useState('');
  const [clientSecret, setClientSecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);

  // Signatory Profile
  const [signatoryNom, setSignatoryNom] = useState('');
  const [signatoryPrenom, setSignatoryPrenom] = useState('');
  const [signatoryCin, setSignatoryCin] = useState('');
  const [signatoryPhone, setSignatoryPhone] = useState('');
  const [signatoryEmail, setSignatoryEmail] = useState('learn@lancercommunities.com');
  const isInvalidUuid =
    environment === 'production' &&
    clientId.trim().length > 0 &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(clientId.trim());

  useEffect(() => {
    if (!firestore) return;

    // 1. Try loading dedicated DigiGo settings
    getDoc(doc(firestore, 'settings', 'digigo'))
      .then(async (snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (data.environment) setEnvironment(data.environment);
          if (data.clientId) setClientId(data.clientId);
          if (data.signatoryNom) setSignatoryNom(data.signatoryNom);
          if (data.signatoryPrenom) setSignatoryPrenom(data.signatoryPrenom);
          if (data.signatoryCin) setSignatoryCin(data.signatoryCin);
          if (data.signatoryPhone) setSignatoryPhone(data.signatoryPhone);
          if (data.signatoryEmail) setSignatoryEmail(data.signatoryEmail);
        } else {
          // Fallback: inherit signatory defaults from fatoora settings if digigo not yet saved
          const fatooraSnap = await getDoc(doc(firestore, 'settings', 'fatoora'));
          if (fatooraSnap.exists()) {
            const fData = fatooraSnap.data();
            if (fData.signatoryNom) setSignatoryNom(fData.signatoryNom);
            if (fData.signatoryPrenom) setSignatoryPrenom(fData.signatoryPrenom);
            if (fData.signatoryCin) setSignatoryCin(fData.signatoryCin);
            if (fData.signatoryPhone) setSignatoryPhone(fData.signatoryPhone);
            if (fData.signatoryEmail) setSignatoryEmail(fData.signatoryEmail);
            if (fData.digigoClientId) setClientId(fData.digigoClientId);
            if (fData.digigoEnvironment) setEnvironment(fData.digigoEnvironment);
          }
        }
      })
      .catch((err) => console.warn('Could not load digigo settings:', err));

    // 2. Load secure DigiGo secret
    getDoc(doc(firestore, 'settings_secure', 'digigo'))
      .then(async (snap) => {
        if (snap.exists()) {
          const sec = snap.data();
          if (sec?.clientSecret) setClientSecret(sec.clientSecret);
        } else {
          // Fallback check in settings_secure/fatoora
          const fSec = await getDoc(doc(firestore, 'settings_secure', 'fatoora'));
          if (fSec.exists() && fSec.data()?.digigoClientSecret) {
            setClientSecret(fSec.data()?.digigoClientSecret);
          }
        }
      })
      .catch((err) => console.warn('Could not load secure digigo settings:', err));
  }, [firestore]);

  const handleSave = async () => {
    if (!firestore) return;
    setIsSaving(true);
    try {
      // 1. General settings document (settings/digigo)
      await setDoc(
        doc(firestore, 'settings', 'digigo'),
        {
          environment,
          clientId: clientId.trim(),
          signatoryNom: signatoryNom.trim(),
          signatoryPrenom: signatoryPrenom.trim(),
          signatoryName: `${signatoryPrenom.trim()} ${signatoryNom.trim()}`.trim(),
          signatoryCin: signatoryCin.trim(),
          signatoryPhone: signatoryPhone.trim(),
          signatoryEmail: signatoryEmail.trim(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      // 2. Secure settings document (settings_secure/digigo)
      await setDoc(
        doc(firestore, 'settings_secure', 'digigo'),
        {
          clientSecret: clientSecret.trim(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      toast({
        title: 'Configuration DigiGo Enregistrée',
        description: 'Les paramètres de signature électronique TunTrust ont été sauvegardés séparément avec succès.',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erreur d\'enregistrement',
        description: err.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card className="border-cyan-800/30 shadow-xs">
      <CardHeader className="bg-cyan-950/20 border-b border-cyan-800/20 pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-400">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <CardTitle className="text-lg font-bold flex items-center gap-2 text-slate-900">
                Signature Électronique TunTrust DigiGo
                <Badge
                  variant="outline"
                  className={
                    environment === 'production'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-300 text-xs'
                      : 'bg-cyan-50 text-cyan-700 border-cyan-300 text-xs'
                  }
                >
                  {environment === 'production' ? 'Production TunTrust' : 'Mode Simulation (Sandbox)'}
                </Badge>
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 mt-0.5">
                Configuration indépendante pour le scellement électronique qualifié des factures via l'Agence Nationale de Certification Électronique (TunTrust).
              </CardDescription>
            </div>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => window.open('https://digigo.tuntrust.tn/signDocument/signaturePDF', '_blank')}
            className="text-xs gap-1.5 border-slate-300 hover:bg-slate-100 shrink-0"
          >
            <ExternalLink className="h-3.5 w-3.5 text-cyan-600" />
            Ouvrir Portail Web DigiGo
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-6 pt-6">
        {/* Environment and API Credentials */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 border-b pb-2">
            <Key className="h-4 w-4 text-cyan-600" />
            <h4 className="font-bold text-sm text-slate-900">1. Paramètres de Connexion API TunTrust</h4>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Environnement d'exécution</Label>
              <Select
                value={environment}
                onValueChange={(val: 'sandbox' | 'production') => setEnvironment(val)}
              >
                <SelectTrigger className="text-xs bg-white">
                  <SelectValue placeholder="Choisir un environnement" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="sandbox">Sandbox (Simulation locale sans SMS)</SelectItem>
                  <SelectItem value="production">Production (Serveurs TunTrust réels)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Client ID AED (UUID TunTrust)</Label>
              <Input
                name="digigo-client-id"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder={environment === 'production' ? 'ex: 694b650c-eceb-4765-...' : 'Optionnel en Sandbox'}
                className={`font-mono text-xs bg-white ${isInvalidUuid ? 'border-amber-500 ring-1 ring-amber-500' : ''}`}
              />
              {isInvalidUuid && (
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded p-1.5 leading-tight">
                  ⚠️ Format UUID invalide. Ne saisissez pas d'adresse email dans ce champ. L'<strong>AED_ID</strong> est un identifiant technique à 36 caractères (ex: <code>694b650c-eceb-4765-94f7-d170b4a9807c</code>) attribué uniquement par TunTrust aux partenaires API conventionnés. Votre email de signataire est à configurer dans la section 2.
                </p>
              )}
            </div>

            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <Label className="text-xs font-semibold text-slate-700">Client Secret DigiGo</Label>
                <button
                  type="button"
                  aria-pressed={showSecret}
                  onClick={() => setShowSecret(!showSecret)}
                  className="text-[10px] text-cyan-600 hover:underline"
                >
                  {showSecret ? 'Masquer' : 'Afficher'}
                </button>
              </div>
              <Input
                name="digigo-client-secret"
                type={showSecret ? 'text' : 'password'}
                autoComplete="new-password"
                data-lpignore="true"
                data-1p-ignore="true"
                value={clientSecret}
                onChange={(e) => setClientSecret(e.target.value)}
                placeholder={environment === 'production' ? '••••••••••••••••' : 'Optionnel en Sandbox'}
                className="font-mono text-xs bg-white"
              />
            </div>
          </div>
        </div>

        {/* Signatory Profile */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 border-b pb-2">
            <Smartphone className="h-4 w-4 text-cyan-600" />
            <h4 className="font-bold text-sm text-slate-900">2. Identité du Signataire Habilité (Titulaire du Certificat)</h4>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Nom</Label>
              <Input
                value={signatoryNom}
                onChange={(e) => setSignatoryNom(e.target.value)}
                placeholder="NOM"
                className="text-xs bg-white"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Prénom</Label>
              <Input
                value={signatoryPrenom}
                onChange={(e) => setSignatoryPrenom(e.target.value)}
                placeholder="PRENOM"
                className="text-xs bg-white"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">N° CIN / Passeport</Label>
              <Input
                value={signatoryCin}
                onChange={(e) => setSignatoryCin(e.target.value)}
                placeholder="00000000"
                className="font-mono text-xs bg-white"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Téléphone Mobile (+216)</Label>
              <Input
                value={signatoryPhone}
                onChange={(e) => setSignatoryPhone(e.target.value)}
                placeholder="00000000"
                className="font-mono text-xs bg-white"
              />
              <p className="text-[10px] text-muted-foreground">Numéro recevant le code SMS OTP TunTrust.</p>
            </div>
          </div>

          <div className="space-y-2 max-w-md">
            <Label className="text-xs font-semibold text-slate-700">Email du Signataire (Identifiant DigiGo)</Label>
            <Input
              type="email"
              value={signatoryEmail}
              onChange={(e) => setSignatoryEmail(e.target.value)}
              placeholder="learn@lancercommunities.com"
              className="text-xs bg-white"
            />
            <p className="text-[10px] text-muted-foreground">Adresse email associée au certificat dans le registre ANCE.</p>
          </div>
        </div>

        {/* Guidance and Explanations */}
        <div className="rounded-lg bg-slate-50 border border-slate-200 p-4 space-y-3 text-xs text-slate-600">
          <p className="font-semibold text-slate-800 flex items-center gap-1.5">
            <HelpCircle className="h-4 w-4 text-cyan-600" />
            Comprendre l'AED_ID et le fonctionnement de DigiGo :
          </p>
          <ul className="list-disc pl-5 space-y-1.5 text-[11px] leading-relaxed">
            <li>
              <strong>Qu'est-ce que l'AED_ID (Client ID) ?</strong> C'est un identifiant technique UUID (ex: <code>694b650c-eceb-4765-94f7-d170b4a9807c</code>) attribué par TunTrust (ANCE) uniquement aux organisations ayant signé une <em>Convention de Partenariat AED</em> (Autorité d'Enregistrement Déléguée). Il ne figure <u>pas</u> dans un compte abonné DigiGo classique.
            </li>
            <li>
              <strong>En mode Sandbox :</strong> Aucun AED_ID réel n'est nécessaire. Vous pouvez simuler l'ensemble du cycle de signature et valider avec n'importe quel code (ex: <code>123456</code>).
            </li>
            <li>
              <strong>En mode Production :</strong> L'API TunTrust exige un contrat AED formel. Si vous ne disposez pas d'un identifiant AED, utilisez la <strong>signature web directe</strong> ci-dessous.
            </li>
            <li>
              <strong>Signature directe sans API :</strong> Téléchargez le PDF de votre facture depuis English Center Management, puis signez-le en 2 clics avec votre email et PIN sur le portail officiel : <a href="https://digigo.tuntrust.tn/signDocument/signaturePDF" target="_blank" rel="noopener noreferrer" className="text-cyan-700 font-semibold underline">digigo.tuntrust.tn/signDocument/signaturePDF</a>.
            </li>
          </ul>
        </div>

        {/* Action Button */}
        <div className="pt-2">
          <Button
            onClick={handleSave}
            disabled={isSaving}
            className="bg-cyan-600 hover:bg-cyan-500 text-white font-semibold gap-2 text-xs shadow-md shadow-cyan-900/20"
          >
            {isSaving ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
            Enregistrer la Configuration DigiGo
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

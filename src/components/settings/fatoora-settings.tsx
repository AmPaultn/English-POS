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
  Building2,
  ShieldCheck,
  FileKey,
  Key,
  Network,
  ArrowRightLeft,
  CheckCircle2,
  AlertCircle,
  Loader2,
  PlusCircle,
  Trash2,
  ExternalLink,
  Eye,
  EyeOff,
  Radio,
  FileText,
  Lock,
} from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ElFatooraConfig, ElFatooraAccount, ElFatooraSignatory } from '@/lib/types';
import { hexToDecimal, decimalToHex } from '@/lib/fatoora/converter';

export function ElFatooraSettings() {
  const firestore = useFirestore();
  const { toast } = useToast();

  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // 1. Dossier & Entreprise Profile
  const [dossierRef, setDossierRef] = useState('');
  const [legalName, setLegalName] = useState('');
  const [matriculeFiscal, setMatriculeFiscal] = useState('');
  const [erpClientId, setErpClientId] = useState("En attente d'attribution");
  const [publicIp, setPublicIp] = useState('');
  const [ediChannel, setEdiChannel] = useState<'SOAP' | 'SFTP'>('SOAP');
  const [accountCount, setAccountCount] = useState<number>(1);
  const [environment, setEnvironment] = useState<'preprod' | 'production'>('preprod');

  // 2. Personne Habilitée à Signer
  const [signatoryNom, setSignatoryNom] = useState('');
  const [signatoryPrenom, setSignatoryPrenom] = useState('');
  const [signatoryCin, setSignatoryCin] = useState('');
  const [signatoryPhone, setSignatoryPhone] = useState('');
  const [signatoryEmail, setSignatoryEmail] = useState('learn@lancercommunities.com');

  // DigiGo TunTrust Qualified Signature Config
  const [digigoClientId, setDigigoClientId] = useState('');
  const [digigoClientSecret, setDigigoClientSecret] = useState('');
  const [digigoEnvironment, setDigigoEnvironment] = useState<'sandbox' | 'production'>('sandbox');

  // 3. Accounts
  const [accounts, setAccounts] = useState<ElFatooraAccount[]>([
    {
      id: 'acc_1',
      mode: 'EDI_SOAP',
      username: '',
      password: '',
      endpointUrl: 'https://preprod.tradenet.com.tn/elfatoora/ws/FactureElectroniqueService',
    },
  ]);
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [newAccountMode, setNewAccountMode] = useState<'EDI_SOAP' | 'EDI_SFTP'>('EDI_SOAP');
  const [newAccountUser, setNewAccountUser] = useState('');
  const [newAccountPass, setNewAccountPass] = useState('');
  const [showAccountPass, setShowAccountPass] = useState(false);

  // 4. Signataires & Certificat
  const [signatories, setSignatories] = useState<ElFatooraSignatory[]>([]);
  const [isSignatoryModalOpen, setIsSignatoryModalOpen] = useState(false);
  const [sigNom, setSigNom] = useState('');
  const [sigPrenom, setSigPrenom] = useState('');
  const [sigCin, setSigCin] = useState('');
  const [sigEmail, setSigEmail] = useState('');
  const [sigHex, setSigHex] = useState('');
  const [sigDec, setSigDec] = useState('');
  const [sigValidFrom, setSigValidFrom] = useState('');
  const [sigValidTo, setSigValidTo] = useState('');

  // 5. Converter State (Interactive tool matching fatoora.tn)
  const [convHex, setConvHex] = useState('1A2B3C4D');
  const [convDec, setConvDec] = useState('439041101');

  // 6. Certificate / Private Key Upload
  const [certPassphrase, setCertPassphrase] = useState('');
  const [privateKeyPem, setPrivateKeyPem] = useState('');
  const [showPrivateKey, setShowPrivateKey] = useState(false);
  const [certFileName, setCertFileName] = useState('');

  // Load saved settings from Firestore
  useEffect(() => {
    if (!firestore) return;

    // Load general config
    getDoc(doc(firestore, 'settings', 'fatoora'))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<ElFatooraConfig>;
          if (data.dossierRef) setDossierRef(data.dossierRef);
          if (data.legalName) setLegalName(data.legalName);
          if (data.matriculeFiscal) setMatriculeFiscal(data.matriculeFiscal);
          if (data.erpClientId) setErpClientId(data.erpClientId);
          if (data.publicIp !== undefined) setPublicIp(data.publicIp);
          if (data.ediChannel) setEdiChannel(data.ediChannel);
          if (data.accountCount) setAccountCount(data.accountCount);
          if (data.environment) setEnvironment(data.environment);

          if (data.signatoryNom) setSignatoryNom(data.signatoryNom);
          if (data.signatoryPrenom) setSignatoryPrenom(data.signatoryPrenom);
          if (data.signatoryCin) setSignatoryCin(data.signatoryCin);
          if (data.signatoryPhone) setSignatoryPhone(data.signatoryPhone);
          if (data.signatoryEmail) setSignatoryEmail(data.signatoryEmail);
          if ((data as any).digigoClientId) setDigigoClientId((data as any).digigoClientId);
          if ((data as any).digigoEnvironment) setDigigoEnvironment((data as any).digigoEnvironment);

          if (data.accounts && Array.isArray(data.accounts)) setAccounts(data.accounts);
          if (data.signatories && Array.isArray(data.signatories)) setSignatories(data.signatories);
          if (data.certificateFileName) setCertFileName(data.certificateFileName);
        }
      })
      .catch((err) => console.warn('Could not load fatoora settings:', err));

    // Load secure secrets
    getDoc(doc(firestore, 'settings_secure', 'fatoora'))
      .then((snap) => {
        if (snap.exists()) {
          const sec = snap.data();
          if (sec?.certPassphrase) setCertPassphrase(sec.certPassphrase);
          if (sec?.privateKeyPem) setPrivateKeyPem(sec.privateKeyPem);
          if (sec?.digigoClientSecret) setDigigoClientSecret(sec.digigoClientSecret);
        }
      })
      .catch((err) => console.warn('Could not load secure fatoora secrets:', err));
  }, [firestore]);

  // Handle Save
  const handleSave = async () => {
    if (!firestore) return;
    setIsSaving(true);
    try {
      // 1. General settings
      const generalData: any = {
        dossierRef: dossierRef.trim(),
        legalName: legalName.trim(),
        matriculeFiscal: matriculeFiscal.trim(),
        erpClientId: erpClientId.trim(),
        modeConnexion: 'EDI',
        ediChannel,
        publicIp: publicIp.trim(),
        accountCount: Number(accountCount) || 1,
        environment,
        signatoryNom: signatoryNom.trim(),
        signatoryPrenom: signatoryPrenom.trim(),
        signatoryCin: signatoryCin.trim(),
        signatoryPhone: signatoryPhone.trim(),
        signatoryEmail: signatoryEmail.trim(),
        digigoClientId: digigoClientId.trim(),
        digigoEnvironment,
        accounts,
        signatories,
        hasCertificateFile: !!privateKeyPem,
        certificateFileName: certFileName || undefined,
        status: erpClientId && erpClientId !== "En attente d'attribution" ? 'preprod_ready' : 'demande_validee',
        updatedAt: serverTimestamp(),
      };

      await setDoc(doc(firestore, 'settings', 'fatoora'), generalData, { merge: true });

      // 2. Secure settings
      await setDoc(
        doc(firestore, 'settings_secure', 'fatoora'),
        {
          certPassphrase: certPassphrase.trim(),
          privateKeyPem: privateKeyPem.trim(),
          digigoClientSecret: digigoClientSecret.trim(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      toast({
        title: 'Configuration El Fatoora Enregistrée',
        description: 'Toutes les informations EDI et paramètres de signature ont été sauvegardés.',
      });
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Erreur d enregistrement',
        description: err.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  // Handle Test Connection
  const handleTestConnection = async () => {
    setIsTesting(true);
    setTestResult(null);
    try {
      const res = await fetch('/api/admin/fatoora', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'test-connection',
          environment,
          ediChannel,
        }),
      });
      const data = await res.json();
      if (data.success) {
        setTestResult({
          type: 'success',
          message: data.message || 'Serveur TTN El Fatoora joint avec succès.',
        });
        toast({
          title: 'Connexion TTN Réussie',
          description: data.message,
        });
      } else {
        setTestResult({
          type: 'error',
          message: data.error || 'Impossible de joindre le service TTN.',
        });
        toast({
          variant: 'destructive',
          title: 'Test de Connexion Échoué',
          description: data.error,
        });
      }
    } catch (err: any) {
      setTestResult({
        type: 'error',
        message: err.message || 'Erreur réseau lors du test.',
      });
      toast({
        variant: 'destructive',
        title: 'Erreur Réseau',
        description: err.message,
      });
    } finally {
      setIsTesting(false);
    }
  };

  // Converter Handlers
  const handleHexToDec = () => {
    const res = hexToDecimal(convHex);
    if (res) setConvDec(res);
  };

  const handleDecToHex = () => {
    const res = decimalToHex(convDec);
    if (res) setConvHex(res);
  };

  // Add Account
  const handleAddAccount = () => {
    if (!newAccountUser.trim()) {
      toast({ variant: 'destructive', title: 'Identifiant requis', description: 'Veuillez saisir un identifiant pour le compte.' });
      return;
    }
    const acc: ElFatooraAccount = {
      id: `acc_${Date.now()}`,
      mode: newAccountMode,
      username: newAccountUser.trim(),
      password: newAccountPass.trim(),
      endpointUrl: newAccountMode === 'EDI_SOAP'
        ? (environment === 'production'
            ? 'https://elfatoora.tradenet.com.tn/elfatoora/ws/FactureElectroniqueService'
            : 'https://preprod.tradenet.com.tn/elfatoora/ws/FactureElectroniqueService')
        : 'sftp.tradenet.com.tn:22',
      createdAt: new Date().toISOString(),
    };
    setAccounts([...accounts, acc]);
    setNewAccountUser('');
    setNewAccountPass('');
    setIsAccountModalOpen(false);
    toast({ title: 'Compte ajouté', description: `Compte ${acc.mode} enregistré.` });
  };

  const handleRemoveAccount = (id: string) => {
    setAccounts(accounts.filter((a) => a.id !== id));
  };

  // Add Signatory
  const handleAddSignatory = () => {
    if (!sigNom.trim() || !sigPrenom.trim() || !sigCin.trim()) {
      toast({ variant: 'destructive', title: 'Champs obligatoires', description: 'Nom, prénom et CIN sont requis.' });
      return;
    }
    const sig: ElFatooraSignatory = {
      id: `sig_${Date.now()}`,
      nom: sigNom.trim().toUpperCase(),
      prenom: sigPrenom.trim().toUpperCase(),
      cin: sigCin.trim(),
      email: sigEmail.trim(),
      certSerialHex: sigHex.trim().toUpperCase(),
      certSerialDec: sigDec.trim() || (sigHex.trim() ? hexToDecimal(sigHex.trim()) : ''),
      certValidFrom: sigValidFrom,
      certValidTo: sigValidTo,
      status: 'active',
    };
    setSignatories([...signatories, sig]);
    setSigNom('');
    setSigPrenom('');
    setSigCin('');
    setSigEmail('');
    setSigHex('');
    setSigDec('');
    setSigValidFrom('');
    setSigValidTo('');
    setIsSignatoryModalOpen(false);
    toast({ title: 'Signataire ajouté', description: `${sig.prenom} ${sig.nom} ajouté aux signataires autorisés.` });
  };

  const handleRemoveSignatory = (id: string) => {
    setSignatories(signatories.filter((s) => s.id !== id));
  };

  return (
    <Card className="border-slate-200 shadow-sm">
      {/* Card Header with TTN Branding */}
      <CardHeader className="border-b bg-gradient-to-r from-red-50/70 via-slate-50 to-indigo-50/50">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-lg bg-red-600 text-white flex items-center justify-center font-bold shadow-sm">
              🇹🇳
            </div>
            <div>
              <div className="flex items-center gap-2">
                <CardTitle className="text-xl text-slate-900">El Fatoora (TTN) - Facturation Électronique</CardTitle>
                <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-300 font-semibold">
                  <CheckCircle2 className="mr-1 h-3 w-3" /> Demande validée
                </Badge>
              </div>
              <CardDescription className="text-slate-600">
                Paramètres de connexion EDI (SOAP / SFTP) et certificat de signature électronique qualifié (TunTrust / ANCE / DigiGo).
              </CardDescription>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <a
              href={`https://fatoora.tn/adhesion/suivi/${dossierRef}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800 bg-white border border-indigo-200 px-3 py-1.5 rounded-md shadow-2xs transition-colors"
            >
              Suivre sur fatoora.tn <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-8 pt-6">
        {/* Dossier Banner Info */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50/80">
          <div>
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider block">Dossier TTN</span>
            <span className="font-bold text-slate-900 font-mono text-sm">{dossierRef}</span>
          </div>
          <div>
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider block">Dénomination</span>
            <span className="font-bold text-slate-900 text-sm">{legalName}</span>
          </div>
          <div>
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider block">Matricule Fiscal</span>
            <span className="font-bold text-slate-900 font-mono text-sm">{matriculeFiscal}</span>
          </div>
          <div>
            <span className="text-xs font-medium text-slate-500 uppercase tracking-wider block">ID Client ERP</span>
            <span className="font-bold text-indigo-700 font-mono text-sm">{erpClientId}</span>
          </div>
        </div>

        {/* Section 1: Configuration EDI */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 border-b pb-2">
            <Network className="h-5 w-5 text-indigo-600" />
            <h3 className="font-bold text-base text-slate-900">1. Configuration EDI</h3>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Adresse IP publique fixe</Label>
              <Input
                value={publicIp}
                onChange={(e) => setPublicIp(e.target.value)}
                placeholder="Ex: 10.150.2.210 ou IP Serveur"
                className="font-mono text-sm"
              />
              <span className="text-[11px] text-slate-500 block">Requise par TTN pour filtrage pare-feu.</span>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Canal EDI</Label>
              <Select value={ediChannel} onValueChange={(v: 'SOAP' | 'SFTP') => setEdiChannel(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="SOAP">Webservice (SOAP)</SelectItem>
                  <SelectItem value="SFTP">SFTP (Dépôt fichier)</SelectItem>
                </SelectContent>
              </Select>
              <span className="text-[11px] text-slate-500 block">SOAP pour transmission en temps réel.</span>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Nombre de comptes</Label>
              <Input
                type="number"
                min={1}
                max={50}
                value={accountCount}
                onChange={(e) => setAccountCount(parseInt(e.target.value) || 1)}
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Environnement TTN</Label>
              <Select value={environment} onValueChange={(v: 'preprod' | 'production') => setEnvironment(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="preprod">🧪 Pré-production (Test)</SelectItem>
                  <SelectItem value="production">🚀 Production (Live)</SelectItem>
                </SelectContent>
              </Select>
              <span className="text-[11px] text-slate-500 block">
                {environment === 'preprod' ? 'Environnement de validation TTN' : 'Factures transmises au fisc'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">ID Client ERP (Attribué par TTN)</Label>
              <Input
                value={erpClientId}
                onChange={(e) => setErpClientId(e.target.value)}
                placeholder="Ex: ERP-CENTER-001"
                className="font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Matricule Fiscal Entreprise</Label>
              <Input
                value={matriculeFiscal}
                onChange={(e) => setMatriculeFiscal(e.target.value)}
                placeholder="TAX-000000"
                className="font-mono text-sm"
              />
            </div>
          </div>
        </div>

        {/* Section 2: Personne Habilitée à Signer */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 border-b pb-2">
            <Building2 className="h-5 w-5 text-indigo-600" />
            <h3 className="font-bold text-base text-slate-900">2. Personne Habilitée à Signer</h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Nom</Label>
              <Input
                value={signatoryNom}
                onChange={(e) => setSignatoryNom(e.target.value)}
                placeholder="NOM"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Prénom</Label>
              <Input
                value={signatoryPrenom}
                onChange={(e) => setSignatoryPrenom(e.target.value)}
                placeholder="PRENOM"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">CIN</Label>
              <Input
                value={signatoryCin}
                onChange={(e) => setSignatoryCin(e.target.value)}
                placeholder="00000000"
                className="font-mono"
              />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-semibold text-slate-700">Téléphone</Label>
              <Input
                value={signatoryPhone}
                onChange={(e) => setSignatoryPhone(e.target.value)}
                placeholder="00000000"
              />
            </div>
          </div>

          <div className="space-y-2 max-w-md">
            <Label className="text-xs font-semibold text-slate-700">Email associé au certificat électronique</Label>
            <Input
              type="email"
              value={signatoryEmail}
              onChange={(e) => setSignatoryEmail(e.target.value)}
              placeholder="learn@lancercommunities.com"
            />
          </div>
        </div>

        {/* Section 3: Comptes d'Accès */}
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b pb-2">
            <div className="flex items-center gap-2">
              <Key className="h-5 w-5 text-indigo-600" />
              <h3 className="font-bold text-base text-slate-900">3. Comptes d'Accès EDI</h3>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsAccountModalOpen(true)}
              className="h-8 gap-1"
            >
              <PlusCircle className="h-3.5 w-3.5" /> Ajouter un compte
            </Button>
          </div>

          <div className="border rounded-lg overflow-hidden">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead>Mode de connexion</TableHead>
                  <TableHead>Identifiant TTN</TableHead>
                  <TableHead>Serveur / Endpoint</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {accounts.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={4} className="text-center py-4 text-slate-500 text-sm">
                      Aucun compte déclaré. Cliquez sur "Ajouter un compte" pour commencer.
                    </TableCell>
                  </TableRow>
                ) : (
                  accounts.map((acc) => (
                    <TableRow key={acc.id}>
                      <TableCell className="font-semibold text-xs">
                        <Badge variant="secondary" className="font-mono">
                          {acc.mode}
                        </Badge>
                      </TableCell>
                      <TableCell className="font-mono text-xs">
                        {acc.username || <span className="text-slate-400 italic">En attente attribution</span>}
                      </TableCell>
                      <TableCell className="text-xs font-mono text-slate-600 max-w-xs truncate">
                        {acc.endpointUrl}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-rose-600 hover:bg-rose-50"
                          onClick={() => handleRemoveAccount(acc.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>

        {/* Section 4: Signataires & Certificat Électronique */}
        <div className="space-y-4">
          <div className="flex items-center justify-between border-b pb-2">
            <div className="flex items-center gap-2">
              <FileKey className="h-5 w-5 text-indigo-600" />
              <h3 className="font-bold text-base text-slate-900">4. Signataires & Certificat Électronique</h3>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsSignatoryModalOpen(true)}
              className="h-8 gap-1"
            >
              <PlusCircle className="h-3.5 w-3.5" /> Ajouter un signataire
            </Button>
          </div>

          <div className="border rounded-lg overflow-hidden">
            <Table>
              <TableHeader className="bg-slate-50">
                <TableRow>
                  <TableHead>Nom & Prénom</TableHead>
                  <TableHead>CIN</TableHead>
                  <TableHead>Email</TableHead>
                  <TableHead>N° Série (Hex / Décimal)</TableHead>
                  <TableHead>Validité</TableHead>
                  <TableHead>Statut</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {signatories.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center py-4 text-slate-500 text-sm">
                      Aucun signataire configuré.
                    </TableCell>
                  </TableRow>
                ) : (
                  signatories.map((sig) => (
                    <TableRow key={sig.id}>
                      <TableCell className="font-semibold text-xs">
                        {sig.prenom} {sig.nom}
                      </TableCell>
                      <TableCell className="font-mono text-xs">{sig.cin}</TableCell>
                      <TableCell className="text-xs">{sig.email}</TableCell>
                      <TableCell className="font-mono text-xs">
                        {sig.certSerialHex ? (
                          <span title={`Décimal: ${sig.certSerialDec || hexToDecimal(sig.certSerialHex)}`}>
                            Hex: {sig.certSerialHex}
                          </span>
                        ) : (
                          <span className="text-slate-400 italic">Non renseigné</span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-slate-600">
                        {sig.certValidFrom && sig.certValidTo
                          ? `${sig.certValidFrom} → ${sig.certValidTo}`
                          : '—'}
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-300 text-[10px]">
                          {sig.status || 'Actif'}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-rose-600 hover:bg-rose-50"
                          onClick={() => handleRemoveSignatory(sig.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </div>

        {/* Section 5: Convertisseur N° Série (Interactive Tool from fatoora.tn) */}
        <div className="p-4 rounded-xl border border-slate-200 bg-slate-50/50 space-y-3">
          <div className="flex items-center gap-2">
            <ArrowRightLeft className="h-4 w-4 text-slate-600" />
            <h4 className="font-bold text-sm text-slate-800">Convertisseur N° Série Certificat (Hexadécimal ⇄ Décimal)</h4>
          </div>
          <p className="text-xs text-slate-500">
            Convertissez le numéro de série de votre certificat électronique (TunTrust / DigiGo) entre le format hexadécimal et décimal.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 items-end">
            <div className="sm:col-span-2 space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Hexadécimal</Label>
              <Input
                value={convHex}
                onChange={(e) => setConvHex(e.target.value)}
                placeholder="Ex: 1A2B3C4D"
                className="font-mono text-sm uppercase"
              />
            </div>
            <div className="sm:col-span-1 flex sm:flex-col justify-center items-center gap-1 py-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleHexToDec}
                title="Convertir Hex → Décimal"
                className="w-full text-xs"
              >
                Hex → Déc
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleDecToHex}
                title="Convertir Décimal → Hex"
                className="w-full text-xs"
              >
                Déc → Hex
              </Button>
            </div>
            <div className="sm:col-span-2 space-y-1">
              <Label className="text-xs font-semibold text-slate-700">Décimal</Label>
              <Input
                value={convDec}
                onChange={(e) => setConvDec(e.target.value)}
                placeholder="Ex: 439041101"
                className="font-mono text-sm"
              />
            </div>
          </div>
        </div>

        {/* Section 6: Clé Privée / Certificat pour Signature Automatisée */}
        <div className="space-y-4">
          <div className="flex items-center gap-2 border-b pb-2">
            <Lock className="h-5 w-5 text-indigo-600" />
            <h3 className="font-bold text-base text-slate-900">5. Certificat & Clé Privée pour Signature Automatisée</h3>
          </div>
          <p className="text-xs text-slate-600">
            Pour permettre au système de signer électroniquement vos factures TEIF XML à la volée, renseignez votre clé privée ou certificat au format PEM / PKCS#8. Les données sont chiffrées et stockées de manière sécurisée.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold text-slate-700">Clé Privée / Certificat PEM (Optionnel)</Label>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowPrivateKey(!showPrivateKey)}
                  className="h-6 text-xs text-slate-500 gap-1"
                >
                  {showPrivateKey ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {showPrivateKey ? 'Masquer' : 'Afficher'}
                </Button>
              </div>
              <textarea
                rows={4}
                value={privateKeyPem}
                onChange={(e) => setPrivateKeyPem(e.target.value)}
                placeholder="-----BEGIN PRIVATE KEY-----&#10;...&#10;-----END PRIVATE KEY-----"
                className={`w-full p-2.5 text-xs font-mono border rounded-md resize-y focus:outline-hidden focus:ring-2 focus:ring-indigo-500 ${
                  !showPrivateKey && privateKeyPem ? 'blur-xs select-none' : ''
                }`}
              />
            </div>

            <div className="space-y-4">
              <div className="space-y-2">
                <Label className="text-xs font-semibold text-slate-700">Mot de passe du certificat / Clé (le cas échéant)</Label>
                <Input
                  name="fatoora-cert-passphrase"
                  type="password"
                  autoComplete="new-password"
                  data-lpignore="true"
                  data-1p-ignore="true"
                  value={certPassphrase}
                  onChange={(e) => setCertPassphrase(e.target.value)}
                  placeholder="••••••••"
                />
              </div>

              <div className="p-3 bg-amber-50/70 border border-amber-200 rounded-lg">
                <div className="flex gap-2 text-xs text-amber-800">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                  <div>
                    <span className="font-semibold">Signature déconnectée disponible</span>:
                    Même sans clé privée importée sur le serveur, vous pouvez exporter les factures au format <strong>TEIF XML officiel</strong> et les signer avec votre clé USB TunTrust / DigiGo pour dépôt manuel.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Section 7: Diagnostics & Action Buttons */}
        <div className="pt-4 border-t flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleTestConnection}
              disabled={isTesting}
              className="gap-2"
            >
              {isTesting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Radio className="h-4 w-4 text-emerald-600" />}
              Tester la connexion TTN ({environment === 'preprod' ? 'Pré-prod' : 'Prod'})
            </Button>
            {testResult && (
              <span className={`text-xs font-semibold ${testResult.type === 'success' ? 'text-emerald-600' : 'text-rose-600'}`}>
                ● {testResult.message}
              </span>
            )}
          </div>

          <Button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="w-full sm:w-auto bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
          >
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Enregistrer la configuration El Fatoora
          </Button>
        </div>
      </CardContent>

      {/* Modal: Ajouter un Compte d'Accès */}
      <Dialog open={isAccountModalOpen} onOpenChange={setIsAccountModalOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Ajouter un compte d'accès EDI</DialogTitle>
            <DialogDescription>
              Déclarez votre compte avec le mode de connexion convenu avec Tunisie TradeNet.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label className="text-xs font-semibold">Mode de connexion</Label>
              <Select value={newAccountMode} onValueChange={(v: 'EDI_SOAP' | 'EDI_SFTP') => setNewAccountMode(v)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="EDI_SOAP">EDI-SOAP (Webservice)</SelectItem>
                  <SelectItem value="EDI_SFTP">EDI-SFTP (Fichier)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">Identifiant TTN / Nom d'utilisateur</Label>
              <Input
                name="fatoora-edi-username"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                value={newAccountUser}
                onChange={(e) => setNewAccountUser(e.target.value)}
                placeholder="Identifiant attribué par TTN"
                className="font-mono text-sm"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs font-semibold">Mot de passe EDI</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowAccountPass(!showAccountPass)}
                  className="h-5 text-xs text-slate-500"
                >
                  {showAccountPass ? 'Masquer' : 'Afficher'}
                </Button>
              </div>
              <Input
                name="fatoora-edi-password"
                type={showAccountPass ? 'text' : 'password'}
                autoComplete="new-password"
                data-lpignore="true"
                data-1p-ignore="true"
                value={newAccountPass}
                onChange={(e) => setNewAccountPass(e.target.value)}
                placeholder="••••••••"
                className="font-mono text-sm"
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsAccountModalOpen(false)}>
              Annuler
            </Button>
            <Button onClick={handleAddAccount} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              Valider le compte
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Modal: Ajouter un Signataire */}
      <Dialog open={isSignatoryModalOpen} onOpenChange={setIsSignatoryModalOpen}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Ajouter un signataire autorisé</DialogTitle>
            <DialogDescription>
              Renseignez les coordonnées de la personne habilitée ainsi que les détails de son certificat électronique.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Nom *</Label>
                <Input value={sigNom} onChange={(e) => setSigNom(e.target.value)} placeholder="NOM" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Prénom *</Label>
                <Input value={sigPrenom} onChange={(e) => setSigPrenom(e.target.value)} placeholder="PRENOM" />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">CIN *</Label>
                <Input value={sigCin} onChange={(e) => setSigCin(e.target.value)} placeholder="00000000" className="font-mono" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Email *</Label>
                <Input value={sigEmail} onChange={(e) => setSigEmail(e.target.value)} placeholder="learn@lancercommunities.com" />
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">N° série certificat (Hexadécimal)</Label>
              <Input
                value={sigHex}
                onChange={(e) => {
                  const val = e.target.value;
                  setSigHex(val);
                  const dec = hexToDecimal(val);
                  if (dec) setSigDec(dec);
                }}
                placeholder="Ex: 1A2B3C4D"
                className="font-mono text-sm uppercase"
              />
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-semibold">N° série certificat (Décimal)</Label>
              <Input
                value={sigDec}
                onChange={(e) => {
                  const val = e.target.value;
                  setSigDec(val);
                  const hex = decimalToHex(val);
                  if (hex) setSigHex(hex);
                }}
                placeholder="Ex: 439041101"
                className="font-mono text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Début validité certificat</Label>
                <Input type="date" value={sigValidFrom} onChange={(e) => setSigValidFrom(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label className="text-xs font-semibold">Fin validité certificat</Label>
                <Input type="date" value={sigValidTo} onChange={(e) => setSigValidTo(e.target.value)} />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsSignatoryModalOpen(false)}>
              Annuler
            </Button>
            <Button onClick={handleAddSignatory} className="bg-indigo-600 hover:bg-indigo-700 text-white">
              Enregistrer le signataire
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

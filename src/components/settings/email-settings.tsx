'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, getDoc, setDoc, serverTimestamp } from 'firebase/firestore';
import { APP_CONFIG } from '@/lib/app-config';
import { Mail, Key, Send, Loader2, Eye, EyeOff, CheckCircle2, AlertCircle, ShieldCheck } from 'lucide-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';

export function EmailSettings() {
  const firestore = useFirestore();
  const { toast } = useToast();

  const [resendApiKey, setResendApiKey] = useState('');
  const [fromEmail, setFromEmail] = useState(APP_CONFIG.business.email || 'learn@lancercommunities.com');
  const [fromName, setFromName] = useState(APP_CONFIG.business.name || 'English Center Management');

  const [showKey, setShowKey] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isConfiguredInFirestore, setIsConfiguredInFirestore] = useState(false);

  // Test Email State
  const [testRecipient, setTestRecipient] = useState('');
  const [isTesting, setIsTesting] = useState(false);
  const [testStatus, setTestStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    if (!firestore) return;

    getDoc(doc(firestore, 'settings_secure', 'email'))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data();
          if (data.resendApiKey) {
            setResendApiKey(data.resendApiKey);
            setIsConfiguredInFirestore(true);
          }
          if (data.fromEmail) setFromEmail(data.fromEmail);
          if (data.fromName) setFromName(data.fromName);
        }
      })
      .catch((err) => {
        console.warn('Could not load email settings from Firestore:', err);
      });
  }, [firestore]);

  const handleSave = async () => {
    if (!firestore) return;
    setIsSaving(true);
    setTestStatus(null);

    try {
      let cleanedKey = resendApiKey.trim();
      if (cleanedKey.startsWith('"') && cleanedKey.endsWith('"')) cleanedKey = cleanedKey.slice(1, -1);
      if (cleanedKey.startsWith("'") && cleanedKey.endsWith("'")) cleanedKey = cleanedKey.slice(1, -1);

      await setDoc(
        doc(firestore, 'settings_secure', 'email'),
        {
          resendApiKey: cleanedKey,
          fromEmail: fromEmail.trim(),
          fromName: fromName.trim(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      setIsConfiguredInFirestore(!!cleanedKey);
      toast({
        title: 'Email Settings Saved',
        description: 'Resend API key and sender details have been securely updated.',
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error saving email settings',
        description: error.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendTest = async () => {
    if (!testRecipient || !testRecipient.includes('@')) {
      toast({
        variant: 'destructive',
        title: 'Invalid Email',
        description: 'Please enter a valid recipient email address for testing.',
      });
      return;
    }

    setIsTesting(true);
    setTestStatus(null);

    try {
      const res = await fetch('/api/admin/test-email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: testRecipient.trim(),
          apiKey: resendApiKey.trim() || undefined,
          fromEmail: fromEmail.trim() || undefined,
          fromName: fromName.trim() || undefined,
        }),
      });

      const data = await res.json();

      if (data.success) {
        setTestStatus({
          type: 'success',
          message: `Test email sent successfully to ${testRecipient}! Please check your inbox (and spam folder).`,
        });
        toast({
          title: 'Test Email Sent!',
          description: `Message delivered to ${testRecipient}.`,
        });
      } else {
        setTestStatus({
          type: 'error',
          message: data.error || 'Failed to send test email.',
        });
        toast({
          variant: 'destructive',
          title: 'Test Email Failed',
          description: data.error || 'Resend rejected the request.',
        });
      }
    } catch (err: any) {
      setTestStatus({
        type: 'error',
        message: err.message || 'Network error while attempting to send test email.',
      });
      toast({
        variant: 'destructive',
        title: 'Network Error',
        description: err.message,
      });
    } finally {
      setIsTesting(false);
    }
  };

  return (
    <Card className="border-slate-200 shadow-sm">
      <CardHeader className="border-b bg-slate-50/50">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Mail className="h-5 w-5 text-primary" />
            <CardTitle className="text-lg">Email & Notifications (Resend)</CardTitle>
          </div>
          <div className="flex items-center gap-2">
            {isConfiguredInFirestore ? (
              <Badge variant="outline" className="bg-emerald-50 text-emerald-700 border-emerald-300 gap-1 text-xs">
                <ShieldCheck className="w-3.5 h-3.5" /> Saved in Cloud DB
              </Badge>
            ) : (
              <Badge variant="outline" className="bg-slate-100 text-slate-700 text-xs">
                Using .env / Default
              </Badge>
            )}
          </div>
        </div>
        <CardDescription>
          Configure your Resend API credentials and sender address for invoice delivery, payment receipts, and membership expiration alerts.
        </CardDescription>
      </CardHeader>

      <CardContent className="p-6 space-y-6">
        {/* Credentials Form */}
        <form
          autoComplete="off"
          onSubmit={(e) => {
            e.preventDefault();
            handleSave();
          }}
          className="space-y-6"
        >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* API Key */}
          <div className="space-y-2 md:col-span-2">
            <Label className="flex items-center gap-1.5">
              <Key className="h-4 w-4 text-slate-500" /> Resend API Key
            </Label>
            <div className="relative">
              <Input
                name="resend-api-key"
                type={showKey ? 'text' : 'password'}
                autoComplete="new-password"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                data-lpignore="true"
                data-1p-ignore="true"
                value={resendApiKey}
                onChange={(e) => setResendApiKey(e.target.value)}
                placeholder="re_xxxxxxxxxxxxxxxxxxxxxxxx"
                className="font-mono text-sm pr-10"
              />
              <button
                type="button"
                aria-pressed={showKey}
                aria-label={showKey ? 'Hide API key' : 'Show API key'}
                onClick={() => setShowKey(!showKey)}
                className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 focus:outline-none"
              >
                {showKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            <p className="text-xs text-muted-foreground">
              Obtain a free API key with Sending permissions at{' '}
              <a
                href="https://resend.com/api-keys"
                target="_blank"
                rel="noreferrer"
                className="text-primary hover:underline font-medium"
              >
                resend.com/api-keys
              </a>
              . Stored in a protected collection accessible only to authenticated admins.
            </p>
          </div>

          {/* Sender Email */}
          <div className="space-y-2">
            <Label>From Email Address</Label>
            <Input
              name="resend-from-email"
              type="email"
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              value={fromEmail}
              onChange={(e) => setFromEmail(e.target.value)}
              placeholder="no-reply@yourdomain.com"
            />
            <p className="text-xs text-muted-foreground">
              Must be a verified domain on Resend (e.g.{' '}
              <code className="text-slate-700">no-reply@yourdomain.com</code>).
            </p>
          </div>

          {/* Sender Name */}
          <div className="space-y-2">
            <Label>From Display Name</Label>
            <Input
              name="resend-from-name"
              autoComplete="off"
              value={fromName}
              onChange={(e) => setFromName(e.target.value)}
              placeholder="English Center Management"
            />
            <p className="text-xs text-muted-foreground">
              The sender name your members and clients will see in their inbox.
            </p>
          </div>
        </div>

        {/* Save Button */}
        <div className="flex justify-start pt-2 border-t">
          <Button type="submit" disabled={isSaving} className="bg-primary text-white font-medium">
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Save Email Settings
          </Button>
        </div>
        </form>

        {/* Test Email Section */}
        <div className="mt-8 pt-6 border-t space-y-4 bg-slate-50/70 p-4 rounded-xl border">
          <div>
            <h4 className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
              <Send className="h-4 w-4 text-primary" /> Test Email Delivery
            </h4>
            <p className="text-xs text-slate-500 mt-0.5">
              Send an instant verification message to make sure your API key and domain records (SPF/DKIM) are working properly.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row gap-3 max-w-lg">
            <Input
              name="resend-test-recipient"
              type="email"
              autoComplete="off"
              value={testRecipient}
              onChange={(e) => setTestRecipient(e.target.value)}
              placeholder="Enter your personal or test email..."
              className="bg-white"
            />
            <Button
              type="button"
              variant="outline"
              onClick={handleSendTest}
              disabled={isTesting || !testRecipient}
              className="whitespace-nowrap font-medium border-slate-300 hover:bg-white"
            >
              {isTesting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              Send Test
            </Button>
          </div>

          {testStatus && (
            <Alert
              className={
                testStatus.type === 'success'
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-red-300 bg-red-50 text-red-800'
              }
            >
              {testStatus.type === 'success' ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <AlertCircle className="h-4 w-4 text-red-600" />
              )}
              <AlertTitle className="font-bold text-xs">
                {testStatus.type === 'success' ? 'Verification Successful' : 'Delivery Error'}
              </AlertTitle>
              <AlertDescription className="text-xs mt-1">{testStatus.message}</AlertDescription>
            </Alert>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

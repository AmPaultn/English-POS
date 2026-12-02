'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Checkbox } from '@/components/ui/checkbox';
import { useToast } from '@/hooks/use-toast';
import { useFirestore } from '@/firebase';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { PayrollConfig, DEFAULT_PAYROLL_CONFIG, PayrollTaxItem, IncomeTaxBracket } from '@/lib/payroll-config';
import { Calculator, Trash2, Plus, Loader2, RotateCcw } from 'lucide-react';

export function PayrollSettings() {
  const firestore = useFirestore();
  const { toast } = useToast();
  const [isSaving, setIsSaving] = useState(false);
  const [isLoading, setIsLoading] = useState(true);

  const [config, setConfig] = useState<PayrollConfig>(DEFAULT_PAYROLL_CONFIG);

  useEffect(() => {
    if (!firestore) return;
    setIsLoading(true);
    getDoc(doc(firestore, 'settings', 'payroll')).then((snap) => {
      if (snap.exists()) {
        const data = snap.data() as Partial<PayrollConfig>;
        setConfig((prev) => ({
          ...prev,
          ...data,
          // Deep merge for nested objects to ensure all defaults exist if missing
          incomeTax: { ...prev.incomeTax, ...(data.incomeTax || {}) },
          solidarityTax: { ...prev.solidarityTax, ...(data.solidarityTax || {}) },
          paySlip: { ...prev.paySlip, ...(data.paySlip || {}) },
        }));
      }
      setIsLoading(false);
    });
  }, [firestore]);

  const handleSave = async () => {
    if (!firestore) return;
    setIsSaving(true);
    try {
      await setDoc(doc(firestore, 'settings', 'payroll'), config, { merge: true });
      toast({
        title: 'Payroll Settings Saved',
        description: 'Your payroll configuration has been updated.',
      });
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: 'Error saving payroll settings',
        description: error.message,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleReset = () => {
    if (confirm('Are you sure you want to reset all payroll settings to the Tunisian 2025 defaults? This will overwrite your current configuration upon saving.')) {
      setConfig(DEFAULT_PAYROLL_CONFIG);
      toast({
        title: 'Reset to Defaults',
        description: 'Settings reverted to Tunisian 2025 defaults. Click Save to apply.',
      });
    }
  };

  const updateTaxItem = (index: number, field: keyof PayrollTaxItem, value: any) => {
    const newItems = [...config.taxItems];
    newItems[index] = { ...newItems[index], [field]: value };
    setConfig({ ...config, taxItems: newItems });
  };

  const removeTaxItem = (index: number) => {
    const newItems = [...config.taxItems];
    newItems.splice(index, 1);
    setConfig({ ...config, taxItems: newItems });
  };

  const addTaxItem = () => {
    setConfig({
      ...config,
      taxItems: [
        ...config.taxItems,
        { id: `tax_${Date.now()}`, label: 'New Tax', rate: 0, paidBy: 'employer', enabled: true }
      ]
    });
  };

  const updateBracket = (index: number, field: keyof IncomeTaxBracket, value: any) => {
    const newBrackets = [...config.incomeTax.brackets];
    newBrackets[index] = { ...newBrackets[index], [field]: value };
    setConfig({
      ...config,
      incomeTax: { ...config.incomeTax, brackets: newBrackets }
    });
  };

  const removeBracket = (index: number) => {
    const newBrackets = [...config.incomeTax.brackets];
    newBrackets.splice(index, 1);
    setConfig({
      ...config,
      incomeTax: { ...config.incomeTax, brackets: newBrackets }
    });
  };

  const addBracket = () => {
    const lastBracket = config.incomeTax.brackets[config.incomeTax.brackets.length - 1];
    const newMin = lastBracket ? (lastBracket.max || lastBracket.min + 10000) : 0;
    setConfig({
      ...config,
      incomeTax: {
        ...config.incomeTax,
        brackets: [...config.incomeTax.brackets, { min: newMin, max: null, rate: 0 }]
      }
    });
  };

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center h-48">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Calculator className="h-5 w-5 text-primary" />
              Payroll Configuration
            </CardTitle>
            <CardDescription>
              Configure tax rates, income tax brackets, and pay slip labels.
            </CardDescription>
          </div>
          <Button variant="outline" onClick={handleReset} className="text-destructive hover:bg-destructive/10 hover:text-destructive">
            <RotateCcw className="h-4 w-4 mr-2" />
            Reset to Tunisian Defaults
          </Button>
        </div>
      </CardHeader>
      
      <CardContent className="space-y-8">
        {/* Section 1: System Label */}
        <div className="space-y-4">
          <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider">System Settings</h4>
          <div className="space-y-2 max-w-md">
            <Label>System Label</Label>
            <Input 
              value={config.systemLabel} 
              onChange={(e) => setConfig({ ...config, systemLabel: e.target.value })} 
            />
          </div>
        </div>

        {/* Section 2: Tax Items */}
        <div className="space-y-4 pt-4 border-t">
          <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider">Tax Items (Flat Rate Contributions)</h4>
          <div className="space-y-3">
            {config.taxItems.map((item, i) => (
              <div key={item.id} className="flex items-center gap-3 p-3 border rounded-lg bg-slate-50/50">
                <div className="flex-1 space-y-1">
                  <Label className="text-xs">Label</Label>
                  <Input value={item.label} onChange={(e) => updateTaxItem(i, 'label', e.target.value)} />
                </div>
                <div className="w-24 space-y-1">
                  <Label className="text-xs">Rate %</Label>
                  <Input 
                    type="number" 
                    step="0.01" 
                    value={item.rate * 100} 
                    onChange={(e) => updateTaxItem(i, 'rate', parseFloat(e.target.value) / 100)} 
                  />
                </div>
                <div className="w-32 space-y-1">
                  <Label className="text-xs">Paid By</Label>
                  <Select value={item.paidBy} onValueChange={(val) => updateTaxItem(i, 'paidBy', val)}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="employee">Employee</SelectItem>
                      <SelectItem value="employer">Employer</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2 pt-5">
                  <Checkbox 
                    checked={item.enabled} 
                    onCheckedChange={(checked) => updateTaxItem(i, 'enabled', !!checked)} 
                    id={`enable-${item.id}`}
                  />
                  <Label htmlFor={`enable-${item.id}`} className="text-xs font-normal cursor-pointer">Enabled</Label>
                </div>
                <Button variant="ghost" size="icon" onClick={() => removeTaxItem(i)} className="mt-5 text-slate-400 hover:text-destructive">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <Button variant="outline" onClick={addTaxItem} className="w-full border-dashed">
              <Plus className="h-4 w-4 mr-2" /> Add Tax Item
            </Button>
          </div>
        </div>

        {/* Section 3: Income Tax Brackets */}
        <div className="space-y-4 pt-4 border-t">
          <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider">Income Tax Brackets</h4>
          
          <div className="space-y-2 max-w-md pb-2">
            <Label>Income Tax Section Label</Label>
            <Input 
              value={config.incomeTax.label} 
              onChange={(e) => setConfig({ ...config, incomeTax: { ...config.incomeTax, label: e.target.value } })} 
            />
          </div>

          <div className="space-y-3">
            {config.incomeTax.brackets.map((bracket, i) => (
              <div key={i} className="flex items-center gap-3 p-3 border rounded-lg bg-slate-50/50">
                <div className="flex-1 space-y-1">
                  <Label className="text-xs">Min Amount</Label>
                  <Input 
                    type="number" 
                    value={bracket.min} 
                    onChange={(e) => updateBracket(i, 'min', parseFloat(e.target.value) || 0)} 
                  />
                </div>
                <div className="flex-1 space-y-1">
                  <Label className="text-xs">Max Amount (Empty = Unlimited)</Label>
                  <Input 
                    type="number" 
                    value={bracket.max === null ? '' : bracket.max} 
                    onChange={(e) => updateBracket(i, 'max', e.target.value ? parseFloat(e.target.value) : null)} 
                    placeholder="Unlimited"
                  />
                </div>
                <div className="w-24 space-y-1">
                  <Label className="text-xs">Rate %</Label>
                  <Input 
                    type="number" 
                    step="0.1" 
                    value={bracket.rate * 100} 
                    onChange={(e) => updateBracket(i, 'rate', parseFloat(e.target.value) / 100)} 
                  />
                </div>
                <Button variant="ghost" size="icon" onClick={() => removeBracket(i)} className="mt-5 text-slate-400 hover:text-destructive">
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
            <Button variant="outline" onClick={addBracket} className="w-full border-dashed">
              <Plus className="h-4 w-4 mr-2" /> Add Bracket
            </Button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
            <div className="space-y-2">
              <Label>Professional Expense Rate %</Label>
              <Input 
                type="number" 
                step="1"
                value={config.incomeTax.professionalExpenseRate * 100} 
                onChange={(e) => setConfig({ ...config, incomeTax: { ...config.incomeTax, professionalExpenseRate: parseFloat(e.target.value) / 100 } })} 
              />
            </div>
            <div className="space-y-2">
              <Label>Professional Expense Cap</Label>
              <Input 
                type="number" 
                value={config.incomeTax.professionalExpenseCap} 
                onChange={(e) => setConfig({ ...config, incomeTax: { ...config.incomeTax, professionalExpenseCap: parseFloat(e.target.value) || 0 } })} 
              />
            </div>
            <div className="space-y-2">
              <Label>Head of Household Deduction</Label>
              <Input 
                type="number" 
                value={config.incomeTax.headOfHouseholdDeduction} 
                onChange={(e) => setConfig({ ...config, incomeTax: { ...config.incomeTax, headOfHouseholdDeduction: parseFloat(e.target.value) || 0 } })} 
              />
            </div>
            <div className="space-y-2">
              <Label>Child Deduction</Label>
              <Input 
                type="number" 
                value={config.incomeTax.childDeduction} 
                onChange={(e) => setConfig({ ...config, incomeTax: { ...config.incomeTax, childDeduction: parseFloat(e.target.value) || 0 } })} 
              />
            </div>
            <div className="space-y-2">
              <Label>Student Child Deduction</Label>
              <Input 
                type="number" 
                value={config.incomeTax.studentChildDeduction} 
                onChange={(e) => setConfig({ ...config, incomeTax: { ...config.incomeTax, studentChildDeduction: parseFloat(e.target.value) || 0 } })} 
              />
            </div>
            <div className="space-y-2">
              <Label>Disabled Child Deduction</Label>
              <Input 
                type="number" 
                value={config.incomeTax.disabledChildDeduction} 
                onChange={(e) => setConfig({ ...config, incomeTax: { ...config.incomeTax, disabledChildDeduction: parseFloat(e.target.value) || 0 } })} 
              />
            </div>
          </div>
        </div>

        {/* Section 4: Solidarity Tax */}
        <div className="space-y-4 pt-4 border-t">
          <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider flex items-center justify-between">
            Solidarity Tax
            <div className="flex items-center gap-2">
              <Checkbox 
                checked={config.solidarityTax.enabled} 
                onCheckedChange={(c) => setConfig({ ...config, solidarityTax: { ...config.solidarityTax, enabled: !!c } })} 
                id="solidarity-enabled"
              />
              <Label htmlFor="solidarity-enabled" className="font-normal">Enabled</Label>
            </div>
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-4 border rounded-lg bg-slate-50/50 opacity-100 transition-opacity aria-disabled:opacity-50" aria-disabled={!config.solidarityTax.enabled}>
            <div className="space-y-2">
              <Label>Label</Label>
              <Input 
                value={config.solidarityTax.label} 
                onChange={(e) => setConfig({ ...config, solidarityTax: { ...config.solidarityTax, label: e.target.value } })} 
                disabled={!config.solidarityTax.enabled}
              />
            </div>
            <div className="space-y-2">
              <Label>Rate %</Label>
              <Input 
                type="number" 
                step="0.1"
                value={config.solidarityTax.rate * 100} 
                onChange={(e) => setConfig({ ...config, solidarityTax: { ...config.solidarityTax, rate: parseFloat(e.target.value) / 100 } })} 
                disabled={!config.solidarityTax.enabled}
              />
            </div>
            <div className="space-y-2">
              <Label>Exemption Threshold</Label>
              <Input 
                type="number" 
                value={config.solidarityTax.exemptionThreshold} 
                onChange={(e) => setConfig({ ...config, solidarityTax: { ...config.solidarityTax, exemptionThreshold: parseFloat(e.target.value) || 0 } })} 
                disabled={!config.solidarityTax.enabled}
              />
            </div>
          </div>
        </div>

        {/* Section 5: Pay Slip Labels */}
        <div className="space-y-4 pt-4 border-t">
          <h4 className="text-sm font-bold text-slate-800 uppercase tracking-wider">Pay Slip Labels</h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label>Employer ID Label</Label>
              <Input 
                value={config.paySlip.employerIdLabel} 
                onChange={(e) => setConfig({ ...config, paySlip: { ...config.paySlip, employerIdLabel: e.target.value } })} 
              />
            </div>
            <div className="space-y-2">
              <Label>Employee ID Label</Label>
              <Input 
                value={config.paySlip.employeeIdLabel} 
                onChange={(e) => setConfig({ ...config, paySlip: { ...config.paySlip, employeeIdLabel: e.target.value } })} 
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label>Legal Notice</Label>
            <Textarea 
              value={config.paySlip.legalNotice} 
              onChange={(e) => setConfig({ ...config, paySlip: { ...config.paySlip, legalNotice: e.target.value } })} 
              className="h-20"
            />
          </div>
        </div>

        <div className="pt-4 border-t flex justify-end">
          <Button onClick={handleSave} disabled={isSaving}>
            {isSaving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} 
            Save Payroll Settings
          </Button>
        </div>

      </CardContent>
    </Card>
  );
}

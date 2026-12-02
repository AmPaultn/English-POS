'use client';
import { useState, useMemo, useEffect } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import Link from 'next/link';
import { PlusCircle, FileText, Printer, Copy, CheckCircle, ArrowUpDown, ReceiptText, Mail, AlertCircle, Clock, XCircle, FileCode, Send, ShieldCheck, FileSpreadsheet } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, orderBy, doc, writeBatch, serverTimestamp, deleteDoc, updateDoc, getDoc } from 'firebase/firestore';
import type { Invoice, Member, Product, Transaction, ElFatooraConfig } from '@/lib/types';
import { generateTeifXml, downloadXmlString, validateInvoiceForTeif } from '@/lib/fatoora/teif-generator';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog"
import { InvoiceBuilder } from '@/components/invoicing/invoice-builder';
import { DataTableRowActions } from '@/components/data-table-row-actions';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { InvoiceDocument } from '@/components/invoicing/invoice-document';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { DigiGoSignModal } from '@/components/invoicing/digigo-sign-modal';

// Import html2canvas and jsPDF for PDF sending!
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';

// Import the new component!
import { RSCertificate } from '@/components/invoicing/rs-certificate';
import { recycleInvoiceNumber } from '@/lib/invoice-helpers';
import { APP_CONFIG, formatCurrency } from '@/lib/app-config';

/**
 * Tunisian industry standard status badge renderer.
 * French/Tunisian commercial standard:
 *  - "Payée" (Paid / Facture Acquittée)
 *  - "Non payée" (Unpaid / En attente)
 *  - "Non payée (Échue)" (Overdue)
 *  - "Brouillon" (Draft)
 */
const renderStatusBadge = (invoice: Invoice) => {
    const isPaid = invoice.status === 'paid';
    const isOverdue = !isPaid && (
        invoice.status === 'overdue' || (
            invoice.dueDate && new Date(typeof invoice.dueDate.toDate === 'function' ? invoice.dueDate.toDate() : invoice.dueDate).getTime() < Date.now()
        )
    );

    if (isPaid) {
        return (
            <Badge className="bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 font-semibold gap-1 px-2.5 py-0.5 shadow-2xs">
                <CheckCircle className="h-3 w-3 text-emerald-600" />
                Payée
            </Badge>
        );
    }

    if (isOverdue) {
        return (
            <Badge className="bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100 font-semibold gap-1 px-2.5 py-0.5 shadow-2xs">
                <AlertCircle className="h-3 w-3 text-rose-600" />
                Non payée (Échue)
            </Badge>
        );
    }

    if (invoice.status === 'draft') {
        return (
            <Badge variant="outline" className="bg-slate-50 text-slate-600 border-slate-300 hover:bg-slate-100 font-medium px-2.5 py-0.5">
                Brouillon
            </Badge>
        );
    }

    return (
        <Badge className="bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100 font-semibold gap-1 px-2.5 py-0.5 shadow-2xs">
            <Clock className="h-3 w-3 text-amber-600" />
            Non payée
        </Badge>
    );
};

const getStatusVariant = (status: Invoice['status']) => {
    switch (status) {
        case 'paid': return 'bg-green-100 text-green-800';
        case 'sent': return 'bg-blue-100 text-blue-800';
        case 'overdue': return 'bg-red-100 text-red-800';
        case 'draft': return 'bg-gray-100 text-gray-800';
        default: return 'secondary';
    }
}

type SortDescriptor = { column: keyof Invoice | 'customerName'; direction: 'asc' | 'desc'; }

export default function InvoicingPage() {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();

    const [dialogMode, setDialogMode] = useState<'create' | 'edit' | 'duplicate'>('create');
    const [isBuilderOpen, setIsBuilderOpen] = useState(false);
    const [selectedInvoice, setSelectedInvoice] = useState<Invoice | null>(null);
    const [isPrintDialogOpen, setIsPrintDialogOpen] = useState(false);
    const [isRSPrintDialogOpen, setIsRSPrintDialogOpen] = useState(false);
    const [isMultiPrintDialogOpen, setIsMultiPrintDialogOpen] = useState(false);
    const [printLanguage, setPrintLanguage] = useState<'en' | 'fr'>('fr');
    const [isMarkAsPaidOpen, setIsMarkAsPaidOpen] = useState(false);
    const [isMarkAsUnpaidOpen, setIsMarkAsUnpaidOpen] = useState(false);
    const [isEditPaymentOpen, setIsEditPaymentOpen] = useState(false);
    const [paymentDate, setPaymentDate] = useState<string>(new Date().toISOString().split('T')[0]);
    const [paymentReference, setPaymentReference] = useState<string>('');
    const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'Check' | 'Transfer' | 'Card'>('Transfer');
    const [paymentAccount, setPaymentAccount] = useState<'Cash Box' | 'Bank Account' | 'Owner'>('Bank Account');
    const [selectedRowIds, setSelectedRowIds] = useState<Set<string>>(new Set());
    const [sortDescriptor, setSortDescriptor] = useState<SortDescriptor>({ column: 'createdAt', direction: 'desc' });
    const [sendingInvoice, setSendingInvoice] = useState<Invoice | null>(null);
    const [fatooraConfig, setFatooraConfig] = useState<Partial<ElFatooraConfig> | null>(null);
    const [isDigiGoModalOpen, setIsDigiGoModalOpen] = useState<boolean>(false);
    const [invoiceToSignDigiGo, setInvoiceToSignDigiGo] = useState<Invoice | null>(null);

    useEffect(() => {
        if (!firestore) return;
        getDoc(doc(firestore, 'settings', 'fatoora'))
            .then((snap) => {
                if (snap.exists()) {
                    setFatooraConfig(snap.data() as Partial<ElFatooraConfig>);
                }
            })
            .catch((err) => console.warn('Could not load fatoora config in invoicing:', err));
    }, [firestore]);

    const invoicesQuery = useMemoFirebase(() => firestore && user ? query(collection(firestore, 'invoices'), orderBy('createdAt', 'desc')) : null, [firestore, user]);
    const membersQuery = useMemoFirebase(() => firestore && user ? query(collection(firestore, 'members')) : null, [firestore, user]);
    const productsQuery = useMemoFirebase(() => firestore && user ? query(collection(firestore, 'saleableItems')) : null, [firestore, user]);
    const transactionsQuery = useMemoFirebase(() => firestore && user ? query(collection(firestore, 'transactions')) : null, [firestore, user]);

    const { data: invoices, isLoading: isLoadingInvoices } = useCollection<Invoice>(invoicesQuery);
    const { data: members, isLoading: isLoadingMembers } = useCollection<Member>(membersQuery);
    const { data: products, isLoading: isLoadingProducts } = useCollection<Product>(productsQuery);
    const { data: transactions } = useCollection<Transaction>(transactionsQuery);

    const membersMap = useMemo(() => new Map(members?.map(m => [m.id, m])), [members]);

    const getInvoiceMember = (customerId: string, invoice?: Invoice): Member => {
        const found = membersMap.get(customerId);
        if (found) return found;
        if (customerId === 'walk-in' || invoice?.isGlobalInvoice || (invoice?.saleIds && invoice.saleIds.length > 0)) {
            return {
                id: 'walk-in',
                name: 'Clients Divers (Ventes au Comptant)',
                email: '',
                address: APP_CONFIG.business.address || '',
                matriculeFiscale: '0000000/P/N/000',
            };
        }
        return {
            id: customerId,
            name: 'Client Divers',
            email: '',
        };
    };

    const sortedInvoices = useMemo(() => {
        if (!invoices) return [];
        return [...invoices].sort((a, b) => {
            const { column, direction } = sortDescriptor;
            let aVal, bVal;
            if (column === 'customerName') {
                aVal = getInvoiceMember(a.customerId, a).name;
                bVal = getInvoiceMember(b.customerId, b).name;
            } else if (column === 'createdAt' || column === 'dueDate') {
                const getMs = (val: any) => {
                    if (!val) return 0;
                    if (typeof val.toDate === 'function') return val.toDate().getTime();
                    return new Date(val).getTime();
                };
                aVal = getMs(a[column]);
                bVal = getMs(b[column]);
            } else {
                aVal = a[column as keyof Invoice];
                bVal = b[column as keyof Invoice];
            }
            if (aVal === undefined || aVal === null) return 1;
            if (bVal === undefined || bVal === null) return -1;
            if (aVal < bVal) return direction === 'asc' ? -1 : 1;
            if (aVal > bVal) return direction === 'asc' ? 1 : -1;
            return 0;
        });
    }, [invoices, sortDescriptor, membersMap]);

    const invoiceReconciledMap = useMemo(() => {
        const map = new Map<string, boolean>();
        transactions?.forEach(tx => {
            if (tx.referenceId && tx.paymentAccount === 'Bank Account') {
                map.set(tx.referenceId, tx.reconciled);
            }
        });
        return map;
    }, [transactions]);

    const filteredInvoices = useMemo(() => ({
        all: sortedInvoices,
        paid: sortedInvoices?.filter(inv => inv.status === 'paid') || [],
        unpaid: sortedInvoices?.filter(inv => inv.status !== 'paid') || [],
    }), [sortedInvoices]);

    const selectedInvoices = useMemo(() => invoices?.filter(inv => selectedRowIds.has(inv.id)) || [], [invoices, selectedRowIds]);
    const isLoading = isLoadingInvoices || isLoadingMembers || isLoadingProducts;

    const handleSort = (column: keyof Invoice | 'customerName') => {
        setSortDescriptor(prev => ({ column, direction: prev.column === column && prev.direction === 'asc' ? 'desc' : 'asc' }));
    };

    const handleOpenDialog = (mode: 'create' | 'edit' | 'duplicate', invoice?: Invoice) => {
        setDialogMode(mode);
        setSelectedInvoice(invoice || null);
        setIsBuilderOpen(true);
    };

    const handlePrint = (invoice: Invoice) => { setSelectedInvoice(invoice); setIsPrintDialogOpen(true); };
    const handlePrintRS = (invoice: Invoice) => { setSelectedInvoice(invoice); setIsRSPrintDialogOpen(true); };
    
    const handleMarkAsPaid = (invoice: Invoice) => { 
        setSelectedInvoice(invoice); 
        setPaymentMethod(invoice.paymentMethod as any || 'Transfer');
        setPaymentAccount(invoice.paymentAccount as any || 'Bank Account');
        setPaymentDate(new Date().toISOString().split('T')[0]);
        setPaymentReference('');
        setIsMarkAsPaidOpen(true); 
    };

    const handleMarkAsUnpaid = (invoice: Invoice) => {
        setSelectedInvoice(invoice);
        setIsMarkAsUnpaidOpen(true);
    };

    const handleEditPayment = (invoice: Invoice) => {
        setSelectedInvoice(invoice);
        setPaymentMethod(invoice.paymentMethod as any || 'Transfer');
        setPaymentAccount(invoice.paymentAccount as any || 'Bank Account');
        const pDate = invoice.paymentDate 
            ? (typeof invoice.paymentDate.toDate === 'function' ? invoice.paymentDate.toDate() : new Date(invoice.paymentDate))
            : new Date();
        setPaymentDate(pDate.toISOString().split('T')[0]);
        setPaymentReference(invoice.paymentReference || '');
        setIsEditPaymentOpen(true);
    };

    const processEditPayment = async () => {
      if (!firestore || !selectedInvoice || !user) return;
      const batch = writeBatch(firestore);
      const paidDate = paymentDate ? new Date(paymentDate) : new Date();

      batch.update(doc(firestore, 'invoices', selectedInvoice.id), { 
        paymentMethod, 
        paymentAccount,
        paymentDate: paidDate.toISOString(),
        paymentReference: paymentReference?.trim() || null,
      });

      const linkedTxs = transactions?.filter(tx => tx.referenceId === selectedInvoice.id && (tx.category === 'Invoiced Revenue' || tx.category === 'Sales')) || [];
      linkedTxs.forEach(tx => {
          batch.update(doc(firestore, 'transactions', tx.id), { 
            paymentAccount, 
            paymentMethod,
            date: paidDate,
            description: `Invoice #${selectedInvoice.id}${paymentReference?.trim() ? ` (${paymentReference.trim()})` : ''}`
          });
      });

      try {
        await batch.commit();
        toast({ title: 'Success', description: 'Invoice payment details updated.' });
        setIsEditPaymentOpen(false);
        setSelectedInvoice(null);
        setPaymentReference('');
      } catch (e: any) {
        toast({ variant: 'destructive', title: 'Error', description: e.message });
      }
    };
    
    const handleDeleteInvoice = async (invoiceId: string) => {
        if (!firestore) return;
        const invoiceToDelete = invoices?.find(inv => inv.id === invoiceId);
        const isConsolidated = !!(invoiceToDelete?.isGlobalInvoice || (invoiceToDelete?.saleIds && invoiceToDelete.saleIds.length > 0));
        if (invoiceToDelete?.status === 'paid' && !isConsolidated) {
            toast({ variant: 'destructive', title: 'Cannot Delete Paid Invoice', description: 'Standard paid invoices cannot be deleted to preserve accounting history.' });
            return;
        }
        try {
          await deleteDoc(doc(firestore, 'invoices', invoiceId));
          await recycleInvoiceNumber(invoiceId);
          toast({ title: 'Success', description: 'Invoice has been deleted.' });
        } catch (error: any) {
          toast({ variant: 'destructive', title: 'Error', description: error.message });
        }
    };

    const processMarkAsPaid = async () => {
      if (!firestore || !selectedInvoice || !user) return;
      const batch = writeBatch(firestore);
      const paidDate = paymentDate ? new Date(paymentDate) : new Date();

      batch.update(doc(firestore, 'invoices', selectedInvoice.id), { 
        status: 'paid', 
        paymentMethod, 
        paymentAccount,
        paymentDate: paidDate.toISOString(),
        paymentReference: paymentReference?.trim() || null,
      });

      const isConsolidatedSalesInvoice = !!(
        selectedInvoice.isGlobalInvoice || 
        (selectedInvoice.saleIds && selectedInvoice.saleIds.length > 0)
      );

      // Consolidated global invoices already had their revenues credited in cashbox/transactions when sales occurred
      if (!isConsolidatedSalesInvoice) {
        batch.set(doc(collection(firestore, 'transactions')), {
          date: paidDate,
          amount: selectedInvoice.netToPay || selectedInvoice.total, // They only pay the net!
          type: 'credit', 
          category: 'Invoiced Revenue', 
          referenceId: selectedInvoice.id,
          reconciled: false, 
          paymentAccount, 
          paymentMethod,
          description: `Invoice #${selectedInvoice.id}${paymentReference?.trim() ? ` (${paymentReference.trim()})` : ''}`
        });
      }

      try {
        await batch.commit();
        toast({ title: 'Success', description: 'Invoice marked as paid (Facture acquittée).' });
        
        const member = membersMap.get(selectedInvoice.customerId);
        if (member && member.email) {
            const cleanMember = {
                id: member.id,
                name: member.name,
                email: member.email,
            };
            const cleanInvoice = {
                id: selectedInvoice.id,
                netToPay: selectedInvoice.netToPay,
                total: selectedInvoice.total,
                dueDate: selectedInvoice.dueDate,
                status: 'paid',
                paymentMethod,
                paymentAccount,
                paymentDate: paidDate.toISOString(),
                paymentReference: paymentReference?.trim() || null,
            };
            fetch('/api/send-invoice-email', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ 
                    action: 'paid', 
                    member: cleanMember, 
                    invoice: cleanInvoice 
                })
            }).catch(console.error);
        }
        
        setIsMarkAsPaidOpen(false); 
        setSelectedInvoice(null);
        setPaymentReference('');
      } catch (e: any) {
        toast({ variant: 'destructive', title: 'Error', description: e.message });
      }
    };

    const processMarkAsUnpaid = async () => {
      if (!firestore || !selectedInvoice || !user) return;
      const batch = writeBatch(firestore);

      // Revert invoice status to 'sent'
      batch.update(doc(firestore, 'invoices', selectedInvoice.id), {
        status: 'sent',
        paymentMethod: null,
        paymentAccount: null,
        paymentDate: null,
        paymentReference: null,
      });

      // Remove the linked transaction from transactions collection so ledgers stay accurate
      const linkedTxs = transactions?.filter(tx => 
        tx.referenceId === selectedInvoice.id && 
        (tx.category === 'Invoiced Revenue' || tx.category === 'Sales')
      ) || [];

      linkedTxs.forEach(tx => {
        batch.delete(doc(firestore, 'transactions', tx.id));
      });

      try {
        await batch.commit();
        toast({ title: 'Success', description: `Invoice #${selectedInvoice.id} marked as Not Paid (Non payée).` });
        setIsMarkAsUnpaidOpen(false);
        setSelectedInvoice(null);
      } catch (e: any) {
        toast({ variant: 'destructive', title: 'Error', description: e.message });
      }
    };
    
    const handlePrintFromDialog = (printElementId: string) => {
        const printContent = document.getElementById(printElementId);
        if (printContent) {
            const printWindow = window.open('', '', 'height=800,width=800');
            printWindow?.document.write('<html><head><title>Print</title>');
            const styles = Array.from(document.styleSheets).map(styleSheet => {
                  try { return Array.from(styleSheet.cssRules).map(rule => rule.cssText).join(''); } catch (e) { return ''; }
              }).join('');
             printWindow?.document.write(`<style>
               @page { size: A4 portrait; margin: 8mm; }
               @media print {
                 html, body { margin: 0; padding: 0; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
                 .page-break { page-break-before: always; break-before: page; }
               }
             </style>`);
             printWindow?.document.write(`<style>${styles}</style>`);
            printWindow?.document.write('</head><body class="bg-white">');
            printWindow?.document.write(printContent.innerHTML);
            printWindow?.document.write('</body></html>');
            printWindow?.document.close();
            setTimeout(() => { printWindow?.focus(); printWindow?.print(); printWindow?.close(); }, 250);
        }
    };

    const handleSendReminder = async (invoice: Invoice) => {
        const member = membersMap.get(invoice.customerId);
        if (!member || !member.email) {
            toast({ variant: 'destructive', title: 'Error', description: 'Customer has no email address.' });
            return;
        }
        try {
            toast({ title: 'Sending...', description: 'Dispatching reminder email...' });
            const cleanMember = {
                id: member.id,
                name: member.name,
                email: member.email,
            };
            const cleanInvoice = {
                id: invoice.id,
                netToPay: invoice.netToPay,
                total: invoice.total,
                dueDate: invoice.dueDate,
                status: invoice.status,
            };
            const res = await fetch('/api/send-invoice-email', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'reminder', member: cleanMember, invoice: cleanInvoice })
            });
            
            if (res.ok) {
                toast({ title: 'Success', description: `Reminder sent to ${member.email}` });
            } else {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.error || errData.details || "Failed to send reminder email");
            }
        } catch (err: any) {
            toast({ variant: 'destructive', title: 'Error', description: err.message });
        }
    };

    const handleSendInvoiceWithPdf = async (invoice: Invoice) => {
        const member = membersMap.get(invoice.customerId);
        if (!member || !member.email) {
            toast({ variant: 'destructive', title: 'Error', description: 'Customer has no email address.' });
            return;
        }
        
        try {
            setSendingInvoice(invoice);
            toast({ title: 'Generating PDF...', description: 'Creating PDF version of the invoice...' });
            
            // Wait for element to render in DOM
            await new Promise((resolve) => setTimeout(resolve, 600));
            
            const element = document.getElementById('invoice-pdf-template');
            if (!element) {
                throw new Error("Template element not found in DOM");
            }
            
            const canvas = await html2canvas(element, {
                scale: 2,
                useCORS: true,
                logging: false,
                backgroundColor: '#ffffff'
            });
            
            const imgData = canvas.toDataURL('image/jpeg', 0.95);
            const pdf = new jsPDF('p', 'mm', 'a4');
            const imgWidth = 210;
            const pageHeight = 295;
            const imgHeight = (canvas.height * imgWidth) / canvas.width;
            let heightLeft = imgHeight;
            let position = 0;
            
            pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
            heightLeft -= pageHeight;
            
            while (heightLeft > 8) {
                position = heightLeft - imgHeight;
                pdf.addPage();
                pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
                heightLeft -= pageHeight;
            }
            
            const pdfBase64 = pdf.output('datauristring');
            
            toast({ title: 'Sending...', description: `Emailing invoice to ${member.email}...` });
            
            const cleanMember = {
                id: member.id,
                name: member.name,
                email: member.email,
            };
            const cleanInvoice = {
                id: invoice.id,
                netToPay: invoice.netToPay,
                total: invoice.total,
                dueDate: invoice.dueDate,
                status: invoice.status,
            };

            const res = await fetch('/api/send-invoice-email', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'sent',
                    member: cleanMember,
                    invoice: cleanInvoice,
                    pdfBase64
                })
            });
            
            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.error?.message || errData.details || 'Failed to send email');
            }
            
            // Update status in firestore to 'sent' if it was 'draft'
            if (invoice.status === 'draft' && firestore) {
                await updateDoc(doc(firestore, 'invoices', invoice.id), { status: 'sent' });
            }
            
            toast({ title: 'Success', description: `Invoice PDF sent successfully to ${member.email}!` });
        } catch (err: any) {
            console.error("PDF generation/sending failed:", err);
            toast({ variant: 'destructive', title: 'Sending Failed', description: err.message });
        } finally {
            setSendingInvoice(null);
        }
    };

    const handleExportTeifXml = (invoice: Invoice) => {
        const member = getInvoiceMember(invoice.customerId, invoice);
        if (!member) {
            toast({
                variant: 'destructive',
                title: 'Client introuvable',
                description: 'Veuillez associer un client valide avant d\'exporter le TEIF.',
            });
            return;
        }

        try {
            const validation = validateInvoiceForTeif(invoice, member);
            if (validation.warnings.length > 0) {
                toast({
                    title: 'Information TEIF',
                    description: validation.warnings[0],
                });
            }
            const xml = generateTeifXml(invoice, member, fatooraConfig || undefined);
            const fileName = `TEIF_FACT_${invoice.id || 'INVOICE'}.xml`;
            downloadXmlString(xml, fileName);
            toast({
                title: 'XML TEIF Téléchargé',
                description: `Facture #${invoice.id} exportée au format El Fatoora TEIF v1.8.8.`,
            });
        } catch (err: any) {
            toast({
                variant: 'destructive',
                title: 'Erreur d\'export XML',
                description: err.message || 'Impossible de générer le fichier XML TEIF.',
            });
        }
    };

    const handleSubmitToElFatoora = async (invoice: Invoice) => {
        const member = membersMap.get(invoice.customerId);
        if (!member) {
            toast({
                variant: 'destructive',
                title: 'Client introuvable',
                description: 'Veuillez associer un client valide avant de transmettre la facture.',
            });
            return;
        }

        try {
            toast({
                title: 'Transmission en cours...',
                description: `Envoi de la facture #${invoice.id} à la plateforme El Fatoora (TTN)...`,
            });

            const res = await fetch('/api/admin/fatoora', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    action: 'submit-teif',
                    invoice,
                    member,
                    config: fatooraConfig,
                }),
            });

            const data = await res.json();
            if (!res.ok || !data.success) {
                throw new Error(data.error || 'Échec de la transmission à El Fatoora.');
            }

            if (firestore) {
                await updateDoc(doc(firestore, 'invoices', invoice.id), {
                    fatooraStatus: 'submitted',
                    fatooraSubmissionId: data.submissionId,
                    fatooraSubmittedAt: data.submittedAt || new Date().toISOString(),
                    fatooraReference: `TTN-PREPROD-${invoice.id}`,
                });
            }

            toast({
                title: 'Facture Transmise avec Succès',
                description: data.message || `Facture #${invoice.id} enregistrée sur El Fatoora (TTN).`,
            });
        } catch (err: any) {
            toast({
                variant: 'destructive',
                title: 'Échec de Transmission TTN',
                description: err.message || 'Erreur lors de la communication avec El Fatoora.',
            });
        }
    };

    const InvoiceList = ({ invoices, membersMap, sortDescriptor, onSort, selectedRowIds, setSelectedRowIds }: any) => {
        if (!invoices || invoices.length === 0) return <p className='text-muted-foreground text-center py-8'>No invoices.</p>

        const handleSelectAll = (checked: boolean) => {
            const newSelectedIds = new Set<string>(selectedRowIds);
            checked ? invoices.forEach((inv: Invoice) => newSelectedIds.add(inv.id)) : invoices.forEach((inv: Invoice) => newSelectedIds.delete(inv.id));
            setSelectedRowIds(newSelectedIds);
        }

        const handleSelectRow = (checked: boolean, id: string) => {
            const newSelectedIds = new Set<string>(selectedRowIds);
            checked ? newSelectedIds.add(id) : newSelectedIds.delete(id);
            setSelectedRowIds(newSelectedIds);
        }

        const SortableHeader = ({ column, children }: any) => (
             <TableHead>
                <Button variant="ghost" onClick={() => onSort(column)} className='px-2'>
                    {children}
                    <ArrowUpDown className={cn("ml-2 h-4 w-4", sortDescriptor.column === column ? 'opacity-100' : 'opacity-30')} />
                </Button>
            </TableHead>
        )

        const allOnPageSelected = invoices.length > 0 && invoices.every((inv: Invoice) => selectedRowIds.has(inv.id));
        const someOnPageSelected = selectedRowIds.size > 0 && invoices.some((inv: Invoice) => selectedRowIds.has(inv.id)) && !allOnPageSelected;

        return (
            <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead padding="checkbox">
                        <Checkbox checked={allOnPageSelected || (someOnPageSelected ? 'indeterminate' : false)} onCheckedChange={(checked) => handleSelectAll(!!checked)} />
                    </TableHead>
                    <SortableHeader column="id">Invoice #</SortableHeader>
                    <SortableHeader column="customerName">Customer</SortableHeader>
                    <SortableHeader column="status">Status</SortableHeader>
                    <SortableHeader column="createdAt">Invoice Date</SortableHeader>
                    <SortableHeader column="dueDate">Due Date</SortableHeader>
                    <TableHead>Reconciled</TableHead>
                    <SortableHeader column="total">Total</SortableHeader>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {invoices.map((invoice: Invoice) => {
                    const isBankPay = (invoice as any).paymentDetails?.paymentAccount === 'Bank Account' || invoice.paymentAccount === 'Bank Account';
                    const recStatus = invoiceReconciledMap.get(invoice.id);
                    
                    return (
                    <TableRow key={invoice.id} data-state={selectedRowIds.has(invoice.id) && "selected"}>
                        <TableCell padding="checkbox">
                             <Checkbox checked={selectedRowIds.has(invoice.id)} onCheckedChange={(checked) => handleSelectRow(Boolean(checked), invoice.id)} />
                        </TableCell>
                        <TableCell className="font-medium">
                            <div>#{invoice.id}</div>
                            {invoice.convertedFromQuoteId && (
                                <div className="mt-0.5">
                                    <Badge variant="outline" className="text-[10px] bg-indigo-50 text-indigo-700 border-indigo-200 py-0 px-1.5 inline-flex items-center gap-1 font-mono font-medium">
                                        Devis: {invoice.convertedFromQuoteId}
                                    </Badge>
                                </div>
                            )}
                            {invoice.fatooraStatus && (
                                <div className="mt-1">
                                    {invoice.fatooraStatus === 'validated' ? (
                                        <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-300 py-0 px-1.5 inline-flex items-center gap-1 font-semibold">
                                            <ShieldCheck className="h-2.5 w-2.5 text-emerald-600" /> TTN Validé
                                        </Badge>
                                    ) : invoice.fatooraStatus === 'submitted' ? (
                                        <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-700 border-blue-300 py-0 px-1.5 inline-flex items-center gap-1 font-medium">
                                            <Clock className="h-2.5 w-2.5 text-blue-600" /> TTN Transmis
                                        </Badge>
                                    ) : invoice.fatooraStatus === 'rejected' ? (
                                        <Badge variant="outline" className="text-[10px] bg-rose-50 text-rose-700 border-rose-300 py-0 px-1.5 inline-flex items-center gap-1 font-medium">
                                            <AlertCircle className="h-2.5 w-2.5 text-rose-600" /> TTN Rejeté
                                        </Badge>
                                    ) : null}
                                </div>
                            )}
                            {invoice.digigoStatus === 'signed' ? (
                                <div className="mt-1">
                                    <Badge variant="outline" className="text-[10px] bg-cyan-50 text-cyan-800 border-cyan-300 py-0 px-1.5 inline-flex items-center gap-1 font-semibold">
                                        <ShieldCheck className="h-2.5 w-2.5 text-cyan-600" /> DigiGo Signé
                                    </Badge>
                                </div>
                            ) : invoice.digigoStatus === 'pending' ? (
                                <div className="mt-1">
                                    <Badge variant="outline" className="text-[10px] bg-amber-50 text-amber-800 border-amber-300 py-0 px-1.5 inline-flex items-center gap-1 font-medium">
                                        <Clock className="h-2.5 w-2.5 text-amber-600" /> DigiGo En attente
                                    </Badge>
                                </div>
                            ) : null}
                        </TableCell>
                        <TableCell>{getInvoiceMember(invoice.customerId, invoice).name}</TableCell>
                        <TableCell>{renderStatusBadge(invoice)}</TableCell>
                        <TableCell>{invoice.createdAt ? (typeof invoice.createdAt?.toDate === 'function' ? invoice.createdAt.toDate() : new Date(invoice.createdAt)).toLocaleDateString() : '—'}</TableCell>
                        <TableCell>{invoice.dueDate ? (typeof invoice.dueDate?.toDate === 'function' ? invoice.dueDate.toDate() : new Date(invoice.dueDate)).toLocaleDateString() : '—'}</TableCell>
                        <TableCell>
                          {invoice.status === 'paid' ? (
                            isBankPay ? (
                              recStatus ? (
                                <Badge className="bg-green-100 text-green-800 border-green-200">Reconciled</Badge>
                              ) : (
                                <Badge className="bg-gray-100 text-gray-800 border-gray-200">Unreconciled</Badge>
                              )
                            ) : (
                              <span className="text-xs text-muted-foreground">N/A (Cash/Owner)</span>
                            )
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right font-bold">
                            {formatCurrency(invoice.netToPay || invoice.total)}
                            {invoice.applyRS && <span className="text-xs text-primary block">Net of RS</span>}
                        </TableCell>
                        <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-1">
                                <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                                    title="Clone Invoice"
                                    onClick={() => handleOpenDialog('duplicate', invoice)}
                                >
                                    <Copy className="h-4 w-4" />
                                </Button>
                                <DataTableRowActions
                                    onEdit={() => handleOpenDialog('edit', invoice)}
                                    onDelete={() => handleDeleteInvoice(invoice.id)}
                                    deleteLabel="Delete Invoice"
                                    extraActions={
                                        <>
                                            {invoice.status !== 'paid' && (
                                                <>
                                                    <DropdownMenuItem onSelect={() => handleMarkAsPaid(invoice)}>
                                                        <CheckCircle className="mr-2 h-4 w-4 text-emerald-600" /> Mark as Paid (Pour Acquit)
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onSelect={() => handleSendReminder(invoice)}>
                                                        <Mail className="mr-2 h-4 w-4" /> Send Reminder Email
                                                    </DropdownMenuItem>
                                                </>
                                            )}
                                            {invoice.status === 'paid' && (
                                                <>
                                                    <DropdownMenuItem onSelect={() => handleEditPayment(invoice)}>
                                                        <CheckCircle className="mr-2 h-4 w-4 text-primary" /> Edit Payment Details
                                                    </DropdownMenuItem>
                                                    <DropdownMenuItem onSelect={() => handleMarkAsUnpaid(invoice)}>
                                                        <XCircle className="mr-2 h-4 w-4 text-rose-600" /> Mark as Not Paid
                                                    </DropdownMenuItem>
                                                </>
                                            )}
                                            <DropdownMenuItem onSelect={() => handleSendInvoiceWithPdf(invoice)}>
                                                <Mail className="mr-2 h-4 w-4 text-primary" /> Send Invoice (with PDF)
                                            </DropdownMenuItem>
                                            <DropdownMenuItem onSelect={() => handleOpenDialog('duplicate', invoice)}>
                                                <Copy className="mr-2 h-4 w-4" /> Clone Invoice
                                            </DropdownMenuItem>
                                            <DropdownMenuItem onSelect={() => handlePrint(invoice)}>
                                                <Printer className="mr-2 h-4 w-4" /> Print Invoice
                                            </DropdownMenuItem>
                                            {/* NEW: Action to print RS Certificate */}
                                            {invoice.applyRS && (
                                                <DropdownMenuItem onSelect={() => handlePrintRS(invoice)}>
                                                    <ReceiptText className="mr-2 h-4 w-4 text-primary" /> Print RS Certificate
                                                </DropdownMenuItem>
                                            )}
                                            {/* El Fatoora / TTN Integration Actions */}
                                            <DropdownMenuItem onSelect={() => handleExportTeifXml(invoice)}>
                                                <FileCode className="mr-2 h-4 w-4 text-indigo-600" /> Télécharger TEIF (XML El Fatoora)
                                            </DropdownMenuItem>
                                            <DropdownMenuItem onSelect={() => handleSubmitToElFatoora(invoice)}>
                                                <Send className="mr-2 h-4 w-4 text-emerald-600" /> Transmettre à El Fatoora (TTN)
                                            </DropdownMenuItem>
                                            {/* TunTrust DigiGo Qualified Electronic Signature */}
                                            <DropdownMenuItem onSelect={() => {
                                                setInvoiceToSignDigiGo(invoice);
                                                setIsDigiGoModalOpen(true);
                                            }}>
                                                <ShieldCheck className="mr-2 h-4 w-4 text-cyan-600" />
                                                {invoice.digigoStatus === 'signed' ? 'Détails Signature DigiGo' : 'Signer avec DigiGo (TunTrust)'}
                                            </DropdownMenuItem>

                                        </>
                                    }
                                />
                            </div>
                        </TableCell>
                    </TableRow>
                  )})}
                </TableBody>
            </Table>
        )
    }

  return (
    <>
    <div className="flex flex-col gap-4">
      <PageHeader title="Invoicing">
        <div className='flex items-center gap-2'>
            <Button asChild variant="outline" className="border-indigo-500/30 text-indigo-300 hover:bg-indigo-950/40 gap-1.5">
                <Link href="/quotes">
                    <FileSpreadsheet className="h-4 w-4 text-indigo-400" /> Devis (Quotes)
                </Link>
            </Button>
            {selectedRowIds.size > 0 && (
                <Button variant="outline" onClick={() => setIsMultiPrintDialogOpen(true)}><Printer className="mr-2" /> Print Selected ({selectedRowIds.size})</Button>
            )}
            <Button onClick={() => handleOpenDialog('create')}><PlusCircle className="mr-2" /> Create Invoice</Button>
        </div>
      </PageHeader>
      <Card>
        <CardHeader>
          <CardTitle>All Invoices</CardTitle>
          <CardDescription>View and manage all your invoices.</CardDescription>
        </CardHeader>
        <CardContent>
            {isLoading ? <p>Loading invoices...</p> : (
            <Tabs defaultValue="all">
                <TabsList>
                    <TabsTrigger value="all">All ({filteredInvoices.all.length})</TabsTrigger>
                    <TabsTrigger value="unpaid">Non payées ({filteredInvoices.unpaid.length})</TabsTrigger>
                    <TabsTrigger value="paid">Payées ({filteredInvoices.paid.length})</TabsTrigger>
                </TabsList>
                <TabsContent value="all"><InvoiceList invoices={filteredInvoices.all} membersMap={membersMap} sortDescriptor={sortDescriptor} onSort={handleSort} selectedRowIds={selectedRowIds} setSelectedRowIds={setSelectedRowIds} /></TabsContent>
                <TabsContent value="unpaid"><InvoiceList invoices={filteredInvoices.unpaid} membersMap={membersMap} sortDescriptor={sortDescriptor} onSort={handleSort} selectedRowIds={selectedRowIds} setSelectedRowIds={setSelectedRowIds} /></TabsContent>
                <TabsContent value="paid"><InvoiceList invoices={filteredInvoices.paid} membersMap={membersMap} sortDescriptor={sortDescriptor} onSort={handleSort} selectedRowIds={selectedRowIds} setSelectedRowIds={setSelectedRowIds} /></TabsContent>
            </Tabs>
            )}
        </CardContent>
      </Card>
    </div>

    <Dialog open={isBuilderOpen} onOpenChange={setIsBuilderOpen}>
        <DialogContent className="max-w-4xl">
            <DialogHeader>
                <DialogTitle>{dialogMode === 'edit' ? 'Edit Invoice' : dialogMode === 'duplicate' ? 'Clone Invoice' : 'Create New Invoice'}</DialogTitle>
            </DialogHeader>
            <InvoiceBuilder members={members || []} products={products || []} onInvoiceCreated={() => setIsBuilderOpen(false)} invoiceToEdit={selectedInvoice} mode={dialogMode} />
        </DialogContent>
    </Dialog>

    {/* Mark Invoice as Paid Dialog (Pour Acquit) */}
    <Dialog open={isMarkAsPaidOpen} onOpenChange={setIsMarkAsPaidOpen}>
        <DialogContent>
            <DialogHeader>
                <DialogTitle>Mark Invoice as Paid / Règlement pour acquit</DialogTitle>
                <DialogDescription>
                    Record payment settlement for Invoice #{selectedInvoice?.id}. This will generate the &laquo;Pour Acquit&raquo; receipt mention and record the revenue transaction.
                </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-3">
                <div className="grid gap-2">
                    <Label>Date de règlement / Payment Date</Label>
                    <Input 
                        type="date" 
                        value={paymentDate} 
                        onChange={e => setPaymentDate(e.target.value)} 
                    />
                </div>
                <div className="grid gap-2">
                    <Label>Mode de règlement / Payment Method</Label>
                    <Select value={paymentMethod} onValueChange={(v: any) => setPaymentMethod(v)}>
                        <SelectTrigger><SelectValue/></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="Transfer">Virement bancaire (Bank Transfer)</SelectItem>
                            <SelectItem value="Check">Chèque bancaire (Bank Check)</SelectItem>
                            <SelectItem value="Cash">Espèces (Cash)</SelectItem>
                            <SelectItem value="Card">Carte bancaire (Card)</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
                <div className="grid gap-2">
                    <Label>Compte d&apos;encaissement / Payment To</Label>
                    <Select value={paymentAccount} onValueChange={(v: any) => setPaymentAccount(v)}>
                        <SelectTrigger><SelectValue/></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="Bank Account">Compte Bancaire (Bank Account)</SelectItem>
                            <SelectItem value="Cash Box">Caisse (Cash Box)</SelectItem>
                            <SelectItem value="Owner">Compte Courant Associé (Owner)</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
                <div className="grid gap-2">
                    <Label>Référence / N° Chèque ou Réf Virement (Optional)</Label>
                    <Input 
                        placeholder="ex. Chèque BNA #123456 ou Virement BIAT #98765" 
                        value={paymentReference} 
                        onChange={e => setPaymentReference(e.target.value)} 
                    />
                </div>
            </div>
            <DialogFooter>
                <Button variant="outline" onClick={() => setIsMarkAsPaidOpen(false)}>Cancel</Button>
                <Button onClick={processMarkAsPaid} className="bg-emerald-600 hover:bg-emerald-700 text-white">Confirm Payment</Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>

    {/* Mark Invoice as Not Paid (Confirmation Dialog) */}
    <Dialog open={isMarkAsUnpaidOpen} onOpenChange={setIsMarkAsUnpaidOpen}>
        <DialogContent>
            <DialogHeader>
                <DialogTitle>Mark Invoice as Not Paid / Annuler le règlement</DialogTitle>
                <DialogDescription>
                    Are you sure you want to mark Invoice #{selectedInvoice?.id} as Not Paid? 
                    This will revert its status to &laquo;Non payée&raquo; and remove the corresponding revenue transaction from your accounting ledger.
                </DialogDescription>
            </DialogHeader>
            <DialogFooter>
                <Button variant="outline" onClick={() => setIsMarkAsUnpaidOpen(false)}>Cancel</Button>
                <Button variant="destructive" onClick={processMarkAsUnpaid}>Confirm Unpaid</Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>

    {/* Edit Payment Details Dialog */}
    <Dialog open={isEditPaymentOpen} onOpenChange={setIsEditPaymentOpen}>
        <DialogContent>
            <DialogHeader>
                <DialogTitle>Edit Payment Details / Modifier le règlement</DialogTitle>
                <DialogDescription>
                    Update settlement date, mode, or reference for Invoice #{selectedInvoice?.id}.
                </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-3">
                <div className="grid gap-2">
                    <Label>Date de règlement / Payment Date</Label>
                    <Input 
                        type="date" 
                        value={paymentDate} 
                        onChange={e => setPaymentDate(e.target.value)} 
                    />
                </div>
                <div className="grid gap-2">
                    <Label>Mode de règlement / Payment Method</Label>
                    <Select value={paymentMethod} onValueChange={(v: any) => setPaymentMethod(v)}>
                        <SelectTrigger><SelectValue/></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="Transfer">Virement bancaire (Bank Transfer)</SelectItem>
                            <SelectItem value="Check">Chèque bancaire (Bank Check)</SelectItem>
                            <SelectItem value="Cash">Espèces (Cash)</SelectItem>
                            <SelectItem value="Card">Carte bancaire (Card)</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
                <div className="grid gap-2">
                    <Label>Compte d&apos;encaissement / Payment To</Label>
                    <Select value={paymentAccount} onValueChange={(v: any) => setPaymentAccount(v)}>
                        <SelectTrigger><SelectValue/></SelectTrigger>
                        <SelectContent>
                            <SelectItem value="Bank Account">Compte Bancaire (Bank Account)</SelectItem>
                            <SelectItem value="Cash Box">Caisse (Cash Box)</SelectItem>
                            <SelectItem value="Owner">Compte Courant Associé (Owner)</SelectItem>
                        </SelectContent>
                    </Select>
                </div>
                <div className="grid gap-2">
                    <Label>Référence / N° Chèque ou Réf Virement (Optional)</Label>
                    <Input 
                        placeholder="ex. Chèque BNA #123456 ou Virement BIAT #98765" 
                        value={paymentReference} 
                        onChange={e => setPaymentReference(e.target.value)} 
                    />
                </div>
            </div>
            <DialogFooter>
                <Button variant="outline" onClick={() => setIsEditPaymentOpen(false)}>Cancel</Button>
                <Button onClick={processEditPayment}>Save Changes</Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>

     <Dialog open={isPrintDialogOpen} onOpenChange={setIsPrintDialogOpen}>
        <DialogContent className="max-w-4xl">
            <DialogHeader><DialogTitle>Print Invoice</DialogTitle></DialogHeader>
             <div className='py-4 max-h-[70vh] overflow-y-auto'>
                <div id="invoice-to-print-single">
                    {selectedInvoice && (
                        <InvoiceDocument invoice={selectedInvoice} member={getInvoiceMember(selectedInvoice.customerId, selectedInvoice)} lang={printLanguage} />
                    )}
                </div>
            </div>
            <DialogFooter className='sm:justify-between'>
                <div className='flex gap-2'>
                    <Button variant={printLanguage === 'en' ? 'default' : 'outline'} onClick={() => setPrintLanguage('en')}>English</Button>
                    <Button variant={printLanguage === 'fr' ? 'default' : 'outline'} onClick={() => setPrintLanguage('fr')}>Français</Button>
                </div>
                <div className="flex gap-2">
                    <Button
                        variant="outline"
                        onClick={() => {
                            const inv = selectedInvoice;
                            setIsPrintDialogOpen(false);
                            if (inv) handleOpenDialog('duplicate', inv);
                        }}
                    >
                        <Copy className="mr-2 h-4 w-4" /> Clone Invoice
                    </Button>
                    <Button onClick={() => handlePrintFromDialog('invoice-to-print-single')}><Printer className="mr-2" /> Print</Button>
                </div>
            </DialogFooter>
        </DialogContent>
    </Dialog>

    {/* NEW: Retenue à la Source Print Dialog */}
    <Dialog open={isRSPrintDialogOpen} onOpenChange={setIsRSPrintDialogOpen}>
        <DialogContent className="max-w-4xl">
            <DialogHeader><DialogTitle>Print Retenue à la Source Certificate</DialogTitle></DialogHeader>
             <div className='py-4 max-h-[60vh] overflow-y-auto bg-slate-100 p-8'>
                <div id="rs-to-print" className="shadow-lg">
                    {selectedInvoice && (
                        <RSCertificate 
                            date={new Date().toISOString()}
                            payerName={getInvoiceMember(selectedInvoice.customerId, selectedInvoice).name}
                            payerAddress={getInvoiceMember(selectedInvoice.customerId, selectedInvoice).address || "________________"}
                            payerMatricule={getInvoiceMember(selectedInvoice.customerId, selectedInvoice).matriculeFiscale || "________________"}
                            
                            payeeName={APP_CONFIG.business.legalName}
                            payeeAddress={APP_CONFIG.business.address}
                            payeeMatricule={APP_CONFIG.business.taxId}
                            
                            invoiceNumber={selectedInvoice.id}
                            grossAmount={
                              selectedInvoice.pricesIncludeTax
                                ? selectedInvoice.total / (1 + (selectedInvoice.taxRate ?? 0.19))
                                : (selectedInvoice.subtotal - (selectedInvoice.discount || 0))
                            }
                            withholdingRate={selectedInvoice.rsRate || ((APP_CONFIG.tax.withholdingTaxRate || 0.015) * 100)}
                            withholdingAmount={selectedInvoice.rsAmount || 0}
                            netAmount={selectedInvoice.netToPay || selectedInvoice.total}
                            nature="Honoraires / Services"
                        />
                    )}
                </div>
            </div>
            <DialogFooter>
                <Button onClick={() => handlePrintFromDialog('rs-to-print')}><Printer className="mr-2" /> Print Certificate</Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>
    
    <Dialog open={isMultiPrintDialogOpen} onOpenChange={setIsMultiPrintDialogOpen}>
        <DialogContent className="max-w-4xl">
            <DialogHeader><DialogTitle>Print Selected Invoices</DialogTitle></DialogHeader>
             <div className='py-4 max-h-[70vh] overflow-y-auto'>
                <div id="invoices-to-print-multi">
                    {selectedInvoices.map((invoice, index) => (
                        <div key={invoice.id} className={index > 0 ? 'page-break' : ''}>
                            <InvoiceDocument invoice={invoice} member={getInvoiceMember(invoice.customerId, invoice)} lang={printLanguage} />
                        </div>
                    ))}
                </div>
            </div>
            <DialogFooter className='sm:justify-between'>
                 <div className='flex gap-2'>
                    <Button variant={printLanguage === 'en' ? 'default' : 'outline'} onClick={() => setPrintLanguage('en')}>English</Button>
                    <Button variant={printLanguage === 'fr' ? 'default' : 'outline'} onClick={() => setPrintLanguage('fr')}>Français</Button>
                </div>
                <Button onClick={() => handlePrintFromDialog('invoices-to-print-multi')}><Printer className="mr-2" /> Print All</Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>

    {/* Hidden element for PDF rendering */}
    {sendingInvoice && (
        <div style={{ position: 'absolute', left: '-9999px', top: '-9999px', width: '800px' }}>
            <div id="invoice-pdf-template" className="bg-white">
                <InvoiceDocument 
                    invoice={sendingInvoice} 
                    member={getInvoiceMember(sendingInvoice.customerId, sendingInvoice)} 
                    lang="fr" 
                />
            </div>
        </div>
    )}

    {/* DigiGo Qualified Electronic Signature Modal */}
    <DigiGoSignModal
        isOpen={isDigiGoModalOpen}
        onClose={() => {
            setIsDigiGoModalOpen(false);
            setInvoiceToSignDigiGo(null);
        }}
        invoice={invoiceToSignDigiGo}
        customer={invoiceToSignDigiGo ? getInvoiceMember(invoiceToSignDigiGo.customerId, invoiceToSignDigiGo) : null}
        onSignedSuccess={() => {
            setIsDigiGoModalOpen(false);
            setInvoiceToSignDigiGo(null);
        }}
    />
    </>
  );
}
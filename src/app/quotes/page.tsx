'use client';

import { useState, useMemo } from 'react';
import Link from 'next/link';
import PageHeader from '@/components/layout/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import {
  PlusCircle,
  FileText,
  Printer,
  Copy,
  CheckCircle,
  ArrowUpDown,
  Clock,
  XCircle,
  Search,
  CheckCircle2,
  FileCheck,
  AlertTriangle,
  ExternalLink,
  Send,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, orderBy, doc, deleteDoc, updateDoc } from 'firebase/firestore';
import type { Quote, Member, Product } from '@/lib/types';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { DropdownMenuItem } from '@/components/ui/dropdown-menu';
import { useToast } from '@/hooks/use-toast';
import { Input } from '@/components/ui/input';
import { DataTableRowActions } from '@/components/data-table-row-actions';
import { QuoteBuilder } from '@/components/quotes/quote-builder';
import { QuoteDocument } from '@/components/quotes/quote-document';
import { convertQuoteToInvoice, recycleQuoteNumber } from '@/lib/quote-helpers';
import { formatCurrency } from '@/lib/app-config';

type SortDescriptor = {
  column: 'id' | 'customerName' | 'status' | 'createdAt' | 'validUntil' | 'total';
  direction: 'asc' | 'desc';
};

const renderStatusBadge = (quote: Quote) => {
  const isExpired =
    quote.status === 'expired' ||
    (quote.status !== 'converted' &&
      quote.status !== 'accepted' &&
      quote.status !== 'rejected' &&
      quote.validUntil &&
      new Date(typeof quote.validUntil?.toDate === 'function' ? quote.validUntil.toDate() : quote.validUntil).getTime() <
        Date.now());

  if (quote.status === 'converted') {
    return (
      <Badge className="bg-purple-50 text-purple-700 border-purple-300 hover:bg-purple-100 font-semibold gap-1 px-2.5 py-0.5 shadow-2xs">
        <CheckCircle2 className="h-3 w-3 text-purple-600" />
        Converti en Facture
      </Badge>
    );
  }

  if (quote.status === 'accepted') {
    return (
      <Badge className="bg-emerald-50 text-emerald-700 border-emerald-300 hover:bg-emerald-100 font-semibold gap-1 px-2.5 py-0.5 shadow-2xs">
        <CheckCircle className="h-3 w-3 text-emerald-600" />
        Accepté (Bon pour accord)
      </Badge>
    );
  }

  if (quote.status === 'rejected') {
    return (
      <Badge className="bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100 font-semibold gap-1 px-2.5 py-0.5 shadow-2xs">
        <XCircle className="h-3 w-3 text-rose-600" />
        Refusé
      </Badge>
    );
  }

  if (isExpired) {
    return (
      <Badge className="bg-rose-50 text-rose-700 border-rose-300 hover:bg-rose-100 font-semibold gap-1 px-2.5 py-0.5 shadow-2xs">
        <AlertTriangle className="h-3 w-3 text-rose-600" />
        Expiré
      </Badge>
    );
  }

  if (quote.status === 'draft') {
    return (
      <Badge variant="outline" className="bg-slate-50 text-slate-600 border-slate-300 hover:bg-slate-100 font-medium px-2.5 py-0.5">
        Brouillon
      </Badge>
    );
  }

  return (
    <Badge className="bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100 font-semibold gap-1 px-2.5 py-0.5 shadow-2xs">
      <Clock className="h-3 w-3 text-amber-600" />
      En attente
    </Badge>
  );
};

export default function QuotesPage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();

  // State
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [isBuilderOpen, setIsBuilderOpen] = useState<boolean>(false);
  const [builderMode, setBuilderMode] = useState<'create' | 'edit' | 'duplicate'>('create');
  const [selectedQuote, setSelectedQuote] = useState<Quote | null>(null);

  // Preview & Print
  const [isPreviewOpen, setIsPreviewOpen] = useState<boolean>(false);
  const [printLang, setPrintLang] = useState<'fr' | 'en'>('fr');

  // Convert to Invoice Confirmation
  const [isConvertOpen, setIsConvertOpen] = useState<boolean>(false);
  const [quoteToConvert, setQuoteToConvert] = useState<Quote | null>(null);
  const [isConverting, setIsConverting] = useState<boolean>(false);

  // Sorting
  const [sortDescriptor, setSortDescriptor] = useState<SortDescriptor>({
    column: 'createdAt',
    direction: 'desc',
  });

  // Firestore Subscriptions (aligned with InvoicingPage)
  const quotesQuery = useMemoFirebase(
    () => (firestore && user ? query(collection(firestore, 'quotes'), orderBy('createdAt', 'desc')) : null),
    [firestore, user]
  );
  const membersQuery = useMemoFirebase(
    () => (firestore && user ? query(collection(firestore, 'members')) : null),
    [firestore, user]
  );
  const productsQuery = useMemoFirebase(
    () => (firestore && user ? query(collection(firestore, 'saleableItems'), orderBy('name', 'asc')) : null),
    [firestore, user]
  );

  const { data: quotes, isLoading: isLoadingQuotes } = useCollection<Quote>(quotesQuery);
  const { data: members, isLoading: isLoadingMembers } = useCollection<Member>(membersQuery);
  const { data: products, isLoading: isLoadingProducts } = useCollection<Product>(productsQuery);

  const membersMap = useMemo(() => new Map((members || []).map(m => [m.id, m])), [members]);

  const getQuoteMember = (customerId: string): Member => {
    const found = membersMap.get(customerId);
    if (found) return found;
    if (customerId === 'walk-in') {
      return {
        id: 'walk-in',
        name: 'Clients Divers (Ventes au Comptant)',
        email: '',
      };
    }
    return {
      id: customerId,
      name: 'Client Divers',
      email: '',
    };
  };

  const sortedQuotes = useMemo(() => {
    let list = quotes || [];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      list = list.filter(item => {
        const memberName = getQuoteMember(item.customerId).name.toLowerCase();
        const quoteId = (item.id || '').toLowerCase();
        const notes = (item.notes || '').toLowerCase();
        const itemDesc = (item.items || []).some(it => it.description.toLowerCase().includes(q));
        return memberName.includes(q) || quoteId.includes(q) || notes.includes(q) || itemDesc;
      });
    }

    return [...list].sort((a, b) => {
      const { column, direction } = sortDescriptor;
      let aVal: any;
      let bVal: any;

      if (column === 'customerName') {
        aVal = getQuoteMember(a.customerId).name;
        bVal = getQuoteMember(b.customerId).name;
      } else if (column === 'createdAt' || column === 'validUntil') {
        const getMs = (val: any) => {
          if (!val) return 0;
          if (typeof val.toDate === 'function') return val.toDate().getTime();
          return new Date(val).getTime();
        };
        aVal = getMs(a[column]);
        bVal = getMs(b[column]);
      } else {
        aVal = a[column];
        bVal = b[column];
      }

      if (aVal < bVal) return direction === 'asc' ? -1 : 1;
      if (aVal > bVal) return direction === 'asc' ? 1 : -1;
      return 0;
    });
  }, [quotes, searchQuery, sortDescriptor, membersMap]);

  const filteredQuotes = useMemo(
    () => ({
      all: sortedQuotes,
      pending: sortedQuotes.filter(q => q.status === 'draft' || q.status === 'sent'),
      accepted: sortedQuotes.filter(q => q.status === 'accepted'),
      converted: sortedQuotes.filter(q => q.status === 'converted'),
      rejected: sortedQuotes.filter(q => q.status === 'rejected' || q.status === 'expired'),
    }),
    [sortedQuotes]
  );

  const handleSort = (column: SortDescriptor['column']) => {
    setSortDescriptor(prev => ({
      column,
      direction: prev.column === column && prev.direction === 'asc' ? 'desc' : 'asc',
    }));
  };

  const handleOpenDialog = (mode: 'create' | 'edit' | 'duplicate', quote?: Quote) => {
    setBuilderMode(mode);
    setSelectedQuote(quote || null);
    setIsBuilderOpen(true);
  };

  const handleConfirmConvert = async () => {
    if (!firestore || !quoteToConvert) return;
    setIsConverting(true);

    try {
      const generatedInvoiceId = await convertQuoteToInvoice(quoteToConvert, firestore, {
        invoiceStatus: 'sent',
      });

      toast({
        title: 'Devis converti en facture !',
        description: `La facture fiscale N° ${generatedInvoiceId} a été générée dans le registre des ventes.`,
      });

      setIsConvertOpen(false);
      setQuoteToConvert(null);
    } catch (error: any) {
      console.error('Error converting quote:', error);
      toast({
        variant: 'destructive',
        title: 'Erreur lors de la conversion',
        description: error.message || 'Impossible de convertir le devis.',
      });
    } finally {
      setIsConverting(false);
    }
  };

  const handleUpdateStatus = async (quote: Quote, newStatus: Quote['status']) => {
    if (!firestore) return;
    try {
      await updateDoc(doc(firestore, 'quotes', quote.id), { status: newStatus });
      toast({ title: 'Statut mis à jour', description: `Le devis N° ${quote.id} est maintenant ${newStatus}.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Erreur', description: err.message });
    }
  };

  const handleDeleteQuote = async (quote: Quote) => {
    if (!firestore) return;
    if (quote.status === 'converted') {
      toast({
        variant: 'destructive',
        title: 'Action impossible',
        description: 'Un devis déjà converti en facture ne peut pas être supprimé.',
      });
      return;
    }
    try {
      await deleteDoc(doc(firestore, 'quotes', quote.id));
      if (quote.status === 'draft') {
        await recycleQuoteNumber(quote.id);
      }
      toast({ title: 'Devis supprimé', description: `Le devis N° ${quote.id} a été supprimé.` });
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Erreur', description: err.message });
    }
  };

  const handlePrintFromDialog = (printElementId: string) => {
    const printContent = document.getElementById(printElementId);
    if (printContent) {
      const printWindow = window.open('', '', 'height=800,width=800');
      printWindow?.document.write('<html><head><title>Print Devis</title>');
      const styles = Array.from(document.styleSheets)
        .map(styleSheet => {
          try {
            return Array.from(styleSheet.cssRules)
              .map(rule => rule.cssText)
              .join('');
          } catch {
            return '';
          }
        })
        .join('');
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
      setTimeout(() => {
        printWindow?.focus();
        printWindow?.print();
        printWindow?.close();
      }, 250);
    }
  };

  const formatDisplayDate = (val: any) => {
    if (!val) return '—';
    try {
      const d = typeof val?.toDate === 'function' ? val.toDate() : new Date(val);
      return d.toLocaleDateString();
    } catch {
      return '—';
    }
  };

  const QuoteList = ({ items }: { items: Quote[] }) => {
    if (!items || items.length === 0) {
      return <p className="text-muted-foreground text-center py-8">No quotes found.</p>;
    }

    const SortableHeader = ({
      column,
      children,
      className,
    }: {
      column: SortDescriptor['column'];
      children: React.ReactNode;
      className?: string;
    }) => (
      <TableHead className={className}>
        <Button variant="ghost" onClick={() => handleSort(column)} className="px-2">
          {children}
          <ArrowUpDown
            className={cn(
              'ml-2 h-4 w-4',
              sortDescriptor.column === column ? 'opacity-100' : 'opacity-30'
            )}
          />
        </Button>
      </TableHead>
    );

    return (
      <Table>
        <TableHeader>
          <TableRow>
            <SortableHeader column="id">Devis #</SortableHeader>
            <SortableHeader column="customerName">Customer</SortableHeader>
            <SortableHeader column="status">Status</SortableHeader>
            <SortableHeader column="createdAt">Date</SortableHeader>
            <SortableHeader column="validUntil">Valid Until</SortableHeader>
            <SortableHeader column="total" className="text-right">Total</SortableHeader>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map(quote => {
            const member = getQuoteMember(quote.customerId);
            const isConverted = quote.status === 'converted';

            return (
              <TableRow key={quote.id}>
                <TableCell className="font-medium">
                  <div>#{quote.id}</div>
                  {isConverted && quote.convertedInvoiceId && (
                    <div className="mt-0.5">
                      <Link href="/invoicing">
                        <Badge
                          variant="outline"
                          className="text-[10px] bg-purple-50 text-purple-700 border-purple-200 py-0 px-1.5 inline-flex items-center gap-1 font-mono font-medium hover:bg-purple-100"
                        >
                          <ExternalLink className="h-2.5 w-2.5" /> Facture: {quote.convertedInvoiceId}
                        </Badge>
                      </Link>
                    </div>
                  )}
                </TableCell>
                <TableCell>
                  <div className="font-medium">{member.name}</div>
                  {member.matriculeFiscale && (
                    <div className="text-xs text-muted-foreground font-mono">
                      MF: {member.matriculeFiscale}
                    </div>
                  )}
                </TableCell>
                <TableCell>{renderStatusBadge(quote)}</TableCell>
                <TableCell>{formatDisplayDate(quote.createdAt)}</TableCell>
                <TableCell>{formatDisplayDate(quote.validUntil)}</TableCell>
                <TableCell className="text-right font-bold">
                  {formatCurrency(quote.netToPay ?? quote.total ?? 0)}
                  {quote.applyRS && <span className="text-xs text-primary block">Net of RS</span>}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50"
                      title="Clone Devis"
                      onClick={() => handleOpenDialog('duplicate', quote)}
                    >
                      <Copy className="h-4 w-4" />
                    </Button>
                    <DataTableRowActions
                      onEdit={!isConverted ? () => handleOpenDialog('edit', quote) : null}
                      onDelete={!isConverted ? () => handleDeleteQuote(quote) : null}
                      deleteLabel="Delete Devis"
                      deleteDescription={`Are you sure you want to permanently delete Devis #${quote.id}?`}
                      extraActions={
                        <>
                          {!isConverted && (
                            <DropdownMenuItem
                              onSelect={() => {
                                setQuoteToConvert(quote);
                                setIsConvertOpen(true);
                              }}
                            >
                              <FileCheck className="mr-2 h-4 w-4 text-purple-600" />
                              Convert to Invoice (Facturer)
                            </DropdownMenuItem>
                          )}
                          <DropdownMenuItem
                            onSelect={() => {
                              setSelectedQuote(quote);
                              setIsPreviewOpen(true);
                            }}
                          >
                            <Printer className="mr-2 h-4 w-4" />
                            Print Devis
                          </DropdownMenuItem>
                          <DropdownMenuItem onSelect={() => handleOpenDialog('duplicate', quote)}>
                            <Copy className="mr-2 h-4 w-4" />
                            Clone Devis
                          </DropdownMenuItem>
                          {!isConverted && quote.status !== 'accepted' && (
                            <DropdownMenuItem onSelect={() => handleUpdateStatus(quote, 'accepted')}>
                              <CheckCircle className="mr-2 h-4 w-4 text-emerald-600" />
                              Mark as Accepted
                            </DropdownMenuItem>
                          )}
                          {!isConverted && quote.status !== 'sent' && (
                            <DropdownMenuItem onSelect={() => handleUpdateStatus(quote, 'sent')}>
                              <Send className="mr-2 h-4 w-4 text-amber-600" />
                              Mark as Sent
                            </DropdownMenuItem>
                          )}
                          {!isConverted && quote.status !== 'rejected' && (
                            <DropdownMenuItem onSelect={() => handleUpdateStatus(quote, 'rejected')}>
                              <XCircle className="mr-2 h-4 w-4 text-rose-600" />
                              Mark as Rejected
                            </DropdownMenuItem>
                          )}
                        </>
                      }
                    />
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    );
  };

  const isLoading = isLoadingQuotes || isLoadingMembers || isLoadingProducts;

  return (
    <>
      <div className="flex flex-col gap-4">
        <PageHeader title="Devis (Quotes)">
          <div className="flex items-center gap-2">
            <Button asChild variant="outline" className="gap-1.5">
              <Link href="/invoicing">
                <FileText className="h-4 w-4 text-primary" /> Invoices (Factures)
              </Link>
            </Button>
            <Button onClick={() => handleOpenDialog('create')}>
              <PlusCircle className="mr-2 h-4 w-4" /> Create Devis
            </Button>
          </div>
        </PageHeader>

        <Card>
          <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div>
              <CardTitle>All Quotes (Devis)</CardTitle>
              <CardDescription>
                Create proposals and convert approved quotes into official invoices with one click.
              </CardDescription>
            </div>
            <div className="relative w-full md:w-72">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search customer or Devis #..."
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                className="pl-9 h-9 text-sm"
              />
            </div>
          </CardHeader>
          <CardContent>
            {isLoading ? (
              <p className="py-8 text-center text-muted-foreground">Loading quotes...</p>
            ) : (
              <Tabs defaultValue="all">
                <TabsList>
                  <TabsTrigger value="all">All ({filteredQuotes.all.length})</TabsTrigger>
                  <TabsTrigger value="pending">En attente ({filteredQuotes.pending.length})</TabsTrigger>
                  <TabsTrigger value="accepted">Acceptés ({filteredQuotes.accepted.length})</TabsTrigger>
                  <TabsTrigger value="converted">Convertis ({filteredQuotes.converted.length})</TabsTrigger>
                  <TabsTrigger value="rejected">Refusés / Expirés ({filteredQuotes.rejected.length})</TabsTrigger>
                </TabsList>
                <TabsContent value="all">
                  <QuoteList items={filteredQuotes.all} />
                </TabsContent>
                <TabsContent value="pending">
                  <QuoteList items={filteredQuotes.pending} />
                </TabsContent>
                <TabsContent value="accepted">
                  <QuoteList items={filteredQuotes.accepted} />
                </TabsContent>
                <TabsContent value="converted">
                  <QuoteList items={filteredQuotes.converted} />
                </TabsContent>
                <TabsContent value="rejected">
                  <QuoteList items={filteredQuotes.rejected} />
                </TabsContent>
              </Tabs>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Quote Builder Modal (Matches InvoicingPage) */}
      <Dialog open={isBuilderOpen} onOpenChange={setIsBuilderOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>
              {builderMode === 'edit'
                ? 'Edit Devis'
                : builderMode === 'duplicate'
                ? 'Clone Devis'
                : 'Create New Devis'}
            </DialogTitle>
          </DialogHeader>
          <QuoteBuilder
            members={members || []}
            products={products || []}
            quoteToEdit={selectedQuote}
            mode={builderMode}
            onQuoteCreated={() => {
              setIsBuilderOpen(false);
              setSelectedQuote(null);
            }}
          />
        </DialogContent>
      </Dialog>

      {/* Preview & Print Modal (Matches InvoicingPage) */}
      <Dialog open={isPreviewOpen} onOpenChange={setIsPreviewOpen}>
        <DialogContent className="max-w-4xl">
          <DialogHeader>
            <DialogTitle>Print Devis</DialogTitle>
          </DialogHeader>
          <div className="py-4 max-h-[70vh] overflow-y-auto">
            <div id="quote-to-print-single">
              {selectedQuote && (
                <QuoteDocument
                  quote={selectedQuote}
                  member={getQuoteMember(selectedQuote.customerId)}
                  lang={printLang}
                />
              )}
            </div>
          </div>
          <DialogFooter className="sm:justify-between">
            <div className="flex gap-2">
              <Button
                variant={printLang === 'en' ? 'default' : 'outline'}
                onClick={() => setPrintLang('en')}
              >
                English
              </Button>
              <Button
                variant={printLang === 'fr' ? 'default' : 'outline'}
                onClick={() => setPrintLang('fr')}
              >
                Français
              </Button>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => {
                  const q = selectedQuote;
                  setIsPreviewOpen(false);
                  if (q) handleOpenDialog('duplicate', q);
                }}
              >
                <Copy className="mr-2 h-4 w-4" /> Clone Devis
              </Button>
              <Button onClick={() => handlePrintFromDialog('quote-to-print-single')}>
                <Printer className="mr-2 h-4 w-4" /> Print
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Convert to Invoice Confirmation Modal */}
      <Dialog open={isConvertOpen} onOpenChange={setIsConvertOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-purple-700">
              <FileCheck className="h-5 w-5" /> Convertir en Facture Officielle
            </DialogTitle>
            <DialogDescription>
              Vous êtes sur le point de convertir le devis <strong>{quoteToConvert?.id}</strong> en facture officielle.
            </DialogDescription>
          </DialogHeader>

          {quoteToConvert && (
            <div className="space-y-4 py-2 text-sm">
              <div className="p-3 rounded-lg bg-slate-50 border space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Client :</span>
                  <span className="font-semibold">
                    {getQuoteMember(quoteToConvert.customerId).name}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Articles :</span>
                  <span className="font-semibold">{quoteToConvert.items.length} ligne(s)</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Total TTC :</span>
                  <span className="font-mono font-bold">
                    {formatCurrency(quoteToConvert.total)}
                  </span>
                </div>
                <div className="flex justify-between border-t pt-2">
                  <span className="font-semibold">Net à Payer :</span>
                  <span className="font-mono font-extrabold text-primary text-sm">
                    {formatCurrency(quoteToConvert.netToPay ?? quoteToConvert.total)}
                  </span>
                </div>
              </div>

              <div className="p-3 rounded-lg bg-purple-50 border border-purple-200 text-xs text-purple-900 leading-relaxed">
                <strong>Réglementation fiscale :</strong> Cette action allouera le prochain numéro séquentiel de facture dans votre registre des ventes. Le devis restera archivé avec le statut <strong>Converti</strong>.
              </div>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsConvertOpen(false)} disabled={isConverting}>
              Annuler
            </Button>
            <Button
              onClick={handleConfirmConvert}
              disabled={isConverting}
              className="bg-purple-600 hover:bg-purple-700 text-white gap-2"
            >
              {isConverting ? 'Attribution du numéro...' : 'Confirmer la Conversion'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

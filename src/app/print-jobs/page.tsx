'use client';

import { useState } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useCollection, useFirestore, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, doc, updateDoc } from 'firebase/firestore';
import { getStorage, ref, deleteObject } from 'firebase/storage';
import { PrintJob } from '@/lib/types';
import { format } from 'date-fns';
import { Printer, Download, CheckCircle, XCircle, Loader2, FileText } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';

export default function PrintJobsPage() {
    const firestore = useFirestore();
    const { toast } = useToast();
    
    const printQuery = useMemoFirebase(() => firestore ? query(collection(firestore, 'printJobs'), orderBy('createdAt', 'desc')) : null, [firestore]);
    const { data: printJobs, isLoading } = useCollection<PrintJob>(printQuery);

    const [selectedJob, setSelectedJob] = useState<PrintJob | null>(null);
    const [pageCount, setPageCount] = useState<string>('');
    const [isSubmitting, setIsSubmitting] = useState(false);

    const deleteFileFromStorage = async (fileUrl: string) => {
        try {
            const storage = getStorage();
            // Firebase SDK supports passing the full download URL directly to ref()
            const fileRef = ref(storage, fileUrl); 
            await deleteObject(fileRef);
            console.log("File deleted from storage to save space.");
        } catch (error) {
            console.error("Storage cleanup error (file may already be deleted):", error);
        }
    };

    const handleMarkPrinted = async () => {
        if (!firestore || !selectedJob) return;
        setIsSubmitting(true);
        try {
            // 1. Delete file from storage to save space
            await deleteFileFromStorage(selectedJob.fileUrl);

            // 2. Update Firestore record
            await updateDoc(doc(firestore, 'printJobs', selectedJob.id), {
                status: 'printed',
                pageCount: parseInt(pageCount) || 0
            });
            
            toast({ title: 'Success', description: 'Job marked as printed and file deleted.' });
            setSelectedJob(null);
            setPageCount('');
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleCancelJob = async (job: PrintJob) => {
        if (!firestore || !confirm("Cancel this print job and delete the file?")) return;
        try {
            await deleteFileFromStorage(job.fileUrl);
            await updateDoc(doc(firestore, 'printJobs', job.id), { status: 'cancelled' });
            toast({ title: 'Cancelled', description: 'Print job cancelled.' });
        } catch (error: any) {
            toast({ variant: 'destructive', title: 'Error', description: error.message });
        }
    };

    const parseDate = (timestamp: any) => {
        if (!timestamp) return 'N/A';
        if (typeof timestamp.toDate === 'function') return format(timestamp.toDate(), 'MMM d, yyyy HH:mm');
        try { return format(new Date(timestamp), 'MMM d, yyyy HH:mm'); } catch { return 'Invalid Date'; }
    };

    return (
        <div className="flex flex-col gap-4">
            <PageHeader title="Print Hub">
                <Button variant="outline" onClick={() => window.open('/portal', '_blank')}><Printer className="w-4 h-4 mr-2"/> Client Upload Portal</Button>
            </PageHeader>

            {/* Dialog to complete the job and enter page counts */}
            <Dialog open={!!selectedJob} onOpenChange={(o) => !o && setSelectedJob(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Complete Print Job</DialogTitle>
                        <DialogDescription>Enter the final number of pages printed. The file will be permanently deleted from the cloud to save space.</DialogDescription>
                    </DialogHeader>
                    <div className="space-y-4 py-4">
                        <div className="bg-slate-50 p-3 rounded border">
                            <p className="text-sm font-semibold text-slate-800">{selectedJob?.memberName}</p>
                            <p className="text-xs text-slate-500">{selectedJob?.fileName}</p>
                        </div>
                        <div className="space-y-2">
                            <Label>Total Pages Printed</Label>
                            <Input type="number" placeholder="e.g. 12" value={pageCount} onChange={(e) => setPageCount(e.target.value)} />
                        </div>
                        <Button className="w-full font-bold" onClick={handleMarkPrinted} disabled={isSubmitting || !pageCount}>
                            {isSubmitting ? <Loader2 className="w-4 h-4 mr-2 animate-spin"/> : <CheckCircle className="w-4 h-4 mr-2"/>} Save & Delete File
                        </Button>
                    </div>
                </DialogContent>
            </Dialog>

            <Card>
                <CardHeader>
                    <CardTitle>Print Queue</CardTitle>
                    <CardDescription>Manage incoming document print requests.</CardDescription>
                </CardHeader>
                <CardContent>
                    <Table>
                        <TableHeader>
                            <TableRow>
                                <TableHead>Date</TableHead>
                                <TableHead>Member</TableHead>
                                <TableHead>File / Notes</TableHead>
                                <TableHead>Pages</TableHead>
                                <TableHead>Status</TableHead>
                                <TableHead className="text-right">Actions</TableHead>
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {isLoading && <TableRow><TableCell colSpan={6} className="text-center py-8"><Loader2 className="w-6 h-6 animate-spin mx-auto text-slate-400"/></TableCell></TableRow>}
                            {!isLoading && printJobs?.length === 0 && <TableRow><TableCell colSpan={6} className="text-center py-12 text-slate-500 font-medium">No print jobs in the system.</TableCell></TableRow>}
                            
                            {printJobs?.map(job => (
                                <TableRow key={job.id} className={job.status === 'pending' ? 'bg-blue-50/30' : ''}>
                                    <TableCell className="font-medium text-slate-600">{parseDate(job.createdAt)}</TableCell>
                                    <TableCell className="font-bold text-slate-800">{job.memberName}</TableCell>
                                    <TableCell>
                                        <div className="flex flex-col gap-1">
                                            <div className="flex items-center text-sm font-semibold text-primary">
                                                <FileText className="w-4 h-4 mr-1.5 shrink-0"/> 
                                                <span className="truncate max-w-[200px]" title={job.fileName}>{job.fileName}</span>
                                            </div>
                                            {job.notes && <span className="text-xs text-slate-500 font-medium bg-slate-100 px-2 py-0.5 rounded-md w-fit">Note: {job.notes}</span>}
                                        </div>
                                    </TableCell>
                                    <TableCell className="font-bold text-slate-700">{job.pageCount ? `${job.pageCount} pgs` : '—'}</TableCell>
                                    <TableCell>
                                        <Badge variant={job.status === 'printed' ? 'default' : job.status === 'cancelled' ? 'destructive' : 'secondary'} className={job.status === 'printed' ? 'bg-green-500' : job.status === 'pending' ? 'bg-blue-500 text-white' : ''}>
                                            {job.status.toUpperCase()}
                                        </Badge>
                                    </TableCell>
                                    <TableCell className="text-right flex justify-end gap-2">
                                        {job.status === 'pending' && (
                                            <>
                                                {/* Open file in new tab to download/print */}
                                                <Button size="icon" variant="outline" onClick={() => window.open(job.fileUrl, '_blank')} title="Download File">
                                                    <Download className="w-4 h-4 text-blue-600" />
                                                </Button>
                                                {/* Mark Complete */}
                                                <Button size="icon" className="bg-green-600 hover:bg-green-700 shadow-sm" onClick={() => setSelectedJob(job)} title="Mark as Printed">
                                                    <CheckCircle className="w-4 h-4" />
                                                </Button>
                                                {/* Cancel / Trash */}
                                                <Button size="icon" variant="outline" className="text-red-500 hover:bg-red-50 hover:text-red-700" onClick={() => handleCancelJob(job)} title="Cancel & Delete">
                                                    <XCircle className="w-4 h-4" />
                                                </Button>
                                            </>
                                        )}
                                    </TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                </CardContent>
            </Card>
        </div>
    )
}
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import {
  Monitor,
  Download,
  CheckCircle2,
  Printer,
  RefreshCw,
  Copy,
  Check,
  Terminal,
  Sparkles,
  Database,
  AlertCircle,
  Lock,
  Upload,
  Trash2,
  FolderLock,
  FileArchive,
  Loader2,
} from 'lucide-react';

interface StorageDownloadFile {
  name: string;
  path: string;
  sizeBytes: number;
  contentType: string;
  updatedAt: string | null;
  metadata?: Record<string, string>;
}

interface LinuxPosManifest {
  version?: string;
  commitSha?: string;
  builtAt?: string;
  fileName?: string;
  sizeBytes?: number;
  sha256?: string;
  uploadedBy?: string;
}

interface AdminDownloadsResponse {
  success: boolean;
  bucket?: string;
  folder?: string;
  files?: StorageDownloadFile[];
  linuxManifest?: LinuxPosManifest | null;
  error?: string;
}

const ARCHIVE_FILENAME = 'english-center-pos-linux-x86_64.tar.gz';

function formatBytes(bytes?: number): string | null {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return null;
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatTimestamp(iso?: string | null): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleString();
}

export function LinuxPosDownloadSettings({ id }: { id?: string }) {
  const { user } = useUser();
  const { toast } = useToast();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [bucketName, setBucketName] = useState<string>('');
  const [files, setFiles] = useState<StorageDownloadFile[]>([]);
  const [manifest, setManifest] = useState<LinuxPosManifest | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [saveAsLinuxPos, setSaveAsLinuxPos] = useState<boolean>(false);
  const [activeFileAction, setActiveFileAction] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState<boolean>(false);

  const loadFolder = useCallback(async () => {
    if (!user) {
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setLoadError(null);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch('/api/admin/downloads', {
        headers: { Authorization: `Bearer ${idToken}` },
        cache: 'no-store',
      });
      const data = (await res.json()) as AdminDownloadsResponse;
      if (!res.ok || !data.success) {
        setLoadError(data.error || 'Could not load admin downloads folder.');
        setFiles([]);
        setManifest(null);
      } else {
        setBucketName(data.bucket || '');
        setFiles(Array.isArray(data.files) ? data.files : []);
        setManifest(data.linuxManifest || null);
      }
    } catch {
      setLoadError('Network error reading Firebase Storage downloads/ folder.');
    } finally {
      setIsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    loadFolder();
  }, [loadFolder]);

  const linuxFile = files.find((f) => f.name === ARCHIVE_FILENAME);
  const linuxSizeLabel = formatBytes(linuxFile?.sizeBytes || manifest?.sizeBytes);
  const linuxBuiltLabel = formatTimestamp(manifest?.builtAt || linuxFile?.updatedAt);
  const isLinuxAvailable = Boolean(linuxFile);

  const downloadStoredFile = async (fileName: string) => {
    if (!user) return;
    setActiveFileAction(`download:${fileName}`);
    try {
      const idToken = await user.getIdToken();
      const urlRes = await fetch(
        `/api/admin/downloads?file=${encodeURIComponent(fileName)}&mode=url&ttl=5`,
        {
          headers: { Authorization: `Bearer ${idToken}` },
          cache: 'no-store',
        },
      );
      const urlData = await urlRes.json();
      if (urlRes.ok && urlData.url) {
        const a = document.createElement('a');
        a.href = urlData.url;
        a.download = fileName;
        a.rel = 'noopener noreferrer';
        document.body.appendChild(a);
        a.click();
        a.remove();
        return;
      }

      // Fallback: stream binary through authenticated API route
      const streamRes = await fetch(
        `/api/admin/downloads?file=${encodeURIComponent(fileName)}`,
        {
          headers: { Authorization: `Bearer ${idToken}` },
          cache: 'no-store',
        },
      );
      if (!streamRes.ok) {
        const errJson = await streamRes.json().catch(() => ({}));
        throw new Error(errJson.error || 'Download failed.');
      }
      const blob = await streamRes.blob();
      const objectUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objectUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objectUrl), 10_000);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Download failed',
        description: err?.message || 'Unable to download file from admin storage.',
      });
    } finally {
      setActiveFileAction(null);
    }
  };

  const handleCopyOneLiner = async () => {
    if (!user || !isLinuxAvailable) return;
    setActiveFileAction('copy:linux');
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(
        `/api/admin/downloads?file=${encodeURIComponent(ARCHIVE_FILENAME)}&mode=url&ttl=15`,
        {
          headers: { Authorization: `Bearer ${idToken}` },
          cache: 'no-store',
        },
      );
      const data = await res.json();
      if (!res.ok || !data.url) {
        throw new Error(
          data.fallbackStream
            ? 'Signed URLs require service-account private key credentials; download the .tar.gz directly instead.'
            : data.error || 'Could not generate temporary 15-minute signed link.',
        );
      }

      const downloadUrl =
        typeof data.url === 'string' && data.url.startsWith('/') && typeof window !== 'undefined'
          ? `${window.location.origin}${data.url}`
          : data.url;
      const cmd = `mkdir -p /tmp/english-center-pos-install && (if command -v curl >/dev/null 2>&1; then curl -fsSL "${downloadUrl}"; else wget -qO- "${downloadUrl}"; fi) | tar -xz -C /tmp/english-center-pos-install && /tmp/english-center-pos-install/install-prebuilt.sh && rm -rf /tmp/english-center-pos-install`;
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(true);
      toast({
        title: 'Copied 1-line installer command',
        description: 'Includes a private 15-minute signed link to your Firebase Storage file.',
      });
      setTimeout(() => setCopiedCmd(false), 2500);
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Could not copy installer command',
        description: err?.message || 'Failed creating signed URL.',
      });
    } finally {
      setActiveFileAction(null);
    }
  };

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !user) return;

    const shouldUseLinuxName = saveAsLinuxPos || file.name === ARCHIVE_FILENAME;

    setIsUploading(true);
    try {
      const idToken = await user.getIdToken();
      const formData = new FormData();
      formData.append('file', file);
      formData.append('saveAsLinuxPos', shouldUseLinuxName ? 'true' : 'false');

      const res = await fetch('/api/admin/downloads', {
        method: 'POST',
        headers: { Authorization: `Bearer ${idToken}` },
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Upload failed.');
      }

      toast({
        title: 'Uploaded to Firebase Storage',
        description: `Saved to downloads/${data.file?.name || file.name}.`,
      });
      await loadFolder();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Upload failed',
        description: err?.message || 'Unable to upload file.',
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteFile = async (fileName: string) => {
    if (!user) return;
    setActiveFileAction(`delete:${fileName}`);
    try {
      const idToken = await user.getIdToken();
      const res = await fetch(
        `/api/admin/downloads?file=${encodeURIComponent(fileName)}`,
        {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${idToken}` },
        },
      );
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.error || 'Delete failed.');
      }
      toast({
        title: 'Deleted from downloads/',
        description: `${fileName} has been removed from Firebase Storage.`,
      });
      await loadFolder();
    } catch (err: any) {
      toast({
        variant: 'destructive',
        title: 'Delete failed',
        description: err?.message || 'Could not delete file.',
      });
    } finally {
      setActiveFileAction(null);
    }
  };

  const bucketLabel = bucketName ? `gs://${bucketName}/downloads/` : 'downloads/';

  return (
    <Card
      id={id}
      className="border-indigo-500/30 bg-gradient-to-br from-slate-900/90 via-slate-900/60 to-slate-950 shadow-xl overflow-hidden"
    >
      <CardHeader className="border-b border-border/40 pb-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400">
              <Monitor className="h-6 w-6" />
            </div>
            <div>
              <CardTitle className="text-xl flex flex-wrap items-center gap-2">
                Linux Offline POS & Admin Downloads
                {isLinuxAvailable ? (
                  <Badge
                    variant="outline"
                    className="bg-indigo-500/10 text-indigo-300 border-indigo-500/30 font-mono text-xs"
                  >
                    v{manifest?.version || '0.1.0'}
                    {manifest?.commitSha ? ` · ${manifest.commitSha}` : ''}
                    {linuxSizeLabel ? ` · ${linuxSizeLabel}` : ''}
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="bg-amber-500/10 text-amber-300 border-amber-500/30 font-mono text-xs"
                  >
                    {isLoading ? 'Checking storage...' : 'No Linux File Yet'}
                  </Badge>
                )}
              </CardTitle>
              <CardDescription className="mt-1">
                Private Firebase Storage <code className="font-mono text-xs">downloads/</code> folder restricted strictly to admins, housing the Linux Mint Cashbox POS installer and admin release binaries.
              </CardDescription>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="secondary" className="gap-1.5 bg-emerald-950/60 text-emerald-300 border border-emerald-700/40 font-mono text-xs">
              <Lock className="h-3 w-3" /> Admin-Only Storage · {bucketLabel}
            </Badge>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={loadFolder}
              disabled={isLoading}
              title="Refresh downloads folder"
              className="text-slate-300 hover:bg-slate-800"
            >
              <RefreshCw className={`h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="pt-6 space-y-6">
        {loadError && (
          <Alert className="bg-red-950/40 border-red-500/30 text-red-200">
            <AlertCircle className="h-4 w-4 text-red-400" />
            <AlertTitle className="text-red-100">Admin Storage Unavailable</AlertTitle>
            <AlertDescription className="text-xs text-red-200/90 mt-1">
              {loadError}
            </AlertDescription>
          </Alert>
        )}

        {!isLoading && !loadError && !isLinuxAvailable && (
          <Alert className="bg-amber-950/40 border-amber-500/30 text-amber-200">
            <AlertCircle className="h-4 w-4 text-amber-400" />
            <AlertTitle className="text-amber-100">No Linux Archive in downloads/ Yet</AlertTitle>
            <AlertDescription className="text-xs text-amber-200/90 mt-1">
              Upload <code className="font-mono">{ARCHIVE_FILENAME}</code> manually below, or push/trigger the Linux CI build to populate this admin folder automatically.
            </AlertDescription>
          </Alert>
        )}

        {/* Primary Linux POS Download & 1-Line Signed Installer Actions */}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            size="lg"
            disabled={!isLinuxAvailable || activeFileAction === `download:${ARCHIVE_FILENAME}`}
            onClick={() => downloadStoredFile(ARCHIVE_FILENAME)}
            className="bg-indigo-600 hover:bg-indigo-500 text-white font-semibold gap-2 shadow-lg shadow-indigo-950/30"
          >
            {activeFileAction === `download:${ARCHIVE_FILENAME}` ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Download className="h-5 w-5" />
            )}
            Download Linux POS (.tar.gz)
          </Button>

          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={handleCopyOneLiner}
            disabled={!isLinuxAvailable || activeFileAction === 'copy:linux'}
            className="border-slate-700 hover:bg-slate-800 text-slate-200 gap-2"
          >
            {copiedCmd ? (
              <Check className="h-4 w-4 text-emerald-400" />
            ) : activeFileAction === 'copy:linux' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Terminal className="h-4 w-4" />
            )}
            {copiedCmd
              ? 'Copied 15-min Signed Installer'
              : 'Copy 1-Line Linux Mint Installer (15-min signed link)'}
          </Button>

          {linuxBuiltLabel && (
            <span className="text-xs text-slate-400">
              Updated {linuxBuiltLabel}
            </span>
          )}
        </div>

        {/* Admin Firebase Storage downloads/ Manager */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/75 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-800/80 pb-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 uppercase tracking-wider">
                <FolderLock className="h-4 w-4 text-indigo-400" />
                Firebase Storage Folder: <code className="font-mono lowercase text-indigo-300">{bucketLabel}</code>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Stored privately in Firebase Storage (up to 30 MB per upload). Only signed-in admins can list, upload, sign, download, or delete files here.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="save-as-linux-pos"
                  checked={saveAsLinuxPos}
                  onCheckedChange={(checked) => setSaveAsLinuxPos(checked === true)}
                />
                <Label htmlFor="save-as-linux-pos" className="text-xs text-slate-300 cursor-pointer">
                  Save as <code className="font-mono text-indigo-300">{ARCHIVE_FILENAME}</code>
                </Label>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                onChange={handleFileSelected}
                className="hidden"
              />
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={isUploading || !user}
                onClick={() => fileInputRef.current?.click()}
                className="gap-2 bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-200 border border-indigo-500/30"
              >
                {isUploading ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Upload className="h-4 w-4" />
                )}
                Upload File to downloads/
              </Button>
            </div>
          </div>

          {files.length === 0 ? (
            <div className="text-xs text-slate-400 py-4 text-center">
              {isLoading ? 'Loading files from downloads/...' : 'No files stored in downloads/ yet.'}
            </div>
          ) : (
            <div className="space-y-2">
              {files.map((file) => {
                const isPrimaryLinux = file.name === ARCHIVE_FILENAME;
                const fileSize = formatBytes(file.sizeBytes);
                const updated = formatTimestamp(file.updatedAt);
                const uploader = file.metadata?.uploadedBy || (file.metadata?.commitSha ? `CI commit ${file.metadata.commitSha}` : null);
                const isDownloading = activeFileAction === `download:${file.name}`;
                const isDeleting = activeFileAction === `delete:${file.name}`;

                return (
                  <div
                    key={file.path}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/60 px-3.5 py-2.5"
                  >
                    <div className="flex items-start gap-2.5 min-w-0">
                      <FileArchive className="h-4 w-4 text-indigo-400 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono font-semibold text-slate-100 truncate">
                            {file.name}
                          </span>
                          {isPrimaryLinux && (
                            <Badge className="bg-indigo-600/80 text-white text-[10px] px-1.5 py-0 h-4">
                              Linux POS
                            </Badge>
                          )}
                          {fileSize && (
                            <span className="text-[11px] font-mono text-slate-400">
                              {fileSize}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex flex-wrap gap-x-3">
                          {updated && <span>Updated: {updated}</span>}
                          {uploader && <span>Source: {uploader}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isDownloading || isDeleting}
                        onClick={() => downloadStoredFile(file.name)}
                        className="h-8 text-xs border-slate-700 hover:bg-slate-800 text-slate-200 gap-1.5"
                      >
                        {isDownloading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        Download
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={isDownloading || isDeleting}
                        onClick={() => handleDeleteFile(file.name)}
                        title={`Delete ${file.name}`}
                        className="h-8 w-8 text-slate-400 hover:text-red-400 hover:bg-red-950/30"
                      >
                        {isDeleting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Feature Highlights */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-900/60 border border-slate-800">
            <Database className="h-4 w-4 text-indigo-400 mt-0.5 shrink-0" />
            <div className="text-xs">
              <span className="font-semibold text-slate-200 block">Offline SQLite Cashbox</span>
              <span className="text-muted-foreground">
                Completes sales, deducts stock, and queues updates locally during internet outages, then syncs atomically to Firestore.
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-900/60 border border-slate-800">
            <Printer className="h-4 w-4 text-indigo-400 mt-0.5 shrink-0" />
            <div className="text-xs">
              <span className="font-semibold text-slate-200 block">Direct Thermal Printing (No Preview)</span>
              <span className="text-muted-foreground">
                Sends receipts straight to your Linux CUPS printer via <code className="font-mono">lp</code> on sale completion without interrupting checkout.
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-900/60 border border-slate-800">
            <CheckCircle2 className="h-4 w-4 text-indigo-400 mt-0.5 shrink-0" />
            <div className="text-xs">
              <span className="font-semibold text-slate-200 block">Multi-Site Ready</span>
              <span className="text-muted-foreground">
                Switch locations inside the desktop app with isolated local SQLite caches per site and instant Omada Wi-Fi codes.
              </span>
            </div>
          </div>

          <div className="flex items-start gap-2.5 p-3 rounded-lg bg-slate-900/60 border border-slate-800">
            <Sparkles className="h-4 w-4 text-indigo-400 mt-0.5 shrink-0" />
            <div className="text-xs">
              <span className="font-semibold text-slate-200 block">Private Signed Downloads</span>
              <span className="text-muted-foreground">
                Storage rules block public reads; only verified admins can fetch downloads or copy short-lived signed installer URLs.
              </span>
            </div>
          </div>
        </div>

        {/* Installation & Printer Setup Instructions */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/40 p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-200 uppercase tracking-wider">
            <Printer className="h-4 w-4 text-indigo-400" /> Install & Direct Thermal Printer Setup on Linux Mint
          </div>
          <ol className="text-xs text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
            <li>
              <span className="font-medium text-slate-100">Install or update:</span> Click{' '}
              <strong>Copy 1-Line Linux Mint Installer</strong> and paste it into Terminal, or click{' '}
              <strong>Download Linux POS (.tar.gz)</strong>, extract it, and run{' '}
              <code className="font-mono text-indigo-300">./install-prebuilt.sh</code>.
            </li>
            <li>
              <span className="font-medium text-slate-100">Launch the app:</span> Open{' '}
              <strong>Applications → Office → English Center Management (Offline Cashbox)</strong> or run{' '}
              <code className="font-mono text-indigo-300">~/.local/bin/english-center-pos-linux</code>.
            </li>
            <li>
              <span className="font-medium text-slate-100">Direct silent printing:</span> In the Cashbox right panel under{' '}
              <strong>Receipt Printer</strong>, select your USB/network CUPS printer (or leave on System Default) and click{' '}
              <strong>Test Print</strong>. Keep <strong>Auto-print on sale (no preview)</strong> checked for instant checkout printing, and enable{' '}
              <strong>Raw ESC/POS cut</strong> if your thermal printer uses ESC/POS auto-cut.
            </li>
          </ol>
        </div>
      </CardContent>
    </Card>
  );
}

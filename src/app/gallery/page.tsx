'use client';

import { useState, useRef, useEffect } from 'react';
import PageHeader from '@/components/layout/page-header';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { useFirestore, useCollection, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy, addDoc, serverTimestamp, deleteDoc, doc } from 'firebase/firestore';
import { getStorage, ref, uploadBytesResumable, getDownloadURL, deleteObject } from 'firebase/storage';
import { Loader2, UploadCloud, Trash2, Image as ImageIcon, Link as LinkIcon, Check } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import type { GalleryImage, Product, Resource } from '@/lib/types';

export default function GalleryPage() {
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'product' | 'room' | 'amenities' | 'other'>('room');
  const [linkedItemIds, setLinkedItemIds] = useState<string[]>([]); // Now an array!
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const firestore = useFirestore();
  const { toast } = useToast();

  // 1. Fetch Images
  const galleryQuery = useMemoFirebase(() => 
    firestore ? query(collection(firestore, 'gallery'), orderBy('uploadedAt', 'desc')) : null
  , [firestore]);
  const { data: images, isLoading } = useCollection<GalleryImage>(galleryQuery);

  // 2. Fetch Live Products & Resources for Tagging
  const productsQuery = useMemoFirebase(() => firestore ? collection(firestore, 'saleableItems') : null, [firestore]);
  const resourcesQuery = useMemoFirebase(() => firestore ? collection(firestore, 'resources') : null, [firestore]);
  
  const { data: products } = useCollection<Product>(productsQuery);
  const { data: resources } = useCollection<Resource>(resourcesQuery);

  // Reset link selections if category changes
  useEffect(() => {
      setLinkedItemIds([]);
  }, [category]);

  const toggleLink = (id: string) => {
      setLinkedItemIds(prev => 
          prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
      );
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !firestore) return;

    setIsUploading(true);
    setUploadProgress(0);

    // Collect the human-readable names for all selected IDs
    let linkedItemNames: string[] = [];
    if (category === 'product') {
        linkedItemNames = linkedItemIds.map(id => products?.find(p => p.id === id)?.name || 'Unknown');
    } else if (category === 'room') {
        linkedItemNames = linkedItemIds.map(id => resources?.find(r => r.id === id)?.name || 'Unknown');
    }

    try {
      const storage = getStorage();
      const fileExtension = file.name.split('.').pop();
      const safeFileName = `gallery/${Date.now()}_${Math.random().toString(36).substring(7)}.${fileExtension}`;
      const storageRef = ref(storage, safeFileName);

      const uploadTask = uploadBytesResumable(storageRef, file);

      uploadTask.on('state_changed', 
        (snapshot) => {
          setUploadProgress((snapshot.bytesTransferred / snapshot.totalBytes) * 100);
        }, 
        (error) => { throw error; }, 
        async () => {
          const downloadURL = await getDownloadURL(uploadTask.snapshot.ref);
          
          await addDoc(collection(firestore, 'gallery'), {
            url: downloadURL,
            title: title || file.name,
            category: category,
            storagePath: safeFileName,
            uploadedAt: serverTimestamp(),
            linkedItemIds: linkedItemIds, // Saves the array of IDs
            linkedItemNames: linkedItemNames, // Saves the array of Names
          });

          toast({ title: "Success", description: "Image tagged and added to gallery!" });
          setFile(null);
          setTitle('');
          setLinkedItemIds([]);
          if (fileInputRef.current) fileInputRef.current.value = '';
          setIsUploading(false);
        }
      );
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Upload Failed', description: err.message });
      setIsUploading(false);
    }
  };

  const handleDelete = async (image: GalleryImage) => {
    if (!firestore || !confirm("Delete this image permanently?")) return;
    try {
      const storage = getStorage();
      const storageRef = ref(storage, image.storagePath);
      await deleteObject(storageRef); 
      await deleteDoc(doc(firestore, 'gallery', image.id));
      toast({ title: "Deleted", description: "Image removed from gallery." });
    } catch (error: any) {
      toast({ variant: "destructive", title: "Error", description: error.message });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Internal Image Gallery" />

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* Upload Form */}
        <Card className="md:col-span-1 h-fit">
          <CardContent className="pt-6">
            <form onSubmit={handleUpload} className="space-y-4">
              <div className="space-y-2">
                <Label>Select Image</Label>
                <label className="flex flex-col items-center justify-center w-full h-32 border-2 border-dashed rounded-xl cursor-pointer bg-slate-50 hover:bg-slate-100 transition-colors">
                  <div className="flex flex-col items-center justify-center pt-5 pb-6 text-slate-500">
                    <UploadCloud className="w-8 h-8 mb-2" />
                    <p className="text-sm font-medium text-center px-4 truncate w-full">{file ? file.name : "Click to upload image"}</p>
                  </div>
                  <input ref={fileInputRef} type="file" className="hidden" accept="image/*" onChange={(e) => setFile(e.target.files?.[0] || null)} />
                </label>
              </div>

              <div className="space-y-2">
                <Label>Image Title (Optional)</Label>
                <Input placeholder="E.g., Front Desk View" value={title} onChange={e => setTitle(e.target.value)} />
              </div>

              <div className="space-y-2">
                <Label>Category</Label>
                <Select value={category} onValueChange={(v: any) => setCategory(v)}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="room">Meeting Room / Space</SelectItem>
                    <SelectItem value="product">Product / Pass</SelectItem>
                    <SelectItem value="amenities">Amenities (Coffee, etc)</SelectItem>
                    <SelectItem value="announcement">TV Display / Announcement</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* DYNAMIC MULTI-TAGGING (PRODUCTS) */}
              {category === 'product' && products && products.length > 0 && (
                <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                  <Label className="text-primary font-bold flex items-center"><LinkIcon className="w-3.5 h-3.5 mr-1"/> Tag Passes (Select Multiple)</Label>
                  <div className="flex flex-wrap gap-2 p-3 bg-primary/5 border border-primary/20 rounded-lg max-h-48 overflow-y-auto">
                      {products.map(p => {
                          const isSelected = linkedItemIds.includes(p.id);
                          return (
                              <Badge 
                                  key={p.id} 
                                  variant={isSelected ? "default" : "outline"}
                                  className={cn("cursor-pointer transition-all", isSelected ? "bg-primary shadow-sm" : "bg-white hover:bg-slate-100")}
                                  onClick={() => toggleLink(p.id)}
                              >
                                  {isSelected && <Check className="w-3 h-3 mr-1"/>}
                                  {p.name}
                              </Badge>
                          );
                      })}
                  </div>
                </div>
              )}

              {/* DYNAMIC MULTI-TAGGING (ROOMS) */}
              {category === 'room' && resources && resources.length > 0 && (
                <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                  <Label className="text-primary font-bold flex items-center"><LinkIcon className="w-3.5 h-3.5 mr-1"/> Tag Spaces (Select Multiple)</Label>
                  <div className="flex flex-wrap gap-2 p-3 bg-primary/5 border border-primary/20 rounded-lg max-h-48 overflow-y-auto">
                      {resources.map(r => {
                          const isSelected = linkedItemIds.includes(r.id);
                          return (
                              <Badge 
                                  key={r.id} 
                                  variant={isSelected ? "default" : "outline"}
                                  className={cn("cursor-pointer transition-all", isSelected ? "bg-primary shadow-sm" : "bg-white hover:bg-slate-100")}
                                  onClick={() => toggleLink(r.id)}
                              >
                                  {isSelected && <Check className="w-3 h-3 mr-1"/>}
                                  {r.name}
                              </Badge>
                          );
                      })}
                  </div>
                </div>
              )}

              {isUploading && <Progress value={uploadProgress} className="h-2" />}

              <Button type="submit" className="w-full font-bold" disabled={!file || isUploading}>
                {isUploading ? <Loader2 className="w-5 h-5 animate-spin mr-2"/> : <UploadCloud className="w-4 h-4 mr-2"/>}
                {isUploading ? 'Uploading...' : 'Upload to Gallery'}
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Gallery Grid */}
        <div className="md:col-span-2">
          {isLoading ? (
            <div className="flex justify-center items-center h-64"><Loader2 className="w-8 h-8 animate-spin text-primary" /></div>
          ) : images?.length === 0 ? (
            <div className="text-center py-20 border-2 border-dashed rounded-xl bg-slate-50">
              <ImageIcon className="w-12 h-12 mx-auto text-slate-300 mb-3" />
              <p className="text-slate-500 font-medium">No images in gallery yet.</p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
              {images?.map(img => (
                <div key={img.id} className="relative group rounded-xl overflow-hidden border shadow-sm bg-white flex flex-col">
                  <div className="aspect-square relative bg-slate-100 shrink-0">
                    <img src={img.url} alt={img.title} className="object-cover w-full h-full" />
                  </div>
                  <div className="p-3 flex-1 flex flex-col">
                    <h4 className="font-bold text-sm truncate" title={img.title}>{img.title}</h4>
                    
                    {/* Render Linked Tags Array */}
                    {img.linkedItemNames && img.linkedItemNames.length > 0 && (
                        <div className="flex flex-wrap gap-1 mt-1.5">
                            {img.linkedItemNames.map((name, idx) => (
                                <span key={idx} className="text-[9px] font-bold text-primary bg-primary/10 px-1.5 py-0.5 rounded-sm flex items-center">
                                    <LinkIcon className="w-2.5 h-2.5 mr-0.5"/> {name}
                                </span>
                            ))}
                        </div>
                    )}

                    <div className="flex justify-between items-end mt-auto pt-2">
                      <Badge variant="secondary" className="text-[9px] uppercase tracking-wider px-1.5">{img.category}</Badge>
                      <Button variant="ghost" size="icon" className="h-6 w-6 text-red-500 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => handleDelete(img)}>
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
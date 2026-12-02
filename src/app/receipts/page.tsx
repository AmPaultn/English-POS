'use client';

import { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { useToast } from "@/hooks/use-toast";
import { getStorage, ref, uploadBytesResumable, getDownloadURL } from 'firebase/storage';
import { getFirestore, collection, addDoc, serverTimestamp, query, onSnapshot, orderBy } from 'firebase/firestore';
import { useAuth } from '@/firebase';

export default function ReceiptsPage() {
  const [file, setFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [receipts, setReceipts] = useState<any[]>([]);
  const { toast } = useToast();
  const auth = useAuth();

  useEffect(() => {
    if (!auth) return;
    const db = getFirestore();
    const q = query(collection(db, "receipts"), orderBy("timestamp", "desc"));

    const unsubscribe = onSnapshot(q, (querySnapshot) => {
      const receiptsData: any[] = [];
      querySnapshot.forEach((doc) => {
        receiptsData.push({ id: doc.id, ...doc.data() });
      });
      setReceipts(receiptsData);
    });

    return () => unsubscribe();
  }, [auth]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      setFile(e.target.files[0]);
    }
  };

  const handleUpload = async () => {
    if (!file) {
      toast({ variant: 'destructive', title: 'No file selected', description: 'Please select a file to upload.' });
      return;
    }

    const storage = getStorage();
    const storageRef = ref(storage, `receipts/${file.name}`);
    const uploadTask = uploadBytesResumable(storageRef, file);

    uploadTask.on('state_changed', 
      (snapshot) => {
        const progress = (snapshot.bytesTransferred / snapshot.totalBytes) * 100;
        setUploadProgress(progress);
      },
      (error) => {
        console.error("Upload failed", error);
        toast({ variant: 'destructive', title: 'Upload failed', description: error.message });
      },
      () => {
        getDownloadURL(uploadTask.snapshot.ref).then(async (downloadURL) => {
          const db = getFirestore();
          await addDoc(collection(db, "receipts"), {
            imageUrl: downloadURL,
            filename: file.name,
            timestamp: serverTimestamp(),
          });

          toast({ title: 'Upload successful', description: `File uploaded to ${downloadURL}` });
          setFile(null);
          setUploadProgress(0);
        });
      }
    );
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Upload a Receipt</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          <Input type="file" onChange={handleFileChange} />
          {file && <Button onClick={handleUpload}>Upload</Button>}
          {uploadProgress > 0 && <Progress value={uploadProgress} />}
        </div>

        <div className="mt-8">
          <h2 className="text-xl font-semibold mb-4">Uploaded Receipts</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
            {receipts.map((receipt) => (
              <Card key={receipt.id}>
                <img src={receipt.imageUrl} alt={receipt.filename} className="rounded-t-lg" />
                <div className="p-4">
                  <p className="text-sm text-muted-foreground">
                    {receipt.timestamp?.toDate().toLocaleDateString()}
                  </p>
                </div>
              </Card>
            ))}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

'use client';

import { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  DialogFooter
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { useCollection, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import type { Member } from '@/lib/types';
import { collection, query } from 'firebase/firestore';
import { ScrollArea } from '../ui/scroll-area';
import { Loader2, Search, UserPlus } from 'lucide-react';
import { Avatar, AvatarFallback } from '../ui/avatar';
import { cn } from '@/lib/utils';
import { NewMemberForm } from './new-member-form';
import { Button } from '../ui/button';

interface SelectCustomerDialogProps {
  children: React.ReactNode;
  onClientSelect: (member: Member) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function SelectCustomerDialog({ children, onClientSelect, open, onOpenChange }: SelectCustomerDialogProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [showNewMemberForm, setShowNewMemberForm] = useState(false);
  const firestore = useFirestore();
  const { user } = useUser();

  const membersQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'members'));
  }, [firestore, user]);

  const { data: members, isLoading } = useCollection<Member>(membersQuery);

  const handleSelect = (member: Member) => {
    onClientSelect(member);
    onOpenChange?.(false);
    setSearchTerm('');
    setShowNewMemberForm(false);
  };

  const handleMemberCreated = (newMember: Member) => {
    onClientSelect(newMember);
    onOpenChange?.(false);
    setShowNewMemberForm(false);
  };
  
  const filteredMembers = (members || [])
    .filter(member => {
        // Filter out temporary day-pass guests
        const isGuest = member.email?.includes('@guest.local') || member.name?.includes('Walk-in');
        if (isGuest) return false;

        if (!searchTerm) return true;
        
        const name = member.name ? member.name.toLowerCase() : '';
        const email = member.email ? member.email.toLowerCase() : '';
        const searchLower = searchTerm.toLowerCase();
        return name.includes(searchLower) || email.includes(searchLower);
    })
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

  return (
    <Dialog open={open} onOpenChange={(isOpen) => {
        onOpenChange?.(isOpen);
        if (!isOpen) {
            setShowNewMemberForm(false);
            setSearchTerm('');
        }
    }}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-[625px] h-[70vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{showNewMemberForm ? 'Create New Student' : 'Select Student'}</DialogTitle>
          <DialogDescription>
            {showNewMemberForm 
                ? 'Add a new student to your center.' 
                : 'Search for an existing student to attach to the sale.'
            }
          </DialogDescription>
        </DialogHeader>
        
        {showNewMemberForm ? (
            <div className='py-4'>
                <NewMemberForm onMemberCreated={handleMemberCreated} />
            </div>
        ) : (
            <>
                <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                    placeholder="Search by name or email..."
                    className="pl-10"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                />
                </div>
                <div className="flex-1 overflow-y-auto -mx-6">
                <ScrollArea className="h-full px-6">
                    {isLoading && (
                    <div className="flex items-center justify-center h-full">
                        <Loader2 className="h-8 w-8 animate-spin text-primary" />
                    </div>
                    )}
                    {!isLoading && !filteredMembers?.length && (
                    <div className="text-center py-10">
                        <p>No students found.</p>
                        <p className="text-sm text-muted-foreground">Try a different search term or create a new student.</p>
                    </div>
                    )}
                    <div className="space-y-2">
                        {filteredMembers?.map((member) => (
                            <button
                                key={member.id}
                                onClick={() => handleSelect(member)}
                                className={cn(
                                    "flex w-full items-center gap-3 rounded-md p-2 text-left transition-colors",
                                    "hover:bg-muted"
                                )}
                            >
                                <Avatar>
                                    <AvatarFallback>
                                        {member.name ? member.name.split(' ').map(n => n[0]).join('') : ''}
                                    </AvatarFallback>
                                </Avatar>
                                <div className='flex-grow'>
                                    <p className="font-semibold">{member.name}</p>
                                    <p className="text-sm text-muted-foreground">{member.email}</p>
                                </div>
                            </button>
                        ))}
                    </div>
                </ScrollArea>
                </div>
            </>
        )}

        <DialogFooter>
            <Button 
                variant="outline"
                onClick={() => setShowNewMemberForm(!showNewMemberForm)}
            >
                {showNewMemberForm ? 'Back to Search' : <><UserPlus className="mr-2" /> New Student</>}
            </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

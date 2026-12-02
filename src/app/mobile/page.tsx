'use client';

import PageHeader from '@/components/layout/page-header';
import { MobileAppDownloadSettings } from '@/components/settings/mobile-app-download';

export default function MobileAppPage() {
  return (
    <div className="flex flex-col gap-6 max-w-6xl mx-auto py-2">
      <PageHeader 
        title="Admin Mobile App" 
        description="Download and install the native Android POS & Operations companion app for English Center Management."
      />
      <MobileAppDownloadSettings />
    </div>
  );
}

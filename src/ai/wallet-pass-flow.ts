import { toast } from '@/hooks/use-toast';

export async function redeemWalletPass(objectId: string): Promise<void> {
  try {
    const response = await fetch('/api/redeem-wallet-pass', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ objectId }),
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.details || 'Failed to redeem wallet pass.');
    }

    const result = await response.json();
    if (!result.success) {
      throw new Error('Redemption call was not successful.');
    }

    console.log('Successfully redeemed wallet pass');

  } catch (error: any) {
    console.error('Error redeeming wallet pass:', error);
    // Rethrow the error to be caught by the calling function
    throw error;
  }
}

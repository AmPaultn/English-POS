# English Center Management

A full-featured Point of Sale (POS), member management, resource booking, and financial reporting platform for English Center Management.

Built with **Next.js 15 (App Router)**, **TypeScript**, **Tailwind CSS**, and **Firebase (Firestore, Auth, Storage)**.

---

## ✨ Features

- 🖥️ **Point of Sale (POS)**: Fast barcode-enabled checkout for day passes, coffee/snacks, and merchandise.
- 💵 **3-Checkpoint Daily Cashbox**: Morning (7:30 AM), Mid-Day (2:30 PM), and Evening (8:00 PM) drawer closeout with thermal Z-Report / X-Report printing.
- 👥 **Member & Pass Management**: Automated member check-in, pass expiration tracking, and Google Wallet digital membership cards.
- 📅 **Resource & Room Booking**: Public booking calendar for meeting rooms, private desks, and phone booths with conflict detection.
- 🧾 **Invoicing & PDF Generation**: Multi-language (EN/FR) invoices, payment reconciliation, and automated email notifications with PDF attachments.
- 📊 **Financial & Accounting Reports**: Real-time Cash/Bank/Owner ledgers, Accrual & Cash P&L Statements, Balance Sheets, and Asset Depreciation schedules.
- 🚪 **Door & Wi-Fi Automation**: Integrated HikVision door relay control and TP-Link Omada guest Wi-Fi voucher provisioning.

---

> 📖 **Deploying for your own space?** Check out the step-by-step **[Complete Deployment Guide (DEPLOYMENT_GUIDE.md)](./DEPLOYMENT_GUIDE.md)** covering Firebase cloud provisioning, security rules, and initial settings setup.

---

## 🚀 Quick Start & Deployment

### 1. Prerequisites
- Node.js 18+ or 20+
- A Google Firebase Project (Blaze pay-as-you-go recommended for full cloud functions/storage)

### 2. Installation
```bash
# 1. Clone your repository
git clone https://github.com/AmPaultn/English-POS.git
cd English-POS

# 2. Install dependencies
npm install

# 3. Create your local environment file
cp .env.example .env.local
```

### 3. Firebase Setup
1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a project.
2. Enable **Authentication** (Email/Password provider).
3. Enable **Firestore Database** in production mode.
4. Enable **Firebase Storage**.
5. Deploy the security rules and indexes using the Firebase CLI:
   ```bash
   npx firebase-tools login
   npx firebase-tools use --add your-project-id
   npx firebase-tools deploy --only firestore,storage
   ```

### 4. Configure Environment Variables
Open `.env.local` and fill in your details (refer to `.env.example` for explanations):
- **Firebase Keys**: `NEXT_PUBLIC_FIREBASE_API_KEY`, `PROJECT_ID`, etc.
- **Admin Access**: `NEXT_PUBLIC_ADMIN_EMAILS="admin@yourspace.com,manager@yourspace.com"`
- **Business Profile**: `NEXT_PUBLIC_BUSINESS_NAME`, `ADDRESS`, `PHONE`, `EMAIL`, `TAX_ID`
- **Currency & Precision**:
  ```env
  NEXT_PUBLIC_CURRENCY_CODE="USD"
  NEXT_PUBLIC_CURRENCY_SYMBOL="$"
  NEXT_PUBLIC_CURRENCY_DECIMALS="2"
  NEXT_PUBLIC_CURRENCY_POSITION="prefix"
  ```
- **Email Delivery (Optional)**: Set `RESEND_API_KEY` from [Resend.com](https://resend.com) to enable automated invoice & expiration emails.

### 5. Run Locally
```bash
npm run dev
```
Open [http://localhost:9003](http://localhost:9003) (or the port specified in your `package.json`).

---

## 🌐 Cloud Deployment Options

### Option A: Firebase App Hosting / Cloud Run (Recommended)
This repository includes `apphosting.yaml` and `firebase.json` pre-configured for Firebase App Hosting:
```bash
npx firebase-tools apphosting:backends:create
```

### Option B: Vercel
1. Import your GitHub repository into Vercel.
2. Set the framework preset to **Next.js**.
3. Add the environment variables from `.env.example` in the Vercel Project Settings.
4. Deploy!

---

## ⚙️ Initial Data Setup
On a fresh deployment:
1. Log in with one of the emails defined in `NEXT_PUBLIC_ADMIN_EMAILS`.
2. Navigate to **Products** (`/products`) to add your membership tiers, day passes, and café items.
3. Navigate to **Resources** (`/resources`) to configure meeting rooms and private offices for member bookings.
4. Navigate to **Settings** (`/settings`) to set your space capacity and drawer floats.

---

## 📄 License
This project is available under the MIT License.

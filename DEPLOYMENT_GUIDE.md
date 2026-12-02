# 🚀 Complete Deployment & Setup Guide for English Center Management

Welcome! This guide walks you through deploying and configuring English Center Management.

---

## 📋 Table of Contents
1. [Prerequisites](#1-prerequisites)
2. [Firebase Cloud Setup](#2-firebase-cloud-setup)
3. [Local Development & Environment Setup](#3-local-development--environment-setup)
4. [Deploying to Production (Vercel or Firebase App Hosting)](#4-deploying-to-production)
5. [First-Time Admin Onboarding Wizard](#5-first-time-admin-onboarding-wizard)
6. [Optional Third-Party Integrations](#6-optional-third-party-integrations)
7. [Troubleshooting & FAQs](#7-troubleshooting--faqs)

---

## 1. Prerequisites
- **Node.js**: Version 18.x or 20.x installed.
- **Git**: Installed and connected to your GitHub account.
- **Google Account**: To access the [Firebase Console](https://console.firebase.google.com/).

---

## 2. Firebase Cloud Setup

### A. Create Firebase Project
1. Go to the [Firebase Console](https://console.firebase.google.com/) and click **"Add project"**.
2. Name your project (e.g., `my-coworking-space`).
3. (Optional) Disable or enable Google Analytics, then click **Create Project**.

### B. Enable Authentication
1. In the Firebase sidebar, go to **Build** → **Authentication** → click **Get Started**.
2. Under the **Sign-in method** tab, click **Email/Password**.
3. Enable **Email/Password** and click **Save**.
4. Under the **Users** tab, click **Add user** to create your primary administrator account (e.g., `admin@yourspace.com` and a secure password).

### C. Enable Firestore Database
1. Go to **Build** → **Firestore Database** → click **Create database**.
2. Choose a database location closest to your physical space (e.g., `nam5 (us-central)` or `eur3 (europe-west)`).
3. Select **Start in production mode** and click **Create**.

### D. Enable Firebase Storage
1. Go to **Build** → **Storage** → click **Get Started**.
2. Select **Start in production mode** and choose the same region.

### E. Deploy Security Rules & Indexes
From your local terminal, log in to Firebase and deploy the rules pre-configured in this repository:
```bash
# Login to Firebase
npx firebase-tools login

# Select your new project
npx firebase-tools use --add your-firebase-project-id

# Deploy Firestore rules and Storage rules
npx firebase-tools deploy --only firestore,storage
```

---

## 3. Local Development & Environment Setup

### A. Clone and Install
```bash
# 1. Clone your repository
git clone https://github.com/AmPaultn/English-POS.git
cd English-POS

# 2. Install dependencies
npm install

# 3. Create your environment configuration file
cp .env.example .env.local
```

### B. Configure `.env.local`
Open `.env.local` in your editor and provide your Firebase credentials (found in **Firebase Console** → **Project Settings (⚙️)** → **General** → **Your apps (Web)**):

```env
# Firebase Web App Keys
NEXT_PUBLIC_FIREBASE_API_KEY="AIzaSy..."
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN="your-project.firebaseapp.com"
NEXT_PUBLIC_FIREBASE_PROJECT_ID="your-project-id"
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET="your-project.firebasestorage.app"
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID="1234567890"
NEXT_PUBLIC_FIREBASE_APP_ID="1:1234567890:web:abcdef"

# Admin Email Access (comma-separated list of emails with full admin permissions)
NEXT_PUBLIC_ADMIN_EMAILS="admin@yourspace.com,manager@yourspace.com"

# Cron Security Secret (generate any random secret string)
CRON_SECRET="Bearer YOUR_RANDOM_SECURE_TOKEN_12345"
```

### C. Start Local Server
```bash
npm run dev
```
Open **http://localhost:9003** in your browser.

---

## 4. Deploying to Production

### Option A: Deploy with Vercel (Easiest)
1. Push your repository to your GitHub account.
2. Log into [Vercel](https://vercel.com) and click **"Add New..."** → **"Project"**.
3. Select your repository.
4. Expand **Environment Variables** and paste all keys from your `.env.local` file.
5. Click **Deploy**. Vercel will build and assign you a production HTTPS domain (e.g., `yourspace.vercel.app`).

### Option B: Deploy with Firebase App Hosting
This repository includes `apphosting.yaml` and `firebase.json` ready for Google Cloud / Firebase App Hosting:
```bash
npx firebase-tools apphosting:backends:create
```

---

## 5. First-Time Admin Onboarding Wizard

Once your app is running:

### 1. Log In as Admin
Navigate to `/login` and sign in using the administrator email you created in Firebase Auth and added to `NEXT_PUBLIC_ADMIN_EMAILS`.

### 2. Configure Business Profile & Currency (`/settings`)
Go to **Settings** (`/settings`) → **Business Profile & Localization**:
- **Space Name & Legal Entity**: Enter your space's public name and legal registered company name.
- **Contact Info**: Physical street address, support email, and phone number.
- **Currency & Formatting**:
  - Code (e.g. `USD`, `EUR`, `GBP`, `CAD`, `TND`).
  - Symbol (e.g. `$`, `€`, `£`, `TND`).
  - Decimal Places (`2` for USD/EUR, `3` for TND, `0` for JPY).
  - Symbol Position (`Prefix` for `$10.00`, `Suffix` for `10.00 €`).
- **Tax Settings**: Default VAT/sales tax percentage (e.g. `10%` or `19%`).
- Click **Save Business Settings**.

### 3. Customize Your Public Landing Page (`/settings`)
Go to **Settings** (`/settings`) → **Landing Page Editor**:
- **Hero Banner**: Set your headline and location description.
- **Space Solutions**: Set custom descriptions for Open Space, Private Offices, and Meeting Rooms.
- **Social Media**: Add your Facebook, Instagram, LinkedIn, and Google Maps location link.
- Click **Save Landing Page Content**.

### 4. Create Passes & Products (`/products`)
Go to **Products** (`/products`) → **+ Add Product**:
- Create your **Day Passes**, **Weekly Passes**, and **Monthly Memberships**.
- Create your café items (Coffee, Snacks, Merchandise) for POS checkout.

### 5. Setup Meeting Rooms & Desks (`/resources`)
Go to **Resources** (`/resources`) → **+ Add Resource**:
- Add your meeting rooms, conference rooms, podcast studios, and private desks with hourly rates and capacity limits.

---

## 6. Optional Third-Party Integrations

| Feature | Provider | Setup Requirements |
|---|---|---|
| **Automated Emails** | [Resend.com](https://resend.com) | Add `RESEND_API_KEY` and `RESEND_FROM_EMAIL` to send invoice receipts and expiration alerts. |
| **Guest Wi-Fi Vouchers** | TP-Link Omada SDN | Configure `OMADA_CONTROLLER_URL`, `OMADA_USERNAME`, `OMADA_PASSWORD`, and `OMADA_SITE_ID` in `.env`. |
| **Google Wallet Passes** | Google Pay Console | Configure `GOOGLE_WALLET_ISSUER_ID`, `GOOGLE_WALLET_PASS_CLASS_ID`, and Google Service Account key. |
| **Smart Door Access** | HikVision DS-KV6113 | Enable Door Access Control in `/settings` with local relay IP and ISAPI credentials. |

---

## 7. Troubleshooting & FAQs

**Q: I logged in, but I can't access Admin or Settings pages.**
> **Fix**: Ensure your login email address is included in `NEXT_PUBLIC_ADMIN_EMAILS` in `.env` (case-insensitive, separated by commas).

**Q: Invoices or receipts show the wrong currency.**
> **Fix**: Go to `/settings` and adjust the Currency Code, Symbol, and Decimal Places under **Business Profile & Localization**.

**Q: How do I change the prices of day passes on the homepage?**
> **Fix**: Go to `/products` and edit the corresponding item or toggle "Show on Public Landing Page".

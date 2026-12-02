# English Center Management - Admin Companion Mobile App (iOS & Android)

A lightweight, dedicated native mobile companion app designed for English Center Management administrators. Built with **React Native** and **Expo SDK 52**, this app communicates directly with Cloud Firestore and Firebase Storage (your Firebase project), keeping the Next.js web application completely untouched and isolated.

---

## ✨ Features

1. **Dashboard & Balances**:
   - Live Net Profit / Financial Margin calculation (Income − Expenses).
   - Period filtering: *Today*, *This Week*, *This Month*, *All Time*.
   - Real-time ledger balances: **Cash Box Register** and **Bank Account**.
   - Total Income & Total Expenses metric cards with quick action shortcuts.
2. **Sales & POS Logging**:
   - Quick sale entry (Amount, Item description, Customer/Guest name, Payment method).
   - Instant double-entry sync: records to the Firestore `sales` collection and creates a credit entry in `transactions` (Cash Box or Bank).
   - Full recent sales transaction history.
3. **Expenses & Receipt Capture**:
   - Fast expense logging with amounts, vendors, and business categories (*Office Supplies, Food & Snacks, Utilities, Rent, Maintenance, etc.*).
   - **Camera Receipt Attachment**: Take a photo using the device camera or select from photo library. Uploads directly to Firebase Storage and links the image URL.
   - Syncs debit transactions to your ledger automatically.
4. **Invoices & PDF Sharing**:
   - Browse invoices with status badges (*Paid*, *Draft*, *Sent*, *Overdue*).
   - Detailed invoice item breakdown with tax and discounts.
   - **One-Tap PDF Export**: Generates an elegant branded invoice PDF in-memory using `expo-print` and opens the native OS Share Sheet via `expo-sharing` (AirDrop, WhatsApp, Save to Files, or Wireless Print).
5. **Secure Admin Authentication**:
   - Firebase Auth login with persistent session (powered by `@react-native-async-storage/async-storage`).

---

## 🚀 Running the App

From the root project directory:
```bash
npm run mobile
```
Or directly inside the `mobile/` directory:
```bash
cd mobile
npx expo start
```

### 📱 Testing on Physical Devices (Fastest)

1. Install **Expo Go** from the iOS App Store or Google Play Store.
2. Run `npm run mobile`.
3. **iOS**: Open the native Camera app and scan the QR code in the terminal.
4. **Android**: Open the Expo Go app and tap "Scan QR code".

### 💻 Testing on Simulators

* **iOS Simulator (macOS)**: Press `i` in the terminal or run `npm run ios`.
* **Android Emulator**: Press `a` in the terminal or run `npm run android`.

---

## 🛠 Project Structure

```
mobile/
├── app/
│   ├── _layout.tsx            # Root navigation & Auth routing
│   ├── (auth)/
│   │   └── login.tsx          # Admin login screen
│   ├── (tabs)/
│   │   ├── _layout.tsx        # Bottom tab navigator
│   │   ├── index.tsx          # Tab 1: Dashboard & Balances
│   │   ├── sales.tsx          # Tab 2: Sales POS logger
│   │   ├── expenses.tsx       # Tab 3: Expenses & Receipt camera
│   │   └── invoices.tsx       # Tab 4: Invoices & PDF export
│   └── invoice/
│       └── [id].tsx           # Detailed invoice view & PDF share
├── src/
│   ├── context/
│   │   └── auth-context.tsx   # Firebase Auth session provider
│   ├── services/
│   │   ├── firebase.ts        # Firebase app & AsyncStorage persistence
│   │   ├── dashboard.ts       # Ledger balance & metric computations
│   │   ├── sales.ts           # Sales & transaction logging
│   │   ├── expenses.ts        # Expense & receipt image uploader
│   │   └── invoices.ts        # Invoice queries
│   ├── types/
│   │   └── index.ts           # Shared TypeScript models
│   └── utils/
│       ├── format.ts          # Currency (TND) and date formatting
│       └── invoice-pdf.ts     # HTML template & PDF generation
├── app.json                   # Expo configuration & iOS/Android permissions
└── package.json               # Mobile-only dependencies
```

---

## 📦 Building Standalone App Store / Play Store Binaries

To build production `.ipa` (iOS) or `.apk` / `.aab` (Android) binaries using Expo Application Services (EAS):

```bash
cd mobile
npx eas-cli login
npx eas-cli build:configure
npx eas-cli build --platform android --profile preview   # For direct installable APK
npx eas-cli build --platform ios --profile preview       # For TestFlight / Ad-hoc
```

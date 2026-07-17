# 🛡️ HiDevs Command Center

A high-fidelity, institutional-grade marketing and initiative management dashboard built with **Next.js**, **TypeScript**, and **Firebase**.

## ✨ Core Features

- **📊 Intelligent Marketing Pipeline:** A robust Kanban-style board for tracking Events and Programs through stages from Planning to Success.
- **📅 Dynamic Event Calendar:** High-fidelity calendar view with data-driven filtering (Person, Tag, Category) and local event scheduling.
- **✅ Tasks:** Dashboard and task management for day-to-day execution.
- **📈 Budget Tracking:** Integrated financial tracking for every initiative, providing real-time visibility into allocation vs. spend.
- **📦 Data Export:** Seamless CSV export functionality for reporting and analytics.

## 🎨 Design Philosophy: "Serene"

The Command Center is built on the **Serene Design System**, prioritizing:
- **High-Fidelity Typography:** Utilizing `Instrument Serif` and `Instrument Sans` for a premium, academic feel.
- **Aesthetic Precision:** A minimalist black-and-white theme with subtle shadows and smooth micro-animations.
- **State-of-the-art UI:** Premium card layouts, sticky headers, and responsive grids optimized for modern screens.

## 🛠️ Tech Stack

- **Framework:** Next.js 15+ (App Router)
- **Language:** TypeScript
- **Database/Auth:** Firebase (Firestore & Google Auth)
- **Styling:** CSS Modules with Vanilla CSS variable tokens
- **Deployment:** Vercel

## 🚀 Getting Started

### 1. Prerequisites
- Node.js 20+
- npm or yarn
- A Firebase Project

### 2. Environment Setup
Create a `.env.local` file in the root directory:
```bash
NEXT_PUBLIC_FIREBASE_API_KEY=your_key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=your_domain
NEXT_PUBLIC_FIREBASE_PROJECT_ID=your_id
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=your_bucket
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
NEXT_PUBLIC_FIREBASE_APP_ID=your_app_id

# Comma-separated emails with elevated access (monthly burning banner edits, etc.)
NEXT_PUBLIC_PRIVILEGED_EMAILS=deepak@hidevs.xyz,avenger3202@gmail.com
```

### 3. Installation
```bash
npm install
```

### 4. Development
```bash
npm run dev
```

## 🚢 Deployment

The project is optimized for **Vercel**:
```bash
vercel --prod
```

---
© 2026 HiDevs Community. All rights reserved.

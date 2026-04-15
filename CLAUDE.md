# Bridal Studio — Project Instructions

## What is this
**Bridal Studio** — AI Fitting Suite PWA for bridal salons (B2B).
Salon staff upload dress photos, select bride photo from gallery, generate AI try-on images, manage fitting history.
Separate MVP from iBride main app.

## Team
Same as iBride: Oleg Bovkun (CEO), Victoria Sitnik (Co-founder), Stanislav Zayarsky (dev), Ivan (dev)

## Stack
| Component | Technology |
|-----------|-----------|
| Frontend | Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4 |
| Backend | Supabase (new project, PostgreSQL + Auth + Edge Functions + Storage) |
| Try-on API | Fashn.ai (same API key as iBride) |
| Icons | Lucide React |
| PWA | Manual service worker + manifest.json |
| Hosting | TBD (Vercel or Firebase Hosting) |
| URL | studio.ibride.online |
| Language | EN only |

## Design
- Wireframe-based design tokens in `src/app/globals.css`
- Accent: `#C9847F`, Background: `#FAF9F7`, Surface: `#FFFFFF`
- iPhone-first PWA, standalone mode
- Font: SF Pro Display (system font stack)

## Spec & Wireframes
- Original spec: `/Users/work/Downloads/bridal_salon_ai_tryon_mvp_spec_v2 (1).md`
- Original wireframe: `/Users/work/Downloads/Bridal Studio – AI Fitting Suite Wireframe.mhtml`

## Commands
```
npm run dev    # Local development
npm run build  # Production build
npm run lint   # ESLint
```

## Project Structure
```
src/
├── app/
│   ├── (auth)/         # Login, Demo PIN (unauthenticated)
│   │   ├── login/
│   │   └── demo/
│   ├── (app)/          # Authenticated app with bottom nav
│   │   ├── home/
│   │   ├── catalog/
│   │   ├── tryon/
│   │   ├── fittings/
│   │   │   ├── [id]/
│   │   │   └── processing/
│   │   └── settings/
│   ├── layout.tsx      # Root layout (Providers + PWA)
│   ├── providers.tsx   # AuthProvider wrapper
│   └── globals.css     # Design tokens + animations
├── components/
│   ├── ui/             # Button, Modal, TopBar
│   ├── bottom-nav.tsx
│   └── sw-register.tsx
├── lib/
│   ├── supabase.ts     # Supabase client
│   ├── auth-context.tsx # Auth state (login + demo PIN)
│   └── types/
│       └── database.ts # TypeScript types for all tables
└── hooks/
```

## Rules
- Same as iBride: confidential, no hardcoded secrets, RLS with tables
- EN only (no i18n needed)

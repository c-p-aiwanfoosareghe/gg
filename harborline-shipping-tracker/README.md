# Harborline Logistics — Shipment Tracking

A responsive React + TypeScript + Tailwind CSS + Supabase shipment tracking starter with Leaflet maps, public exact-code lookup, customer feedback, FAQ, and admin operations.

## 1. Supabase setup

1. Create a Supabase project.
2. Open **SQL Editor → New query**.
3. Copy and run the complete contents of `supabase/schema.sql`.
4. In **Authentication → Users**, create your administrator user with an email and password.
5. In Supabase SQL Editor, run the admin role statement at the bottom of `schema.sql`, replacing `YOUR_ADMIN_EMAIL` with the exact admin email.
6. Sign out and sign back in after assigning the role.

The admin role is stored in `app_metadata`, which users cannot edit themselves. Do not put the Supabase service-role key in this frontend.

## 2. Configure the frontend

Copy `.env.example` to a new file named `.env` in the project root. Set:

```env
VITE_SUPABASE_URL=https://YOUR_PROJECT_ID.supabase.co
VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_OR_PUBLISHABLE_KEY
```

Find these values in your Supabase project under **Project Settings → API** (the anon/publishable key is safe for browser use when RLS is correctly configured).

## 3. Run locally

Install Node.js 18 or newer, then run:

```bash
npm install
npm run dev
```

For a production build:

```bash
npm run build
npm run preview
```

## 4. Deploy

This is a Vite static frontend. It can be deployed to Netlify, Vercel, Cloudflare Pages, Render Static Sites, or another static hosting provider.

Build command: `npm run build`  
Output directory: `dist`

Add the same two `VITE_SUPABASE_*` environment variables in the hosting provider's environment settings before building.

## 5. Test the sample shipment

After running the SQL, open the app's Tracking page and enter:

`SHP-84920`

The sample checkpoint uses Lokoja, Nigeria coordinates. The map uses OpenStreetMap tiles and needs an internet connection.

## Security notes

- The browser has no broad `SELECT` permission on `shipments` or `shipment_events`.
- Public tracking is performed through two `SECURITY DEFINER` RPC functions using the exact unique tracking code.
- Admin data access and writes are guarded by RLS and `public.is_admin()`.
- Only authenticated admin users can read feedback submissions.
- Public visitors can insert feedback, but cannot read or delete feedback.
- The map shows the latest recorded checkpoint, not continuous GPS tracking.
- If you change the SQL after users have signed in, have the admin sign out and sign in again to refresh the JWT.

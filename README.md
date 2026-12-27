# PixelMart (Server)
API for a multi-vendor digital product marketplace.

**Live URL:** add after deployment

## Features
- Better Auth (email/password, Google) with Buyer, Seller, Admin roles
- Product search, filters, sorting and pagination
- Seller application and admin approval

## Packages
express, mongodb, better-auth, cors, dotenv

## Auth verification
`verifyToken` reads the Better Auth session cookie with `auth.api.getSession`.
Missing or expired sessions get 401; blocked users and wrong roles get 403.

## Run
Copy `.env.example` to `.env`, then `npm install && npm run dev`.

## Payment
SSLCommerz sandbox payments are validated on the server before an order is marked paid.

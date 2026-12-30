# ShopEase — Full-Stack E-Commerce Application

ShopEase is a complete e-commerce web application with a customer storefront and an
admin dashboard. It uses **React** for the frontend and **FastAPI** with **SQLAlchemy**
for the backend. All data comes from the real database: no mock data, no fake payment
success.

---

## Features

### Customer storefront
- Register, log in, log out, forgot password and reset password (JWT + bcrypt)
- Home page with hero, categories, featured products and newsletter signup
- Catalogue of **104 products** in 6 categories with real images
- Search, category and price filters, sorting and pagination
- Product details with gallery, stock status, reviews and rating summary
- Persistent cart (guest cart merges when you log in), stock limits checked
- Wishlist with add, remove and move to cart
- Coupons: apply, validate and remove
- Checkout with delivery address, coupon and **Cash on Delivery**
- Order confirmation, order history, order details and tracking timeline
- Cancel an order before it ships (stock is restored)
- Product reviews: create, edit and delete your own review
- In-app notifications with unread count and mark-as-read
- Profile update and password change
- Responsive layout with dark mode

### Admin dashboard
- Dashboard statistics and charts (revenue, orders by status, low stock)
- Order management with status flow: `Pending → Confirmed → Processing → Shipped → Delivered`
  and cancellation with restock + tracking events
- Product management: create, edit, delete, image upload (type and size checked)
- Category management: create, edit, delete
- Inventory view with low-stock and out-of-stock filters and quick stock update
- Customer list, customer detail, activate and deactivate accounts
- Coupon management: create, edit, deactivate, delete
- Reports: sales over time, top products, sales by category, order status breakdown

### Roles
- **Customer**: shop, cart, wishlist, checkout, orders, reviews, profile.
- **Administrator**: everything above plus the admin dashboard and management pages.
- The backend enforces permissions on every admin endpoint. The frontend only hides
  the admin links.

---

## Tech stack

| Part | Tools |
| --- | --- |
| Frontend | React 19, React Router DOM 7, Axios, React Context API, Vite 6, HTML5, CSS3, Recharts, Lucide icons |
| Backend | FastAPI, SQLAlchemy 2, Pydantic, PyJWT, bcrypt, Uvicorn |
| Database | SQLite by default, PostgreSQL compatible (`psycopg` 3) |
| Payments | Cash on Delivery (default), optional Stripe Checkout (test or live keys) |
| Tests | pytest + FastAPI TestClient (httpx) |

---

## Project structure

```
ShopEase/
├── amplify.yml                 AWS Amplify Hosting build settings (frontend)
├── AWS_DEPLOY.md               Step-by-step AWS deployment guide
├── backend/
│   ├── main.py                 FastAPI app, CORS, static files, router registration
│   ├── config.py               Environment settings (.env)
│   ├── database.py             Engine, session and table creation
│   ├── seed.py                 Script to create and seed the database
│   ├── requirements.txt
│   ├── Dockerfile              Container image for Elastic Beanstalk / ECS
│   ├── .dockerignore
│   ├── .env.example            Environment template (copy to .env)
│   ├── data/seed_products.json Seed catalogue used by the seed service
│   ├── models/                 SQLAlchemy models (users, catalog, cart, orders, engagement)
│   ├── schemas/                Pydantic request and response schemas
│   ├── routers/                API endpoints (auth, products, cart, checkout, admin, ...)
│   ├── services/               Business logic (orders, coupons, analytics, email, Stripe)
│   ├── utils/                  Security (JWT, bcrypt), dependencies, validators
│   ├── scripts/prepare_seed_data.py  Rebuild seed data and images from DummyJSON
│   ├── static/products/        104 seeded product images
│   ├── static/uploads/         Admin-uploaded product images (runtime)
│   └── tests/                  API integration tests
└── frontend/
    ├── index.html
    ├── package.json
    ├── vite.config.js          Dev server and /api, /static proxy to port 8000
    ├── .env.example
    └── src/
        ├── App.jsx             All routes
        ├── components/         Navbar, Footer, ProductCard, Modal, ... 
        ├── context/            Auth, Cart, Wishlist, Theme, Toast
        ├── hooks/              Small reusable hooks
        ├── layouts/            MainLayout, AdminLayout
        ├── pages/              Storefront pages
        ├── pages/admin/        Admin pages
        ├── services/           Axios API clients
        ├── styles/             CSS modules (base, components, shop, account, admin)
        └── utils/format.js     Currency and date formatting
```

---

## Run locally

Requirements: **Python 3.11+**, **Node.js 18+** (tested with Python 3.14 and Node 24).

### 1. Backend (terminal 1)

```bash
cd backend
python -m venv .venv
# Windows (PowerShell):  .venv\Scripts\Activate.ps1
# Windows (Git Bash):    source .venv/Scripts/activate
# macOS / Linux:         source .venv/bin/activate
pip install -r requirements.txt
copy .env.example .env        # macOS/Linux: cp .env.example .env
python -m uvicorn main:app --reload --port 8000
```

- API base: <http://localhost:8000/api>
- Swagger docs: <http://localhost:8000/docs>
- The database (`backend/shopease.db`) is created and seeded on first start when
  `SEED_ON_STARTUP=true`. Existing data is never overwritten.
- To seed manually: `python seed.py`.

### 2. Frontend (terminal 2)

```bash
cd frontend
npm install
npm run dev
```

Open **<http://localhost:5173>**. The Vite dev server sends `/api` and `/static`
requests to `http://localhost:8000`.

Production build: `npm run build` (output in `frontend/dist/`), preview with
`npm run preview` (port 4173).

### Demo accounts (development seed only)

| Role | Email | Password |
| --- | --- | --- |
| Administrator | `admin@shopease.com` | `Admin@123` |
| Customer | `demo@shopease.com` | `Demo@123` |

### Demo coupons

| Code | Rule |
| --- | --- |
| `WELCOME10` | 10% off, max $20 off, minimum spend $50 |
| `SAVE20` | 20% off, max $50 off, minimum spend $150 |
| `FLAT15` | $15 off orders of $100 or more |
| `EXPIRED10` | Expired on purpose, to test coupon rejection |

Delivery is free for orders of $100 or more. Below that, a delivery fee of $9.99
applies. Both values are configurable in `backend/.env`.

---

## Environment variables (`backend/.env`)

| Variable | Purpose | Default |
| --- | --- | --- |
| `APP_ENV` | Environment name | `development` |
| `FRONTEND_URL` | Frontend origin used in reset links and Stripe redirects | `http://localhost:5173` |
| `CORS_ORIGINS` | Comma-separated allowed origins | `http://localhost:5173,http://127.0.0.1:5173` |
| `SECRET_KEY` | JWT signing key. **Change this for production.** | example value |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | Login token lifetime | `1440` |
| `DATABASE_URL` | Database URL. Omit to use SQLite `backend/shopease.db` | SQLite |
| `LOW_STOCK_THRESHOLD` | Stock level that counts as low stock | `5` |
| `FREE_DELIVERY_THRESHOLD` | Free delivery from this order subtotal | `100` |
| `DELIVERY_FEE` | Delivery fee for smaller orders | `9.99` |
| `SEED_ON_STARTUP` | Seed demo data when the database is empty | `true` |
| `MAX_UPLOAD_MB` | Maximum product image size | `5` |
| `EXPOSE_RESET_TOKEN` | Also return the reset link in the API response. **Set `false` in production.** | `true` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Optional email sending for password reset | empty |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Optional Stripe Checkout | empty |

Frontend variables (`frontend/.env.local`, optional for local development):

| Variable | Purpose |
| --- | --- |
| `VITE_API_BASE_URL` | API base URL, default `/api` |
| `VITE_API_ORIGIN` | Backend origin for `/static` images in production |

---

## Online payments (optional)

Cash on Delivery works out of the box. Card payment uses real **Stripe Checkout**
and is enabled only when `STRIPE_SECRET_KEY` is set in `backend/.env`:

1. Add your Stripe test secret key (`sk_test_...`) to `backend/.env`.
2. Restart the backend.
3. At checkout, the customer is redirected to Stripe. The order is marked paid only
   after Stripe confirms the payment (`/api/checkout/verify-payment` or webhook).

When no Stripe key is set, the backend rejects online payment requests with a clear
error. It never shows a fake payment success. See `services/stripe_service.py` for
webhook setup notes.

## Password reset

- In development (`EXPOSE_RESET_TOKEN=true`) the API response includes the reset
  link, so you can test the flow without email.
- In production set `EXPOSE_RESET_TOKEN=false` and configure SMTP. The reset link is
  then delivered by email only. Reset tokens are single-use and expire.

## PostgreSQL

SQLite is the default for local use. To use PostgreSQL:

1. Create a database, for example `shopease`.
2. Set in `backend/.env`:
   `DATABASE_URL=postgresql://shopease:your_password@localhost:5432/shopease`
3. Start the backend. Tables and seed data are created automatically.

## API overview

All routes are under `/api`. Interactive documentation: <http://localhost:8000/docs>.

| Area | Endpoints |
| --- | --- |
| Auth | `POST /auth/register`, `/auth/login`, `/auth/logout`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/change-password`, `GET /auth/me`, `PUT /auth/profile` |
| Catalogue | `GET /products`, `GET /products/{id}`, `GET /products/{id}/related`, `GET/POST/PUT/DELETE /categories` and `/categories/{id}`, `GET /config` |
| Cart | `GET /cart`, `POST /cart/items`, `PUT /cart/items/{id}`, `DELETE /cart/items/{id}`, `DELETE /cart` |
| Wishlist | `GET /wishlist`, `POST /wishlist/{product_id}`, `DELETE /wishlist/{product_id}` |
| Reviews | `GET/POST /products/{id}/reviews`, `PUT/DELETE /reviews/{id}` |
| Checkout | `GET /checkout/summary`, `POST /checkout/apply-coupon`, `POST /checkout/place-order`, `POST /checkout/verify-payment` |
| Orders | `GET /orders`, `GET /orders/{id}`, `GET /orders/{id}/track`, `POST /orders/{id}/cancel` |
| Notifications | `GET /notifications`, `PATCH /notifications/{id}/read`, `POST /notifications/read-all` |
| Newsletter | `POST /newsletter/subscribe` |
| Admin | `GET /admin/dashboard`, `GET /admin/analytics`, `GET /admin/orders`, `PATCH /admin/orders/{id}/status`, `POST/PUT/DELETE /products` (admin only), `GET /admin/inventory`, `PATCH /admin/inventory/{id}`, `GET /admin/customers`, `PATCH /admin/customers/{id}/status`, `GET/POST/PUT/DELETE /admin/coupons`, `POST /admin/uploads/product-image` |
| Health | `GET /health` |

Protected routes need the header `Authorization: Bearer <access_token>`. Admin
routes also need an administrator account.

---

## Tests

The backend has integration tests that run against a separate temporary SQLite
database (`backend/test_shopease.db`, deleted after the run). They do not touch your
development database.

```bash
cd backend
python -m pytest -q
```

Last run result: **8 passed** (the full customer, admin, order, review and coupon
flows). The only warning is a Starlette deprecation notice about the test client on
Python 3.14.

The frontend production build was checked with `npm run build` (passes; Vite warns
about chunk size, which is a size hint only).

---

## Deploy to AWS

This repository includes files for an AWS deployment:

- `amplify.yml` builds and hosts the React frontend on **AWS Amplify Hosting**.
- `backend/Dockerfile` and `backend/.dockerignore` build the API image for
  **AWS Elastic Beanstalk** (Docker platform) or ECS.
- The database runs on **Amazon RDS for PostgreSQL**.

See [`AWS_DEPLOY.md`](AWS_DEPLOY.md) for the full guide: RDS setup, backend
environment variables, CORS, HTTPS, Amplify build settings, checks and cleanup.
The guide is prepared, but it has not been deployed to AWS yet.

---

## Notes and limitations

- Product data and images come from [DummyJSON](https://dummyjson.com/docs/products)
  and are stored locally in `backend/data/seed_products.json` and
  `backend/static/products/`, so the app works without network access.
  `python scripts/prepare_seed_data.py` rebuilds them.
- Admin reports show product revenue by category and order totals separately. They
  can differ because order totals include delivery fees and coupon discounts.
- Uploaded images are saved in `backend/static/uploads/`. Use object storage (for
  example S3) for production deployments.
- Before a public deployment: set a strong `SECRET_KEY`, set `EXPOSE_RESET_TOKEN=false`,
  use PostgreSQL, configure CORS for your frontend origin, and serve the frontend
  over HTTPS.

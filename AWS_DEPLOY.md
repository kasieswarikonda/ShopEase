# Deploy ShopEase to AWS

This guide deploys ShopEase to AWS with three managed parts:

| Part | AWS service | What it does |
| --- | --- | --- |
| Frontend (React + Vite) | AWS Amplify Hosting | Builds `frontend/`, hosts `frontend/dist`, gives HTTPS and a CDN |
| Backend (FastAPI) | AWS Elastic Beanstalk (Docker platform) | Runs the image from `backend/Dockerfile` behind a load balancer |
| Database | Amazon RDS for PostgreSQL | Managed PostgreSQL. The app already supports it with `DATABASE_URL` |

Files added for this setup:

- `backend/Dockerfile` — API image. Listens on `PORT` (8080 by default), trusts proxy headers.
- `backend/.dockerignore` — keeps `.env`, local databases and runtime uploads out of the image.
- `amplify.yml` — builds the frontend and publishes `frontend/dist`.

> These AWS resources cost money. Prices change, so check the AWS pricing page.
> Section 8 shows how to delete everything when you are done.

## Before you start

- An AWS account with billing enabled.
- AWS CLI v2 and the Elastic Beanstalk CLI (`pip install awsebcli`), or use the
  Elastic Beanstalk console (section 2).
  If `awsebcli` does not install on your Python version, use a Python 3.12
  virtual environment for it, or use the console upload method.
- Use the **same AWS region** for Elastic Beanstalk and RDS, and keep both in the
  default VPC. This makes the network connection simple.
- **Commit the new files before you deploy.** Elastic Beanstalk deploys committed
  files from Git.

---

## 1. Create the database on Amazon RDS

In the RDS console:

1. **Databases → Create database**.
2. **Standard create → PostgreSQL**.
3. Template: **Free tier** if your account offers it, otherwise **Dev/Test**.
4. DB instance identifier: `shopease-db`.
5. Credentials: master username `shopease`. Set a password and save it.
6. Instance class: `db.t4g.micro` or `db.t3.micro`.
7. Connectivity: **Default VPC**, **Public access: No**.
8. VPC security group: **Create new** and name it `shopease-rds-sg`.
9. Expand **Additional configuration** and set **Initial database name** to `shopease`.
10. Create the database. Wait until the status is **Available**.

Copy the **endpoint**, for example
`shopease-db.xxxx.us-east-1.rds.amazonaws.com`.

Your database URL is:

```text
postgresql://shopease:YOUR_PASSWORD@YOUR_RDS_ENDPOINT:5432/shopease
```

`config.py` URL-encodes a plain password for you. If the password contains `%`,
change the password or encode the special characters yourself.

---

## 2. Deploy the backend to Elastic Beanstalk

From the `backend` folder in Git Bash:

```bash
cd backend
eb init -p docker shopease-api --region us-east-1
eb create shopease-api-env --elb-type application
```

- Use the same region as RDS.
- The first run asks for your AWS credentials (or run `aws configure` first).
- `--elb-type application` creates a load balancer. You need it for HTTPS in section 5.
- Elastic Beanstalk gives the container `PORT=8080`. The Dockerfile uses that value.
- The default health check path `/` returns HTTP 200 from the API.

When the environment is ready, check the URL with `eb status` or `eb open`, then
test `http://YOUR_EB_URL/api/health`.

### Set environment variables

```bash
eb setenv \
  APP_ENV=production \
  SECRET_KEY="$(python -c 'import secrets; print(secrets.token_urlsafe(48))')" \
  DATABASE_URL="postgresql://shopease:YOUR_PASSWORD@YOUR_RDS_ENDPOINT:5432/shopease" \
  SEED_ON_STARTUP=true \
  EXPOSE_RESET_TOKEN=false \
  CORS_ORIGINS="https://YOUR_AMPLIFY_DOMAIN" \
  FRONTEND_URL="https://YOUR_AMPLIFY_DOMAIN"
```

- You get `YOUR_AMPLIFY_DOMAIN` in section 3. You can set the last two variables
  again after the Amplify app exists (section 4).
- `SEED_ON_STARTUP=true` creates the tables and seed data on the first start:
  6 categories, 104 products, coupons and the demo accounts.
- `EXPOSE_RESET_TOKEN=false` stops the API from returning password reset links in
  responses. Configure SMTP if you want reset emails.
- After the first start works, run `eb setenv SEED_ON_STARTUP=false`. Then change
  the demo admin password (`admin@shopease.com`) in the app profile page.

### Allow Elastic Beanstalk to reach RDS

1. Open **EC2 → Security groups** and select `shopease-rds-sg`.
2. **Inbound rules → Edit inbound rules → Add rule**.
3. Type: **PostgreSQL** (port 5432).
4. Source: the security group that Elastic Beanstalk created for your environment.
   Its name starts with `awseb-e-` and ends with `AWSEBSecurityGroup`.
5. Save the rule.

### Deploy new code later

Commit your changes first, then run from the `backend` folder:

```bash
eb deploy
```

### Without the EB CLI

Use the Elastic Beanstalk console: **Create application → Create environment →
Web server environment → Platform: Docker**. Zip the `backend` folder (leave out
`.env`, `.venv` and `*.db` files) and upload the zip. Add the environment
variables under **Configuration → Environment properties**.

---

## 3. Deploy the frontend to AWS Amplify Hosting

1. Open **AWS Amplify → Create new app → Hosting → GitHub**.
2. Authorize GitHub and select the repository `kasieswarikonda/ShopEase`,
   branch `main`.
3. Amplify reads `amplify.yml` from the repository root. The build runs
   `cd frontend && npm ci`, then `cd frontend && npm run build`, and publishes
   `frontend/dist`. Accept the detected settings.
4. Add environment variables under **App settings → Environment variables**:
   - `VITE_API_BASE_URL` = `https://YOUR_API_DOMAIN/api` (see section 5), or
     `http://YOUR_EB_URL/api` for a first test.
   - `VITE_API_ORIGIN` = `https://YOUR_API_DOMAIN` (see section 5), or
     `http://YOUR_EB_URL` for a first test.
5. Add a rewrite rule so page refresh works on React Router URLs such as
   `/products/12`, `/orders` and `/admin`:
   **App settings → Rewrites and redirects → Add rule**
   - Source: `</^[^.]+$/>`
   - Target: `/index.html`
   - Type: `200 (Rewrite)`
6. Save and deploy. Copy the app URL, for example
   `https://main.XXXXXXXXXX.amplifyapp.com`.

Notes:

- Static asset paths such as `/assets/index-abc.js` contain a dot, so they are
  served as files and are not rewritten.
- The Amplify site is HTTPS only. The browser blocks HTTPS pages from calling an
  HTTP API (mixed content). Finish section 5 before you share the Amplify link.

---

## 4. Connect the frontend and the backend (CORS)

Tell the backend which frontend origin is allowed. Use the Amplify URL from
section 3, then run from the `backend` folder:

```bash
eb setenv \
  CORS_ORIGINS="https://main.XXXXXXXXXX.amplifyapp.com" \
  FRONTEND_URL="https://main.XXXXXXXXXX.amplifyapp.com"
```

Elastic Beanstalk restarts the application with the new values. `CORS_ORIGINS`
takes a comma-separated list if you use more than one origin.

---

## 5. Add HTTPS to the backend

A page on HTTPS cannot call an HTTP API. So the API needs HTTPS too.

You need a domain name that you control, for example `your-domain.com`. The API
will use the host `api.your-domain.com`.

1. **AWS Certificate Manager (ACM)** in the same region as Elastic Beanstalk:
   **Request a certificate → Request a public certificate**, add
   `api.your-domain.com`, choose **DNS validation**, and create the CNAME record
   it shows in your DNS provider (Route 53 or your registrar). Wait until the
   certificate status is **Issued**.
2. **Elastic Beanstalk console → your environment → Configuration → Load
   balancer → Edit listeners.** Add a listener:
   - Port `443`, Protocol `HTTPS`
   - SSL certificate: your ACM certificate
   - Default action: forward to the same process and port as the port 80 listener
     (usually port `80`).
3. Point DNS to the environment's load balancer: in Route 53 (or your registrar)
   create an alias or CNAME record for `api.your-domain.com` that points to the
   Elastic Beanstalk load balancer.
4. In **Amplify → App settings → Environment variables**, change:
   - `VITE_API_BASE_URL` = `https://api.your-domain.com/api`
   - `VITE_API_ORIGIN` = `https://api.your-domain.com`

   Then redeploy the Amplify app so the new values are built into the frontend.
5. Update the backend CORS origin if you also attach a custom domain to Amplify
   (for example `https://shop.your-domain.com`):

```bash
eb setenv \
  CORS_ORIGINS="https://main.XXXXXXXXXX.amplifyapp.com,https://shop.your-domain.com" \
  FRONTEND_URL="https://shop.your-domain.com"
```

**No domain yet?** You can put an Amazon CloudFront distribution in front of the
Elastic Beanstalk load balancer instead. CloudFront gives HTTPS on its own
`dxxxx.cloudfront.net` name with the default certificate. Set the Amplify
variables to that CloudFront name, and set `CORS_ORIGINS` to your Amplify URL.

---

## 6. Check the deployment

- `https://YOUR_API_DOMAIN/api/health` returns `{"status":"ok",...}`.
- `https://YOUR_API_DOMAIN/docs` opens the API documentation.
- The Amplify site loads products and product images.
- Register or log in as `demo@shopease.com` / `Demo@123`, add to cart, apply
  `WELCOME10`, place a Cash on Delivery order, and see it under **Orders**.
- Log in as `admin@shopease.com` / `Admin@123`, open the dashboard, add a product
  and update an order status.
- Change the admin password, then run `eb setenv SEED_ON_STARTUP=false`.

## 7. Optional services

- **Card payments:** set `STRIPE_SECRET_KEY` (start with a `sk_test_...` key) on
  Elastic Beanstalk. With no key, only Cash on Delivery is available. Keep
  `FRONTEND_URL` set correctly; Stripe returns the customer to that URL.
- **Password reset emails:** set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
  `SMTP_PASSWORD`, `SMTP_FROM`. With `EXPOSE_RESET_TOKEN=false` and no SMTP, the
  reset link is not shown to the user.

Set them with `eb setenv NAME=value ...`.

## 8. Uploaded images and storage

- The 104 seeded product images are in `backend/static/products/`. They are part
  of the Docker image and are served from `/static/products/...`.
- Admin image uploads are saved to `backend/static/uploads/` inside the
  container. On Elastic Beanstalk, that disk is temporary: uploaded files are
  lost on a new deployment or when the instance is replaced, and they are not
  shared between instances.
- Before relying on admin uploads in production, move them to **Amazon S3** or
  mount **Amazon EFS**. Seeded images and the database are not affected.

## 9. Delete the resources when done

- Elastic Beanstalk: `eb terminate shopease-api-env` (deletes the environment,
  load balancer and instances).
- RDS: delete `shopease-db` (turn off deletion protection first if it is on).
- Amplify: **App settings → General settings → Delete app**.
- Remove the ACM certificate and DNS records if you no longer need them.

## Test the backend image locally

With Docker or Podman installed (no AWS account needed):

```bash
cd backend
docker build -t shopease-api:local .
docker run --rm -p 8010:8080 --name shopease-api-local shopease-api:local
```

Open <http://localhost:8010/api/health> and <http://localhost:8010/docs>.
Without environment variables the container uses a temporary SQLite database and
seeds it on first start. Replace `docker` with `podman` if you use Podman.

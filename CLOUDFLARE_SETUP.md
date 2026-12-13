# Cloudflare Pages, DNS & Email Routing Cutover Guide (`trinhnx.dev`)

This repository (`github.com/trinhnx/trinhnx.dev`) is built with **Astro 5** and ready for **Cloudflare Pages**.

---

## Step 1: Move `trinhnx.dev` DNS from Porkbun to Cloudflare (Keep Porkbun as Registrar)

1. Log in to [dash.cloudflare.com](https://dash.cloudflare.com) → **Add a domain** → enter `trinhnx.dev` → choose the **Free** plan.
2. Cloudflare will scan your existing DNS records and assign you **two Cloudflare nameservers** (e.g., `<name1>.ns.cloudflare.com`, `<name2>.ns.cloudflare.com`).
3. Log in to [Porkbun Domain Management](https://porkbun.com/account/domainsSpeedy) → find `trinhnx.dev` → click **NS (Authoritative Nameservers)** → replace the 4 `*.ns.porkbun.com` entries with the 2 Cloudflare nameservers and save.

---

## Step 2: Deploy the Site to Cloudflare Pages

You have two ways to deploy:

### Option A — Automatic Git Deployments (Recommended)
1. In the Cloudflare dashboard, go to **Compute (Workers & Pages)** → **Create** → **Pages** → **Import an existing Git repository**.
2. Select **`trinhnx/trinhnx.dev`**.
3. Configure the build settings:
   - **Framework preset:** `Astro`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
4. Click **Save and Deploy**. Every future `git push origin main` will automatically build and publish in ~25 seconds, and pull requests will get preview URLs.

### Option B — Direct CLI Deployment via Wrangler
From `/home/trinh/hobby/github-pages/trinhnx.dev`:
```bash
npx wrangler login
npx wrangler pages project create trinhnx-dev --production-branch main
npm run build
npx wrangler pages deploy dist --project-name trinhnx-dev
```

---

## Step 3: Attach `trinhnx.dev` Custom Domain to Cloudflare Pages

1. Inside your **`trinhnx-dev`** Cloudflare Pages project, open the **Custom domains** tab.
2. Click **Set up a custom domain** → enter `trinhnx.dev` → confirm (Cloudflare automatically replaces the old GitHub Pages `A`/`AAAA` records with a proxied `CNAME` to `trinhnx-dev.pages.dev`).
3. Repeat for `www.trinhnx.dev`.

---

## Step 4: Turn on Cloudflare Email Routing (`hi@trinhnx.dev` & `support@trinhnx.dev`)

1. In the Cloudflare dashboard, select the **`trinhnx.dev`** zone → **Email** → **Email Routing**.
2. Click **Get started**:
   - Add destination address: `trinhnx.vnu@gmail.com` (click the verification link sent to your Gmail).
   - Add custom addresses:
     - `hi@trinhnx.dev` → forward to `trinhnx.vnu@gmail.com`
     - `support@trinhnx.dev` → forward to `trinhnx.vnu@gmail.com`
   - Click **Enable Email Routing** so Cloudflare automatically adds the `MX` and `SPF` DNS records.

---

## Step 5: Retire Old GitHub Pages on `chris-app-developer/.github`

Once `https://trinhnx.dev` shows `server: cloudflare` in response headers:
```bash
gh api -X DELETE repos/chris-app-developer/.github/pages
```
(Your old Play Store / App Store URLs `https://trinhnx.dev/apps/audiometer/privacy.html` and `https://trinhnx.dev/apps/audiometer/terms.html` continue working seamlessly on Cloudflare Pages.)

---

## Step 6: View Counter & Stats (D1 + Pages Functions)

The site tracks pageviews in Cloudflare D1 (`pageviews` table: one row per day x path x country, dates in UTC+7) and exposes:

- `POST /api/track` - counts a pageview and returns the public total (called by `/views.js`).
- `GET /stats` - private dashboard (HTTP Basic auth). Username is ignored; the password is `STATS_KEY`.

### One-time setup

1. Create the database (already done; id lives in `wrangler.jsonc` as binding `DB`):
   ```bash
   npx wrangler d1 create trinhnx-dev
   ```
2. Apply the schema:
   ```bash
   npx wrangler d1 execute trinhnx-dev --remote --file migrations/0001_init.sql
   ```
3. Set the stats password as a Pages secret:
   ```bash
   npx wrangler pages secret put STATS_KEY --project-name trinhnx-dev
   ```
4. For local development, create a gitignored `.dev.vars` next to `wrangler.jsonc`:
   ```
   STATS_KEY=your-local-key
   ```

### Deploy

```bash
npm run build
npx wrangler pages deploy dist --project-name trinhnx-dev
```

Pages Functions in `functions/` are bundled automatically from `dist` deploys. Open `https://trinhnx.dev/stats` and enter any username plus `STATS_KEY` as the password.

### Abuse limits

The Functions enforce their own bounds: the tracking body is capped at 4 KB, new `pageviews` rows are capped at 2,000 per day (known rows always keep counting), and `/stats` refuses `STATS_KEY` values shorter than 16 characters with a 404.

A hard per-client rate limit is not enforceable in code on the Pages free tier (`ratelimits` bindings are not supported by Pages), so add it at the edge:

1. Cloudflare dashboard -> `trinhnx.dev` zone -> **Security -> WAF -> Rate limiting rules**.
2. Rule 1: path equals `/api/track`, 60 requests per minute per IP, action *Block*.
3. Rule 2: path equals `/stats`, 10 requests per minute per IP, action *Block*.

The Functions also honour `TRACK_LIMITER` / `STATS_LIMITER` bindings when a deployment provides them (they degrade to no limit otherwise).

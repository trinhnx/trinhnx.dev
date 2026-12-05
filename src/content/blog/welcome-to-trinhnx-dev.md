---
title: Rebuilding trinhnx.dev as a Product Hub on Cloudflare and Astro
description: Why I replaced a stock GitHub Pages template with an Astro site on Cloudflare Pages for shipping apps, packages, and technical notes.
pubDate: 2026-12-05
category: Products
tags:
  - cloudflare
  - astro
  - indie-dev
---

For a while, `trinhnx.dev` was just a stock Jekyll template sitting on GitHub Pages under a separate app-publisher organization. It worked as a placeholder for hosting mobile app legal pages, but it didn't reflect what I actually build or how I work.

### One Home Base for Code, Products, and Notes

As a software engineer building backend systems (Java/Spring), mobile apps (Flutter), and small utilities, I wanted `trinhnx.dev` to serve three concrete purposes:

1. **Product & App Showcase (`/apps`):** Every mobile app, open-source package, or utility gets a clean landing page—starting with [Audiometer](/apps/audiometer), [`flexible_tab_bar`](/apps/flexible-tab-bar), and [`lan-printer-server`](/apps/lan-printer-server).
2. **First-Class Store Compliance:** App stores require permanent, readable Privacy Policy and Terms of Service URLs. Instead of keeping those in a separate throwaway repo, they live right alongside each product (`/apps/audiometer/privacy.html` and `/apps/audiometer/terms.html`).
3. **Engineering & Tooling Notes (`/blog`):** Short, practical write-ups on libraries, architecture decisions, and tools I use day to day.

### Why Cloudflare + Astro

Keeping the domain registered at Porkbun while moving DNS, Email Routing (`hi@trinhnx.dev`, `support@trinhnx.dev`), and static hosting to **Cloudflare Pages** unlocks custom headers, instant branch previews, and easy subdomain routing whenever a new service or Cloudflare Worker needs to go live under `*.trinhnx.dev`.

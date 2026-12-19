import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const apps = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/apps' }),
  schema: z.object({
    title: z.string(),
    tagline: z.string(),
    category: z.enum(['Mobile App', 'Flutter Package', 'Developer Tool', 'Web Service']),
    status: z.enum(['Live', 'Beta', 'Open Source']),
    featured: z.boolean().default(true),
    order: z.number().default(1),
    repoUrl: z.string().url().optional(),
    storeUrl: z.string().url().optional(),
    packageUrl: z.string().url().optional(),
    liveUrl: z.string().url().optional(),
    hasLegalPages: z.boolean().default(false),
    icon: z.string().optional(),
  }),
});

const legal = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/legal' }),
  schema: z.object({
    appSlug: z.string(),
    appName: z.string(),
    docType: z.enum(['privacy', 'terms']),
    appVersion: z.string(),
    lastUpdated: z.string(),
    title: z.string(),
  }),
});

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    updatedDate: z.coerce.date().optional(),
    category: z.enum(['Engineering', 'Tools', 'Products']),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
  }),
});

export const collections = { apps, legal, blog };

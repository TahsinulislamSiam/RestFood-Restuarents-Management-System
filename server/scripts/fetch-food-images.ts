/**
 * Adds a real photo to every seeded menu item.
 *
 *   npx tsx scripts/fetch-food-images.ts        (run from server/)
 *
 * Looks up the dish's Wikipedia page, downloads its lead photo, stores it
 * under uploads/menu/ and saves the public URL on the menu item. Idempotent:
 * an item that already has an image is skipped.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { db } from '../src/prisma/db.js';
import { env } from '../src/config/env.js';

/** Menu item name → the Wikipedia article that has a good photo of it. */
const WIKI_TITLES: Record<string, string> = {
  'Chicken Soup': 'Chicken soup',
  'Crispy Spring Rolls': 'Spring roll',
  'Garlic Bread': 'Garlic bread',
  'Kacchi Biryani': 'Kacchi biryani',
  'Grilled Chicken': 'Roast chicken',
  'Beef Bhuna': 'Bhuna',
  'Vegetable Khichuri': 'Khichdi',
  'Lemon Iced Tea': 'Iced tea',
  'Mango Lassi': 'Lassi',
  'Mineral Water': 'Bottled water',
  'Firni': 'Phirni',
  'Chocolate Lava Cake': 'Molten chocolate cake',
};

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

type Thumbnail = { url: string; title: string };

async function thumbnailFor(title: string): Promise<Thumbnail | null> {
  const api =
    'https://en.wikipedia.org/w/api.php?action=query' +
    '&titles=' + encodeURIComponent(title) +
    '&prop=pageimages&piprop=thumbnail&pithumbsize=900&redirects=1&format=json';

  const response = await fetch(api, {
    headers: { 'User-Agent': 'RestFood dev seed script (local development)' },
  });
  if (!response.ok) return null;

  const data = (await response.json()) as {
    query?: { pages?: Record<string, { title?: string; thumbnail?: { source?: string } }> };
  };
  const pages = Object.values(data.query?.pages ?? {});
  for (const page of pages) {
    if (page.thumbnail?.source) return { url: page.thumbnail.source, title: page.title ?? title };
  }
  return null;
}

const EXT_BY_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

async function main() {
  const uploadRoot = path.resolve(process.cwd(), env.UPLOAD_DIR, 'menu');
  await mkdir(uploadRoot, { recursive: true });

  const items = await db.orm.public.MenuItem.all();
  let updated = 0;

  for (const item of items) {
    if (item.imageUrl) {
      console.log(`skip  ${item.name} (already has an image)`);
      continue;
    }

    const title = WIKI_TITLES[item.name];
    if (!title) {
      console.log(`skip  ${item.name} (no Wikipedia title mapped)`);
      continue;
    }

    const thumb = await thumbnailFor(title);
    if (!thumb) {
      console.log(`miss  ${item.name} → no photo on "${title}"`);
      continue;
    }

    const imageResponse = await fetch(thumb.url, {
      headers: { 'User-Agent': 'RestFood dev seed script (local development)' },
    });
    if (!imageResponse.ok) {
      console.log(`miss  ${item.name} → download failed (${imageResponse.status})`);
      continue;
    }

    const contentType = (imageResponse.headers.get('content-type') ?? '').split(';')[0];
    const ext = EXT_BY_TYPE[contentType];
    if (!ext) {
      console.log(`miss  ${item.name} → unexpected image type ${contentType}`);
      continue;
    }

    const bytes = Buffer.from(await imageResponse.arrayBuffer());
    const filename = `${slugify(item.name)}.${ext}`;
    await writeFile(path.join(uploadRoot, filename), bytes);

    const url = `${env.PUBLIC_API_URL.replace(/\/$/, '')}/uploads/menu/${filename}`;
    await db.orm.public.MenuItem.where({ id: item.id }).updateFirst({ imageUrl: url });

    updated += 1;
    console.log(`ok    ${item.name} ← ${thumb.title} (${Math.round(bytes.length / 1024)} kB)`);
  }

  console.log(`\n${updated} menu item(s) now have a photo.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.close();
  });

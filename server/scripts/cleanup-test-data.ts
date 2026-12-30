/**
 * One-off cleanup for rows left behind by the Module 3 smoke tests:
 * test categories (no delete endpoint exists) and the restaurant name the test
 * changes. Run with:  npx tsx scripts/cleanup-test-data.ts
 */
import { db } from '../src/prisma/db.js';

async function main() {
  const categories = await db.orm.public.Category.all();
  const testCategories = categories.filter((category) => category.name.startsWith('Test Category'));

  for (const category of testCategories) {
    // Items in a leftover test category would block the delete (onDelete: Restrict).
    await db.orm.public.MenuItem.where({ categoryId: category.id }).deleteAll();
    await db.orm.public.Category.where({ id: category.id }).deleteAll();
  }

  const info = await db.orm.public.RestaurantInfo.first();
  if (info && info.name.startsWith('RestFood Test')) {
    await db.orm.public.RestaurantInfo.where({ id: info.id }).updateFirst({
      name: 'RestFood',
      about: 'Fresh local food, ordered straight from your table.',
      address: 'House 12, Road 5, Dhanmondi, Dhaka',
      phone: '+8801700000000',
      openingHours: 'Every day 10:00 – 23:00',
      socialLinks: { facebook: 'https://facebook.com/restfood', website: 'https://restfood.example' },
    });
  }

  console.log(`Removed ${testCategories.length} test categories; restaurant info restored.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.close();
  });

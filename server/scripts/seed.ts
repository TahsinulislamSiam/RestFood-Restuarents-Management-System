import bcrypt from 'bcryptjs';
import { db } from '../src/prisma/db.js';
import { generateGuestToken, generateOrderCode, generateQrToken } from '../src/lib/tokens.js';

/**
 * Development seed.
 *
 *   npm run seed
 *
 * Idempotent: staff and menu rows are upserted by their natural keys, tables by
 * number. Deleting and re-creating the database is never required.
 */
const makeQrToken = () => generateQrToken();
const makeGuestToken = () => generateGuestToken();

async function main() {
  console.log('Seeding RestFood…');

  // ── Staff ────────────────────────────────────────────────────────────────
  const passwordHash = await bcrypt.hash('RestFood@123', 10);

  const staff = [
    { name: 'Restaurant Admin', email: 'admin@restfood.local', role: 'ADMIN' as const },
    { name: 'Reception Desk', email: 'reception@restfood.local', role: 'RECEPTIONIST' as const },
    { name: 'Head Chef', email: 'chef@restfood.local', role: 'CHEF' as const },
    { name: 'Helper One', email: 'helper@restfood.local', role: 'HELPER' as const },
  ];

  for (const member of staff) {
    const existing = await db.orm.public.Staff.where({ email: member.email }).first();
    if (existing) {
      await db.orm.public.Staff.where({ id: existing.id }).updateFirst({
        name: member.name,
        role: member.role,
        passwordHash,
        isActive: true,
      });
    } else {
      await db.orm.public.Staff.create({
        name: member.name,
        email: member.email,
        role: member.role,
        passwordHash,
      });
    }
  }
  console.log(`  staff: ${staff.length}`);

  // ── Tables (each gets a random QR token) ─────────────────────────────────
  const tables = [
    { number: 'T1', seats: 2, location: 'Window' },
    { number: 'T2', seats: 4, location: 'Window' },
    { number: 'T3', seats: 4, location: 'Center' },
    { number: 'T4', seats: 6, location: 'Center' },
    { number: 'T5', seats: 8, location: 'Terrace' },
  ];

  for (const table of tables) {
    const existing = await db.orm.public.Table.where({ number: table.number }).first();
    if (existing) {
      // Existing tables keep their printed QR token.
      await db.orm.public.Table.where({ id: existing.id }).updateFirst({
        seats: table.seats,
        location: table.location,
        isActive: true,
      });
    } else {
      await db.orm.public.Table.create({
        number: table.number,
        seats: table.seats,
        location: table.location,
        qrToken: makeQrToken(),
      });
    }
  }
  console.log(`  tables: ${tables.length}`);

  // ── Menu ─────────────────────────────────────────────────────────────────
  const menu: Array<{
    category: { name: string; slug: string; sortOrder: number };
    items: Array<{ name: string; description: string; price: string }>;
  }> = [
    {
      category: { name: 'Starters', slug: 'starters', sortOrder: 1 },
      items: [
        { name: 'Chicken Soup', description: 'Clear broth, shredded chicken, spring onion', price: '180.00' },
        { name: 'Crispy Spring Rolls', description: 'Four pieces, sweet chilli dip', price: '220.00' },
        { name: 'Garlic Bread', description: 'Toasted baguette with garlic butter', price: '150.00' },
      ],
    },
    {
      category: { name: 'Main Course', slug: 'main-course', sortOrder: 2 },
      items: [
        { name: 'Kacchi Biryani', description: 'Slow-cooked mutton biryani with borhani', price: '480.00' },
        { name: 'Grilled Chicken', description: 'Half chicken, lemon butter sauce, fries', price: '420.00' },
        { name: 'Beef Bhuna', description: 'Spicy slow-cooked beef with paratha', price: '520.00' },
        { name: 'Vegetable Khichuri', description: 'Rice and lentils with seasonal vegetables', price: '260.00' },
      ],
    },
    {
      category: { name: 'Drinks', slug: 'drinks', sortOrder: 3 },
      items: [
        { name: 'Lemon Iced Tea', description: 'Fresh lemon, mint', price: '120.00' },
        { name: 'Mango Lassi', description: 'Yoghurt, ripe mango', price: '160.00' },
        { name: 'Mineral Water', description: '500 ml bottle', price: '40.00' },
      ],
    },
    {
      category: { name: 'Desserts', slug: 'desserts', sortOrder: 4 },
      items: [
        { name: 'Firni', description: 'Chilled ground-rice pudding', price: '130.00' },
        { name: 'Chocolate Lava Cake', description: 'Served warm with vanilla ice cream', price: '250.00' },
      ],
    },
  ];

  let menuItemCount = 0;

  for (const group of menu) {
    const existingCategory = await db.orm.public.Category.where({ slug: group.category.slug }).first();
    const category = existingCategory
      ? await db.orm.public.Category.where({ id: existingCategory.id }).updateFirst({
          name: group.category.name,
          sortOrder: group.category.sortOrder,
          isActive: true,
        })
      : await db.orm.public.Category.create({
          name: group.category.name,
          slug: group.category.slug,
          sortOrder: group.category.sortOrder,
        });

    if (!category) throw new Error(`Could not upsert category ${group.category.slug}`);

    for (const [index, item] of group.items.entries()) {
      const existing = await db.orm.public.MenuItem
        .where({ categoryId: category.id, name: item.name })
        .first();

      if (existing) {
        await db.orm.public.MenuItem.where({ id: existing.id }).updateFirst({
          description: item.description,
          price: item.price,
          sortOrder: index,
          isAvailable: true,
        });
      } else {
        await db.orm.public.MenuItem.create({
          categoryId: category.id,
          name: item.name,
          description: item.description,
          price: item.price,
          sortOrder: index,
        });
      }
      menuItemCount += 1;
    }
  }
  console.log(`  menu: ${menu.length} categories, ${menuItemCount} items`);

  // ── Restaurant information (public page header) ───────────────────────────
  const existingInfo = await db.orm.public.RestaurantInfo.first();
  if (!existingInfo) {
    await db.orm.public.RestaurantInfo.create({
      name: 'RestFood',
      about: 'Fresh local food, ordered straight from your table.',
      address: 'House 12, Road 5, Dhanmondi, Dhaka',
      phone: '+8801700000000',
      openingHours: 'Every day 10:00 – 23:00',
      socialLinks: { facebook: 'https://facebook.com/restfood', website: 'https://restfood.example' },
    });
    console.log('  restaurant info: created');
  }

  // ── Demo order on table T1 (paid, waiting for the receptionist) ──────────
  const table = await db.orm.public.Table.where({ number: 'T1' }).first();
  const existingSession = table
    ? await db.orm.public.TableSession.where({ tableId: table.id, status: 'OPEN' }).first()
    : null;

  if (table && !existingSession) {
    const biryani = await db.orm.public.MenuItem.where({ name: 'Kacchi Biryani' }).first();
    const tea = await db.orm.public.MenuItem.where({ name: 'Lemon Iced Tea' }).first();

    if (biryani && tea) {
      const lineBiryani = '480.00';
      const lineTea = '240.00';
      const total = '720.00';

      await db.transaction(async (tx) => {
        const session = await tx.orm.public.TableSession.create({
          tableId: table.id,
          guestToken: makeGuestToken(),
          guestCount: 2,
        });

        const order = await tx.orm.public.Order.create({
          code: generateOrderCode(),
          sessionId: session.id,
          status: 'PAID',
          subtotal: total,
          serviceFee: '0.00',
          total,
          paidAt: new Date(),
        });

        await tx.orm.public.OrderItem.create({
          orderId: order.id,
          menuItemId: biryani.id,
          nameSnapshot: biryani.name,
          unitPrice: lineBiryani,
          quantity: 1,
          lineTotal: lineBiryani,
        });

        await tx.orm.public.OrderItem.create({
          orderId: order.id,
          menuItemId: tea.id,
          nameSnapshot: tea.name,
          unitPrice: '120.00',
          quantity: 2,
          lineTotal: lineTea,
        });

        await tx.orm.public.Payment.create({
          orderId: order.id,
          amount: total,
          method: 'ONLINE',
          status: 'PAID',
          gatewayTransactionId: `SEED-${order.code}`,
          paidAt: new Date(),
        });
      });

      console.log('  demo order: 1 paid order on T1');
    }
  }

  console.log('Seed complete.');
  console.log('Staff logins (dev only): admin@restfood.local / RestFood@123');
}

main()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await db.close();
  });

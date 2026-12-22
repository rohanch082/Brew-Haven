import crypto from 'node:crypto';
import { PrismaClient, type OrderStatus, type PaymentMethod } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

const u = (id: string) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=900&q=80`;

type AddOnKey = 'coffee' | 'tea' | 'mocktail' | 'shake' | 'snacks' | 'burger' | 'dessert' | 'combo';
type SeedSize = [name: string, price: number];
interface SeedItem {
  name: string;
  description: string;
  image: string;
  isVeg?: boolean;
  bestseller?: boolean;
  recommended?: boolean;
  iced?: boolean;
  prep?: number;
  sizes: SeedSize[];
  addOns?: AddOnKey;
}

const ADD_ON_SETS: Record<AddOnKey, [name: string, price: number][]> = {
  coffee: [
    ['Extra Espresso Shot', 40],
    ['Whipped Cream', 25],
    ['Hazelnut Syrup', 30],
    ['Extra Milk', 20],
  ],
  tea: [
    ['Extra Honey', 15],
    ['Extra Ginger', 10],
    ['Extra Cardamom', 10],
  ],
  mocktail: [
    ['Extra Mint', 10],
    ['Flavoured Syrup', 20],
    ['Extra Lime', 10],
  ],
  shake: [
    ['Whipped Cream', 25],
    ['Extra Ice Cream Scoop', 50],
    ['Chocolate Drizzle', 20],
  ],
  snacks: [
    ['Extra Cheese', 30],
    ['Cheesy Dip', 35],
    ['Extra Peri Peri', 15],
  ],
  burger: [
    ['Extra Cheese', 30],
    ['Extra Patty', 70],
    ['Extra Jalapeños', 20],
    ['Extra Toppings', 35],
  ],
  dessert: [
    ['Extra Ice Cream Scoop', 50],
    ['Chocolate Sauce', 20],
    ['Extra Toppings', 35],
  ],
  combo: [
    ['Extra Cheese', 30],
    ['Extra Dip', 25],
  ],
};

interface SeedCategory {
  name: string;
  description: string;
  items: SeedItem[];
}

const MENU: SeedCategory[] = [
  {
    name: 'Hot Coffee',
    description: 'Small-batch espresso, silky milk and slow mornings.',
    items: [
      {
        name: 'Signature Cappuccino',
        description: 'Double shot of our house espresso, steamed milk and a velvet layer of microfoam.',
        image: u('photo-1572442388796-11668a67e53d'),
        bestseller: true,
        recommended: true,
        prep: 6,
        sizes: [['Regular', 179], ['Medium', 209], ['Large', 239]],
        addOns: 'coffee',
      },
      {
        name: 'Classic Latte',
        description: 'Smooth espresso folded into gently steamed milk, finished with a thin foam cap.',
        image: u('photo-1461023058943-07fcbe16d735'),
        prep: 6,
        sizes: [['Regular', 189], ['Medium', 219], ['Large', 249]],
        addOns: 'coffee',
      },
      {
        name: 'Hazelnut Mocha',
        description: 'Rich dark chocolate, toasted hazelnut and espresso topped with cocoa dust.',
        image: u('photo-1578314675249-a6910f80cc4e'),
        bestseller: true,
        prep: 7,
        sizes: [['Regular', 229], ['Medium', 259], ['Large', 289]],
        addOns: 'coffee',
      },
      {
        name: 'Double Espresso',
        description: 'Two ristretto-style shots pulled from our medium-dark house blend. Bold and syrupy.',
        image: u('photo-1510707577719-ae7c14805e3a'),
        prep: 3,
        sizes: [['Regular', 129], ['Large', 159]],
        addOns: 'coffee',
      },
      {
        name: 'Filter Kaapi',
        description: 'South Indian decoction brewed slow, mixed with hot milk and a touch of jaggery.',
        image: u('photo-1509042239860-f550ce710b93'),
        recommended: true,
        prep: 5,
        sizes: [['Regular', 99], ['Large', 129]],
        addOns: 'coffee',
      },
    ],
  },
  {
    name: 'Cold Coffee',
    description: 'Slow-steeped, shaken and poured over ice.',
    items: [
      {
        name: 'Classic Cold Coffee',
        description: 'Creamy blended coffee with a deep roast flavour and a light chocolate finish.',
        image: u('photo-1517701604599-bb29b565090c'),
        iced: true,
        bestseller: true,
        prep: 7,
        sizes: [['Regular', 199], ['Large', 239]],
        addOns: 'coffee',
      },
      {
        name: 'Iced Caramel Latte',
        description: 'Chilled milk, double espresso and buttery caramel poured over crystal ice.',
        image: u('photo-1558857563-b371033873b8'),
        iced: true,
        prep: 6,
        sizes: [['Regular', 229], ['Large', 269]],
        addOns: 'coffee',
      },
      {
        name: 'Cold Brew Tonic',
        description: '18-hour cold brew, tonic water, orange peel and a sprig of rosemary.',
        image: u('photo-1517959105821-eaf2591984ca'),
        iced: true,
        bestseller: true,
        prep: 5,
        sizes: [['Regular', 249], ['Large', 289]],
        addOns: 'coffee',
      },
      {
        name: 'Thai Iced Coffee',
        description: 'Dark roast coffee, sweetened condensed milk and a pinch of cardamom over ice.',
        image: u('photo-1461023058943-07fcbe16d735'),
        iced: true,
        recommended: true,
        prep: 6,
        sizes: [['Regular', 219], ['Large', 259]],
        addOns: 'coffee',
      },
    ],
  },
  {
    name: 'Tea',
    description: 'Comforting chai, delicate greens and hand-picked leaves.',
    items: [
      {
        name: 'Masala Chai',
        description: 'Assam leaves simmered with ginger, green cardamom, clove and cinnamon.',
        image: u('photo-1544787219-7f47ccb76574'),
        bestseller: true,
        prep: 6,
        sizes: [['Regular', 89], ['Large', 119]],
        addOns: 'tea',
      },
      {
        name: 'Kashmiri Kahwa',
        description: 'Green tea with saffron, almond slivers, cinnamon and a hint of rose.',
        image: u('photo-1564890369478-c89ca6d9cde9'),
        recommended: true,
        prep: 6,
        sizes: [['Regular', 119], ['Large', 149]],
        addOns: 'tea',
      },
      {
        name: 'Earl Grey Brew',
        description: 'Bright bergamot-scented black tea, served with a slice of lemon.',
        image: u('photo-1597481499750-3e6b22637e12'),
        prep: 5,
        sizes: [['Regular', 129], ['Large', 159]],
        addOns: 'tea',
      },
      {
        name: 'Matcha Green Tea',
        description: 'Ceremonial-style matcha whisked with warm milk for an earthy, creamy cup.',
        image: u('photo-1515823064-d6e0c04616a7'),
        recommended: true,
        prep: 6,
        sizes: [['Regular', 199], ['Large', 229]],
        addOns: 'tea',
      },
    ],
  },
  {
    name: 'Mocktails',
    description: 'Zero-proof coolers shaken fresh to order.',
    items: [
      {
        name: 'Virgin Mojito',
        description: 'Fresh mint and lime muddled with cane sugar, soda and plenty of crushed ice.',
        image: u('photo-1551024709-8f23befc6f87'),
        iced: true,
        bestseller: true,
        prep: 5,
        sizes: [['Regular', 169]],
        addOns: 'mocktail',
      },
      {
        name: 'Blue Lagoon',
        description: 'Blue curaçao syrup, lemon, mint and sparkling soda for a bright, citrusy sip.',
        image: u('photo-1544145945-f90425340c7e'),
        iced: true,
        prep: 5,
        sizes: [['Regular', 179]],
        addOns: 'mocktail',
      },
      {
        name: 'Watermelon Basil Cooler',
        description: 'Cold-pressed watermelon, fresh basil and lime over sparkling water.',
        image: u('photo-1497534446932-c925b458314e'),
        iced: true,
        recommended: true,
        prep: 6,
        sizes: [['Regular', 189]],
        addOns: 'mocktail',
      },
      {
        name: 'Spiced Guava Chilli',
        description: 'Pink guava nectar, lime, black salt and a gentle chilli rim.',
        image: u('photo-1546171753-97d7676e4602'),
        iced: true,
        prep: 5,
        sizes: [['Regular', 169]],
        addOns: 'mocktail',
      },
    ],
  },
  {
    name: 'Shakes',
    description: 'Thick, cold and blended with premium ice cream.',
    items: [
      {
        name: 'Belgian Chocolate Shake',
        description: 'Belgian dark chocolate, vanilla ice cream and cold milk blended thick.',
        image: u('photo-1572490122747-3968b75cc699'),
        iced: true,
        bestseller: true,
        prep: 7,
        sizes: [['Regular', 239], ['Large', 289]],
        addOns: 'shake',
      },
      {
        name: 'Oreo Cookie Shake',
        description: 'Crushed chocolate cookies, vanilla ice cream and a whipped cream crown.',
        image: u('photo-1577805947697-89e18249d767'),
        iced: true,
        prep: 7,
        sizes: [['Regular', 229], ['Large', 279]],
        addOns: 'shake',
      },
      {
        name: 'Strawberry Cream Shake',
        description: 'Sweet strawberries, creamy vanilla ice cream and a soft whipped finish.',
        image: u('photo-1541658016709-82535e94bc69'),
        iced: true,
        prep: 7,
        sizes: [['Regular', 219], ['Large', 269]],
        addOns: 'shake',
      },
      {
        name: 'Salted Caramel Shake',
        description: 'Slow-cooked salted caramel folded through vanilla ice cream and cold milk.',
        image: u('photo-1579954115545-a95591f28bfc'),
        iced: true,
        recommended: true,
        prep: 7,
        sizes: [['Regular', 249], ['Large', 299]],
        addOns: 'shake',
      },
    ],
  },
  {
    name: 'Snacks',
    description: 'Crisp, cheesy and made for sharing.',
    items: [
      {
        name: 'Peri Peri Fries',
        description: 'Golden skin-on fries tossed in a smoky, fiery peri peri seasoning.',
        image: u('photo-1573080496219-bb080dd4f877'),
        bestseller: true,
        prep: 8,
        sizes: [['Regular', 149]],
        addOns: 'snacks',
      },
      {
        name: 'Cheesy Nachos',
        description: 'Crunchy corn tortilla chips loaded with cheddar sauce, salsa and jalapeños.',
        image: u('photo-1513456852971-30c0b8199d4d'),
        recommended: true,
        prep: 9,
        sizes: [['Regular', 199]],
        addOns: 'snacks',
      },
      {
        name: 'Garlic Bread with Cheese',
        description: 'Toasted sourdough brushed with garlic herb butter and melted mozzarella.',
        image: u('photo-1573140247632-f8fd74997d5c'),
        prep: 9,
        sizes: [['Regular', 169]],
        addOns: 'snacks',
      },
      {
        name: 'Paneer Tikka Bites',
        description: 'Charred cottage cheese cubes marinated in yoghurt and smoky spices.',
        image: u('photo-1567188040759-fb8a883dc6d8'),
        prep: 12,
        sizes: [['Regular', 229]],
        addOns: 'snacks',
      },
      {
        name: 'Smoky Chicken Wings',
        description: 'Oven-glazed wings with smoked paprika, honey and a cooling mint dip.',
        image: u('photo-1608039755401-742074f0548d'),
        isVeg: false,
        prep: 14,
        sizes: [['Regular', 279]],
        addOns: 'snacks',
      },
    ],
  },
  {
    name: 'Burgers & Sandwiches',
    description: 'Toasted buns, generous fillings and house-made sauces.',
    items: [
      {
        name: 'Classic Veg Burger',
        description: 'Crunchy garden patty, cheddar, lettuce and smoky tomato relish in a toasted bun.',
        image: u('photo-1520072959219-c595dc870360'),
        prep: 11,
        sizes: [['Regular', 189]],
        addOns: 'burger',
      },
      {
        name: 'Crispy Chicken Burger',
        description: 'Buttermilk-fried chicken thigh, slaw, pickles and chipotle mayo.',
        image: u('photo-1568901346375-23c9450c58cd'),
        isVeg: false,
        bestseller: true,
        prep: 13,
        sizes: [['Regular', 239]],
        addOns: 'burger',
      },
      {
        name: 'Paneer Makhani Burger',
        description: 'Tandoori paneer slab glazed in makhani sauce with onion and mint chutney.',
        image: u('photo-1550547660-d9450f859349'),
        recommended: true,
        prep: 12,
        sizes: [['Regular', 219]],
        addOns: 'burger',
      },
      {
        name: 'Grilled Cheese Sandwich',
        description: 'Three-cheese blend and herb butter grilled on thick sourdough slices.',
        image: u('photo-1528735602780-2552fd46c7af'),
        prep: 10,
        sizes: [['Regular', 199]],
        addOns: 'burger',
      },
      {
        name: 'Chicken Club Sandwich',
        description: 'Roast chicken, smoked bacon-style strips, egg and lettuce in triple-stacked toast.',
        image: u('photo-1553909489-cd47e0907980'),
        isVeg: false,
        prep: 12,
        sizes: [['Regular', 259]],
        addOns: 'burger',
      },
    ],
  },
  {
    name: 'Desserts',
    description: 'Patisserie-style sweets baked in small batches.',
    items: [
      {
        name: 'Molten Chocolate Brownie',
        description: 'Warm dark chocolate brownie with a gooey centre and vanilla bean ice cream.',
        image: u('photo-1606313564200-e75d5e30476c'),
        bestseller: true,
        prep: 8,
        sizes: [['Regular', 179]],
        addOns: 'dessert',
      },
      {
        name: 'New York Cheesecake',
        description: 'Dense baked cheesecake on a buttery biscuit crumb with berry compote.',
        image: u('photo-1571877227200-a0d98ea607e9'),
        recommended: true,
        prep: 5,
        sizes: [['Regular', 229]],
        addOns: 'dessert',
      },
      {
        name: 'Tiramisu Cup',
        description: 'Espresso-soaked ladyfingers layered with mascarpone cream and cocoa.',
        image: u('photo-1541599468348-e96984315921'),
        prep: 5,
        sizes: [['Regular', 219]],
        addOns: 'dessert',
      },
      {
        name: 'Butter Croissant',
        description: 'Flaky, laminated 24-layer croissant baked golden every morning.',
        image: u('photo-1555507036-ab1f4038808a'),
        prep: 4,
        sizes: [['Regular', 129]],
        addOns: 'dessert',
      },
    ],
  },
  {
    name: 'Combos',
    description: 'Thoughtfully paired favourites at a better price.',
    items: [
      {
        name: 'Coffee & Croissant Combo',
        description: 'Any regular hot coffee with a warm butter croissant — the classic cafe ritual.',
        image: u('photo-1495474472287-4d71bcdd2085'),
        bestseller: true,
        prep: 9,
        sizes: [['Regular', 279]],
        addOns: 'combo',
      },
      {
        name: 'Burger, Fries & Cola Combo',
        description: 'Classic veg burger, peri peri fries and a chilled cola.',
        image: u('photo-1571091718767-18b5b1457add'),
        recommended: true,
        prep: 14,
        sizes: [['Regular', 329]],
        addOns: 'combo',
      },
      {
        name: 'Crispy Chicken Meal',
        description: 'Crispy chicken burger, peri peri fries and a chilled cola.',
        image: u('photo-1561758033-d89a9ad46330'),
        isVeg: false,
        prep: 15,
        sizes: [['Regular', 389]],
        addOns: 'combo',
      },
      {
        name: 'Dessert Duo Combo',
        description: 'Molten brownie and a mini cheesecake slice with two spoons.',
        image: u('photo-1551024506-0bccd828d307'),
        prep: 10,
        sizes: [['Regular', 349]],
        addOns: 'combo',
      },
    ],
  },
];

function mulberry32(seed: number) {
  let value = seed;
  return () => {
    value |= 0;
    value = (value + 0x6d2b79f5) | 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

async function seed() {
  console.log('Seeding Brew Haven...');

  const [adminRole, staffRole] = await Promise.all([
    prisma.role.upsert({ where: { name: 'ADMIN' }, update: {}, create: { name: 'ADMIN', description: 'Cafe owner or manager with full access' } }),
    prisma.role.upsert({ where: { name: 'STAFF' }, update: {}, create: { name: 'STAFF', description: 'Counter and kitchen team member' } }),
  ]);

  const adminEmail = (process.env.ADMIN_EMAIL || 'admin@brewhaven.cafe').toLowerCase();
  const staffEmail = (process.env.STAFF_EMAIL || 'staff@brewhaven.cafe').toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || 'Admin@1234';
  const staffPassword = process.env.STAFF_PASSWORD || 'Staff@1234';

  const existingAdmin = await prisma.user.findUnique({ where: { email: adminEmail } });
  if (!existingAdmin) {
    await prisma.user.create({
      data: {
        name: process.env.ADMIN_NAME || 'Aarav Mehta',
        email: adminEmail,
        passwordHash: await bcrypt.hash(adminPassword, 12),
        roleId: adminRole.id,
      },
    });
  }
  const existingStaff = await prisma.user.findUnique({ where: { email: staffEmail } });
  if (!existingStaff) {
    await prisma.user.create({
      data: {
        name: process.env.STAFF_NAME || 'Riya Sharma',
        email: staffEmail,
        passwordHash: await bcrypt.hash(staffPassword, 12),
        roleId: staffRole.id,
      },
    });
  }

  await prisma.cafeSettings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      cafeName: 'Brew Haven',
      tagline: 'Specialty Coffee & Kitchen',
      address: '14, Maple Lane, Indiranagar, Bengaluru 560038',
      phone: '+91 98765 43210',
      email: 'hello@brewhaven.cafe',
      gstNumber: '29ABCDE1234F1Z5',
      gstPercent: 5,
      packagingCharge: 12,
      packagingEnabled: true,
      openingTime: '08:00',
      closingTime: '23:00',
      timezone: 'Asia/Kolkata',
      prepTimeMinutes: 15,
      dineInEnabled: true,
      parcelEnabled: true,
      payAtCounterEnabled: true,
      onlinePaymentEnabled: true,
      acceptOrders: true,
      couponsEnabled: true,
      razorpayKeyId: process.env.RAZORPAY_KEY_ID || null,
      publicBaseUrl: process.env.PUBLIC_APP_URL || null,
    },
  });

  for (let number = 1; number <= 12; number += 1) {
    await prisma.table.upsert({
      where: { number },
      update: {},
      create: { number, label: number <= 4 ? 'Window side' : number <= 8 ? 'Main floor' : 'Garden patio' },
    });
  }

  const existingCategories = await prisma.category.count();
  if (existingCategories === 0) {
    let categoryOrder = 0;
    for (const category of MENU) {
      categoryOrder += 1;
      const created = await prisma.category.create({
        data: {
          name: category.name,
          slug: category.name.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
          description: category.description,
          imageUrl: category.items[0]?.image ?? null,
          sortOrder: categoryOrder,
          isActive: true,
        },
      });
      let itemOrder = 0;
      for (const item of category.items) {
        itemOrder += 1;
        const basePrice = item.sizes[0]![1];
        await prisma.menuItem.create({
          data: {
            categoryId: created.id,
            name: item.name,
            description: item.description,
            imageUrl: item.image,
            basePrice,
            isVeg: item.isVeg ?? true,
            isBestseller: item.bestseller ?? false,
            isRecommended: item.recommended ?? false,
            isAvailable: true,
            isIced: item.iced ?? false,
            prepTimeMinutes: item.prep ?? 8,
            sortOrder: itemOrder,
            sizes: {
              create: item.sizes.map(([name, price], index) => ({
                name,
                price,
                isDefault: index === 0,
                sortOrder: index,
              })),
            },
            addOns: {
              create: (ADD_ON_SETS[item.addOns ?? 'coffee'] ?? []).map(([name, price], index) => ({
                name,
                price,
                isActive: true,
                sortOrder: index,
              })),
            },
          },
        });
      }
    }
  }

  const coupons = [
    {
      code: 'WELCOME10',
      description: '10% off your first Brew Haven order, up to ₹100.',
      type: 'PERCENT' as const,
      value: 10,
      minOrderAmount: 199,
      maxDiscount: 100,
      usageLimit: 500,
    },
    {
      code: 'BREW50',
      description: 'Flat ₹50 off on orders above ₹399.',
      type: 'FIXED' as const,
      value: 50,
      minOrderAmount: 399,
      maxDiscount: null,
      usageLimit: 200,
    },
    {
      code: 'SWEET20',
      description: '20% off desserts, up to ₹80.',
      type: 'PERCENT' as const,
      value: 20,
      minOrderAmount: 149,
      maxDiscount: 80,
      usageLimit: 100,
    },
  ];
  for (const coupon of coupons) {
    await prisma.coupon.upsert({ where: { code: coupon.code }, update: {}, create: coupon });
  }

  await prisma.$executeRawUnsafe('CREATE SEQUENCE IF NOT EXISTS "order_number_seq" START WITH 1000');

  const existingOrders = await prisma.order.count();
  if (existingOrders === 0) {
    console.log('Seeding 90 days of sample orders for analytics...');
    const items = await prisma.menuItem.findMany({
      include: { sizes: { orderBy: { sortOrder: 'asc' } }, addOns: { where: { isActive: true }, orderBy: { sortOrder: 'asc' } } },
      orderBy: { id: 'asc' },
    });
    const tables = await prisma.table.findMany({ orderBy: { number: 'asc' } });
    const weighted: typeof items = [];
    for (const item of items) {
      weighted.push(item);
      if (item.isBestseller) weighted.push(item);
    }
    const names = ['Ananya', 'Rohan', 'Meera', 'Kabir', 'Ishita', 'Dev', 'Sara', 'Arjun', 'Naina', 'Vivaan', 'Tara', 'Aditya'];

    const rand = mulberry32(20261220);
    const pick = <T,>(list: T[]): T => list[Math.floor(rand() * list.length)]!;
    const randomInt = (min: number, max: number) => Math.floor(rand() * (max - min + 1)) + min;

    let orderCounter = 0;
    let seededToday = 0;

    function buildOrderDraft(createdAt: Date, forcedStatus?: OrderStatus) {
      const orderType: 'DINE_IN' | 'PARCEL' = rand() < 0.62 ? 'DINE_IN' : 'PARCEL';
      const tableNumber = orderType === 'DINE_IN' ? pick(tables).number : null;
      const customerName = rand() < 0.75 ? pick(names) : null;
      const customerPhone = orderType === 'PARCEL' || rand() < 0.4 ? `9${String(randomInt(100000000, 999999999))}` : null;

      const lineCount = rand() < 0.55 ? 1 : rand() < 0.9 ? 2 : 3;
      const used = new Set<number>();
      const lines: {
        item: (typeof items)[number];
        size: (typeof items)[number]['sizes'][number];
        addOns: (typeof items)[number]['addOns'];
        quantity: number;
        sugarPreference: string | null;
        icePreference: string | null;
      }[] = [];
      for (let i = 0; i < lineCount; i += 1) {
        let item = pick(weighted);
        let guard = 0;
        while (used.has(item.id) && guard < 12) {
          item = pick(weighted);
          guard += 1;
        }
        used.add(item.id);
        const size = pick(item.sizes);
        const addOns = item.addOns.filter(() => rand() < 0.28).slice(0, 2);
        const quantity = ['Hot Coffee', 'Cold Coffee', 'Tea'].includes(item.categoryId.toString()) && rand() < 0.15 ? 2 : rand() < 0.18 ? 2 : 1;
        lines.push({
          item,
          size,
          addOns,
          quantity,
          sugarPreference: ['Hot Coffee', 'Cold Coffee', 'Tea'].some((name) => item.name === name) ? null : null,
          icePreference: null,
        });
      }

      const pricedLines = lines.map((line) => {
        const unitPrice = Number(line.size.price) + line.addOns.reduce((sum, addOn) => sum + Number(addOn.price), 0);
        return { ...line, unitPrice, lineTotal: unitPrice * line.quantity };
      });
      const subtotal = pricedLines.reduce((sum, line) => sum + line.lineTotal, 0);
      let discount = 0;
      let couponCode: string | null = null;
      if (subtotal >= 399 && rand() < 0.12) {
        couponCode = 'BREW50';
        discount = 50;
      } else if (subtotal >= 199 && rand() < 0.16) {
        couponCode = 'WELCOME10';
        discount = Math.min(100, Math.round(subtotal * 0.1));
      }
      const gstAmount = Math.round((subtotal - discount) * 0.05 * 100) / 100;
      const packagingCharge = orderType === 'PARCEL' ? 12 : 0;
      const totalAmount = Math.round((subtotal - discount + gstAmount + packagingCharge) * 100) / 100;

      let status: OrderStatus;
      if (forcedStatus) status = forcedStatus;
      else {
        const roll = rand();
        status = roll < 0.9 ? (orderType === 'DINE_IN' ? 'SERVED' : 'COLLECTED') : 'CANCELLED';
      }

      const isActive = status === 'NEW' || status === 'PREPARING' || status === 'READY';
      const unpaidCounter = isActive && rand() < 0.38;
      const paidMethod: PaymentMethod = pick(['UPI', 'UPI', 'UPI', 'CARD', 'CARD', 'NETBANKING', 'CASH', 'COUNTER']);
      const paymentMethod: PaymentMethod = unpaidCounter ? 'COUNTER' : paidMethod;
      const paymentStatus = status === 'CANCELLED' ? (unpaidCounter ? 'FAILED' : 'REFUNDED') : unpaidCounter ? 'UNPAID' : 'PAID';
      const provider = ['UPI', 'CARD', 'NETBANKING'].includes(paymentMethod) ? 'razorpay' : 'counter';
      const paymentStatusRow = status === 'CANCELLED' ? (unpaidCounter ? 'FAILED' : 'REFUNDED') : unpaidCounter ? 'CREATED' : 'PAID';

      const prep = Math.max(15, ...pricedLines.map((line) => line.item.prepTimeMinutes));
      let completedAt: Date | null = null;
      if (status === 'SERVED' || status === 'COLLECTED') {
        completedAt = new Date(Math.min(Date.now(), createdAt.getTime() + (prep + randomInt(2, 10)) * 60 * 1000));
      } else if (status === 'CANCELLED') {
        completedAt = null;
      }

      orderCounter += 1;
      const orderNumber = `SEED-${String(orderCounter).padStart(5, '0')}`;
      return {
        orderNumber,
        publicToken: crypto.randomBytes(24).toString('hex'),
        orderType,
        source: 'QR' as const,
        status,
        paymentStatus: paymentStatus as 'UNPAID' | 'PAID' | 'FAILED' | 'REFUNDED',
        paymentMethod,
        tableNumber,
        customerName,
        customerPhone,
        pickupInstructions: orderType === 'PARCEL' && rand() < 0.35 ? pick(['I will pick it up at the counter.', 'Call me when ready.', 'No cutlery needed.']) : null,
        subtotal,
        discount,
        couponCode,
        gstPercent: 5,
        gstAmount,
        packagingCharge,
        totalAmount,
        estimatedPrepMinutes: prep,
        confirmedAt: createdAt,
        completedAt,
        cancelledAt: status === 'CANCELLED' ? new Date(createdAt.getTime() + 6 * 60 * 1000) : null,
        cancelReason: status === 'CANCELLED' ? 'Customer changed their mind' : null,
        createdAt,
        items: {
          create: pricedLines.map((line, index) => ({
            menuItemId: line.item.id,
            itemName: line.item.name,
            imageUrl: line.item.imageUrl,
            sizeName: line.size.name,
            basePrice: Number(line.item.basePrice),
            sizePrice: Number(line.size.price),
            addOnsPrice: line.addOns.reduce((sum, addOn) => sum + Number(addOn.price), 0),
            unitPrice: line.unitPrice,
            quantity: line.quantity,
            lineTotal: line.lineTotal,
            sugarPreference: line.sugarPreference,
            icePreference: line.icePreference,
            specialInstructions: rand() < 0.1 ? 'Less sugar, please' : null,
            addOns: {
              create: line.addOns.map((addOn) => ({ addOnId: addOn.id, name: addOn.name, price: Number(addOn.price) })),
            },
          })),
        },
        payments: {
          create: {
            provider,
            providerOrderId: `seed_order_${orderCounter}`,
            providerPaymentId: paymentStatusRow === 'CREATED' || paymentStatusRow === 'FAILED' ? null : `seed_pay_${orderCounter}`,
            transactionId: paymentStatusRow === 'CREATED' || paymentStatusRow === 'FAILED' ? null : `SEEDPAY${String(orderCounter).padStart(6, '0')}`,
            method: paymentMethod,
            amount: totalAmount,
            currency: 'INR',
            status: paymentStatusRow,
            signatureVerified: provider === 'razorpay' && paymentStatusRow === 'PAID',
            verifiedAt: paymentStatusRow === 'PAID' ? createdAt : null,
            failureReason: paymentStatusRow === 'FAILED' ? 'Order cancelled before payment' : null,
          },
        },
      };
    }

    const now = new Date();
    // Today: a realistic live board (completed, ready, preparing and new orders).
    const todaySpecs: { minutesAgo: number; status: OrderStatus }[] = [
      { minutesAgo: 185, status: 'SERVED' },
      { minutesAgo: 140, status: 'SERVED' },
      { minutesAgo: 95, status: 'COLLECTED' },
      { minutesAgo: 34, status: 'READY' },
      { minutesAgo: 18, status: 'PREPARING' },
      { minutesAgo: 4, status: 'NEW' },
    ];
    for (const spec of todaySpecs) {
      const createdAt = new Date(now.getTime() - spec.minutesAgo * 60 * 1000);
      const draft = buildOrderDraft(createdAt, spec.status);
      if (draft.orderType === 'PARCEL' && spec.status === 'SERVED') {
        draft.status = 'COLLECTED';
        draft.completedAt = new Date(Math.min(Date.now(), createdAt.getTime() + 25 * 60 * 1000));
      }
      if (draft.orderType === 'DINE_IN' && spec.status === 'COLLECTED') {
        draft.status = 'SERVED';
        draft.completedAt = new Date(Math.min(Date.now(), createdAt.getTime() + 25 * 60 * 1000));
      }
      await prisma.order.create({ data: draft });
      seededToday += 1;
    }

    // Previous 89 days for daily, weekly and monthly charts.
    for (let daysAgo = 1; daysAgo <= 89; daysAgo += 1) {
      const count = randomInt(4, 8);
      const day = new Date(now);
      day.setDate(day.getDate() - daysAgo);
      day.setHours(0, 0, 0, 0);
      for (let i = 0; i < count; i += 1) {
        // Busier lunch (12–15) and evening (17–21) windows.
        const lunch = rand() < 0.45;
        const hour = lunch ? randomInt(11, 15) : pick([9, 10, 16, 17, 18, 19, 20, 21]);
        const minute = randomInt(0, 59);
        const createdAt = new Date(day);
        createdAt.setHours(hour, minute, randomInt(0, 59), 0);
        if (createdAt.getTime() > now.getTime()) continue;
        // A few weekend-heavy days keep the charts lively.
        const draft = buildOrderDraft(createdAt);
        await prisma.order.create({ data: draft });
      }
    }

    console.log(`Seeded sample orders (${orderCounter} total, ${seededToday} from today).`);
  } else {
    console.log('Orders already exist — skipping sample orders.');
  }

  console.log('Seed complete.');
  console.log(`Admin: ${adminEmail} / ${existingAdmin ? '(existing password)' : adminPassword}`);
  console.log(`Staff: ${staffEmail} / ${existingStaff ? '(existing password)' : staffPassword}`);
}

seed()
  .catch((error) => {
    console.error('Seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

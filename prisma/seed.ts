import { PrismaClient } from '@prisma/client';
import { PrismaPg } from '@prisma/adapter-pg';
import { Pool } from 'pg';
import { readPlatformDb } from '../src/lib/server/platformStore';

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DATABASE_URL environment variable is required to seed PostgreSQL.');
  }

  const pool = new Pool({ connectionString });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  const seed = readPlatformDb();

  console.log('Seeding PORTEX PostgreSQL database...');

  for (const v of seed.vehicleCategories) {
    await prisma.vehicleCategory.upsert({
      where: { type: v.type },
      update: {
        name: v.name,
        subtitle: v.subtitle,
        imageUrl: v.imageUrl,
        suitableGoods: v.suitableGoods,
        maxPayloadKg: v.maxPayloadKg,
        dimensionsLabel: v.dimensionsLabel,
        baseFare: v.baseFare,
        perKmRate: v.perKmRate,
        minimumFare: v.minimumFare,
        waitingChargePerMin: v.waitingChargePerMin,
        loadingCharge: v.loadingCharge,
        extraWeightChargePerKg: v.extraWeightChargePerKg,
        freeWeightKg: v.freeWeightKg,
        etaBaseMinutes: v.etaBaseMinutes,
        avgSpeedKmph: v.avgSpeedKmph,
        isAvailable: v.isAvailable,
      },
      create: {
        type: v.type,
        name: v.name,
        subtitle: v.subtitle,
        imageUrl: v.imageUrl,
        suitableGoods: v.suitableGoods,
        maxPayloadKg: v.maxPayloadKg,
        dimensionsLabel: v.dimensionsLabel,
        baseFare: v.baseFare,
        perKmRate: v.perKmRate,
        minimumFare: v.minimumFare,
        waitingChargePerMin: v.waitingChargePerMin,
        loadingCharge: v.loadingCharge,
        extraWeightChargePerKg: v.extraWeightChargePerKg,
        freeWeightKg: v.freeWeightKg,
        etaBaseMinutes: v.etaBaseMinutes,
        avgSpeedKmph: v.avgSpeedKmph,
        isAvailable: v.isAvailable,
      },
    });
  }

  for (const area of seed.serviceAreas) {
    await prisma.serviceArea.upsert({
      where: { city_state: { city: area.city, state: area.state } },
      update: {
        centerLat: area.centerLat,
        centerLng: area.centerLng,
        radiusKm: area.radiusKm,
        dispatchRadiusKm: area.dispatchRadiusKm,
        peakMultiplier: area.peakMultiplier,
        isActive: area.isActive,
      },
      create: {
        city: area.city,
        state: area.state,
        centerLat: area.centerLat,
        centerLng: area.centerLng,
        radiusKm: area.radiusKm,
        dispatchRadiusKm: area.dispatchRadiusKm,
        peakMultiplier: area.peakMultiplier,
        isActive: area.isActive,
      },
    });
  }

  for (const plan of seed.subscriptionPlans) {
    await prisma.subscriptionPlan.upsert({
      where: { code: plan.code },
      update: {
        name: plan.name,
        priceMonthly: plan.priceMonthly,
        durationDays: plan.durationDays,
        deliveryDiscountPct: plan.deliveryDiscountPct,
        dispatchPriority: plan.dispatchPriority,
        maxListings: plan.maxListings,
        benefits: plan.benefits,
        isActive: plan.isActive,
      },
      create: {
        code: plan.code,
        name: plan.name,
        priceMonthly: plan.priceMonthly,
        durationDays: plan.durationDays,
        deliveryDiscountPct: plan.deliveryDiscountPct,
        dispatchPriority: plan.dispatchPriority,
        maxListings: plan.maxListings,
        benefits: plan.benefits,
        isActive: plan.isActive,
      },
    });
  }

  for (const coupon of seed.coupons) {
    await prisma.coupon.upsert({
      where: { code: coupon.code },
      update: {
        description: coupon.description,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        minOrderAmount: coupon.minOrderAmount,
        isActive: coupon.isActive,
      },
      create: {
        code: coupon.code,
        description: coupon.description,
        discountType: coupon.discountType,
        discountValue: coupon.discountValue,
        maxDiscount: coupon.maxDiscount,
        minOrderAmount: coupon.minOrderAmount,
        isActive: coupon.isActive,
      },
    });
  }

  for (const u of seed.users) {
    await prisma.user.upsert({
      where: { email: u.email },
      update: {
        fullName: u.fullName,
        phone: u.phone,
        passwordHash: u.passwordHash,
        role: u.role,
        isVerified: u.isVerified,
        twoFactorEnabled: u.twoFactorEnabled,
      },
      create: {
        id: u.id,
        email: u.email,
        phone: u.phone,
        fullName: u.fullName,
        passwordHash: u.passwordHash,
        avatarUrl: u.avatarUrl,
        role: u.role,
        isVerified: u.isVerified,
        phoneVerified: u.phoneVerified,
        emailVerified: u.emailVerified,
        twoFactorEnabled: u.twoFactorEnabled,
        walletBalance: u.walletBalance,
      },
    });
  }

  console.log(`Seeded ${seed.users.length} users, ${seed.vehicleCategories.length} vehicle categories, ${seed.serviceAreas.length} service areas.`);
  await prisma.$disconnect();
  await pool.end();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});

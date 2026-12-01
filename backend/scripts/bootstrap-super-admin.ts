import { PrismaClient } from '@prisma/client';

async function bootstrap() {
  const emailArg = process.argv[2];
  if (!emailArg) {
    console.error('Usage: npx ts-node scripts/bootstrap-super-admin.ts <google-email>');
    process.exit(1);
  }
  const email = emailArg.trim().toLowerCase();

  const prisma = new PrismaClient();

  try {
    const existingSuperAdmin = await prisma.adminUser.findFirst({
      where: { role: 'SUPER_ADMIN' },
    });

    if (existingSuperAdmin) {
      console.error('❌ Refusing bootstrap: A SUPER_ADMIN already exists.');
      await prisma.$disconnect();
      process.exit(1);
    }

    const existingEmail = await prisma.adminUser.findUnique({
      where: { email },
    });

    if (existingEmail) {
      console.error('❌ Error: The provided email is already assigned to an existing AdminUser.');
      await prisma.$disconnect();
      process.exit(1);
    }

    const newAdmin = await prisma.adminUser.create({
      data: {
        email,
        role: 'SUPER_ADMIN',
        isActive: true,
        passwordHash: null,
        googleSubjectId: null, // Will be linked automatically on first Google SSO login
      },
    });

    console.log(`✅ Success! SUPER_ADMIN placeholder created for email: ${newAdmin.email}`);
    console.log('You can now log in via Google SSO to automatically verify and link this account.');
  } catch (err) {
    console.error('❌ Database error:', err);
    await prisma.$disconnect();
    process.exit(1);
  }

  await prisma.$disconnect();
  process.exit(0);
}

bootstrap();

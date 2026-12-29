// Used by inker-reset-password: deletes the account(s), nothing else.
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const { count } = await prisma.user.deleteMany();
await prisma.$disconnect();
console.log(count > 0 ? `Deleted the account (${count}).` : 'There was no account.');

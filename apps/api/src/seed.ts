import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { SeedService } from './seed/seed.service.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  try {
    const seed = app.get(SeedService);
    const result = await seed.run();
    console.log('Seed completado:');
    console.log(`  Admin: ${result.adminEmail} (${result.createdAdmin ? 'creado' : 'ya existía'})`);
    console.log(`  Demo:  ${result.demoEmail} (${result.createdDemo ? 'creado' : 'ya existía'})`);
    console.log(`  Invitación demo: ${result.demoInviteCode}`);
  } finally {
    await app.close();
  }
}

void bootstrap();

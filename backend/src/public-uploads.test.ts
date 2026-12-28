import { describe, it, expect, beforeAll, afterAll } from 'bun:test';
import { DynamicModule, INestApplication } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ServeStaticModule } from '@nestjs/serve-static';
import { randomUUID } from 'crypto';
import { mkdirSync, rmSync, writeFileSync } from 'fs';
import { join } from 'path';
import request from 'supertest';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';

// Importing the application checks its configuration. Nothing here opens the database.
process.env.DATABASE_URL ??= 'file:./unused.db';
const { AppModule } = await import('./app.module');

/** Every static file mount of the application, in whichever module it is declared. */
function staticFileModules(module: any, visited = new Set<any>()): DynamicModule[] {
  if (!module || visited.has(module)) return [];
  visited.add(module);
  if (module.module === ServeStaticModule) return [module];

  const imports = [
    ...(module.imports ?? []),
    ...(Reflect.getMetadata('imports', module.module ?? module) ?? []),
  ];
  return imports.flatMap((imported) => staticFileModules(imported, visited));
}

describe('Public uploads (e2e)', () => {
  const uploads = join(process.cwd(), 'uploads');
  const name = `test-${randomUUID()}`;
  const database = join(uploads, `${name}.db`);
  const folders = ['screens', 'firmware', 'widgets', 'captures', 'drawings'];
  const mounts = staticFileModules(AppModule);
  const apps: INestApplication[] = [];

  beforeAll(async () => {
    for (const folder of folders) {
      mkdirSync(join(uploads, folder), { recursive: true });
      writeFileSync(join(uploads, folder, `${name}.txt`), folder);
    }
    writeFileSync(database, 'private');

    // One application per mount, so one mount cannot hide what another serves.
    for (const mount of mounts) {
      // Not Test.createTestingModule: under it ServeStaticModule serves nothing.
      const app = await NestFactory.create(mount, { logger: false });
      // As in main.ts: the filter decides what a failed request answers.
      app.useGlobalFilters(new HttpExceptionFilter());
      await app.init();
      apps.push(app);
    }
  });

  afterAll(async () => {
    await Promise.all(apps.map((app) => app.close()));
    rmSync(database, { force: true });
    for (const folder of folders) rmSync(join(uploads, folder, `${name}.txt`), { force: true });
  });

  const answers = (path: string) =>
    Promise.all(apps.map((app) => request(app.getHttpServer()).get(path)));

  it.each([
    `/uploads/${name}.db`,
    `/uploads//${name}.db`,
    `/uploads/screens/%2e%2e/${name}.db`,
    `/uploads/screens/..%2f${name}.db`,
  ])('should not serve the database at %s from any mount', async (path) => {
    const statuses = (await answers(path)).map((answer) => answer.status);

    expect(statuses).not.toContain(200);
    expect(statuses.length).toBeGreaterThan(0);
  });

  it.each(folders)('should answer 404 for a missing file in %s', async (folder) => {
    const statuses = (await answers(`/uploads/${folder}/missing-${name}.png`)).map((answer) => answer.status);

    expect(statuses).toContain(404);
    expect(statuses).not.toContain(500);
  });

  it.each(folders)('should serve files in %s', async (folder) => {
    const texts = (await answers(`/uploads/${folder}/${name}.txt`)).map((answer) => answer.text);

    expect(texts).toContain(folder);
  });
});

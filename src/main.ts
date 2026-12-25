import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.enableShutdownHooks();
  // Loopback only: the graph is personal and the endpoint has no authentication.
  await app.listen(process.env.PORT ?? 5555, '127.0.0.1');
}
await bootstrap();

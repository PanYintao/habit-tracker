import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { AppModule } from "./app.module";
import { configureApp } from "./app.setup";

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const trustProxy = process.env.TRUST_PROXY;

  if (trustProxy) {
    app.set(
      "trust proxy",
      trustProxy === "true" ? 1 : Number(trustProxy) || trustProxy,
    );
  }

  configureApp(app);
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`Habit API listening on http://localhost:${port}/api`);
}

void bootstrap();

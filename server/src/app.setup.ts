import type { INestApplication } from "@nestjs/common";
import { getCorsOrigins } from "./common/cors";

export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix("api");
  app.enableCors({
    origin: getCorsOrigins(),
    credentials: true,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  });
}

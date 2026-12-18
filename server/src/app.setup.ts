import type { INestApplication } from "@nestjs/common";

function getCorsOrigins(): string[] {
  return (process.env.CORS_ORIGIN ?? "http://localhost:5173,http://127.0.0.1:5173")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix("api");
  app.enableCors({
    origin: getCorsOrigins(),
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
  });
}

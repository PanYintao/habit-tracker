export function getCorsOrigins(): string[] {
  return (
    process.env.CORS_ORIGIN ??
    "http://localhost:5173,http://127.0.0.1:5173"
  )
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);
}

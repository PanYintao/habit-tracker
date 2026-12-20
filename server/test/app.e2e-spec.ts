import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { config } from "dotenv";
import { resolve } from "node:path";
import { Client } from "pg";
import request from "supertest";
import { configureApp } from "../src/app.setup";
import { PostgresDatabase } from "../src/database/postgres-database.service";
import { runMigrations } from "../src/database/migration-runner";

config({ path: resolve(__dirname, "..", ".env.local"), quiet: true });
config({ path: resolve(__dirname, "..", ".env"), quiet: true });

const DEFAULT_PASSWORD = "habit-pass-2026";
const baseDatabaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

if (!baseDatabaseUrl) {
  throw new Error("测试需要 DATABASE_URL 或 TEST_DATABASE_URL");
}

const testUrlObject = new URL(baseDatabaseUrl);
if (!process.env.TEST_DATABASE_URL) {
  testUrlObject.pathname = "/habit_tracker_test";
}
const testDatabaseName = testUrlObject.pathname.slice(1);
if (!testDatabaseName.endsWith("_test")) {
  throw new Error("测试数据库名称必须以 _test 结尾，拒绝误用生产数据库");
}
const testDatabaseUrl = testUrlObject.toString();
process.env.DATABASE_URL = testDatabaseUrl;

async function ensureTestDatabase(): Promise<void> {
  if (process.env.TEST_DATABASE_URL) return;

  const adminUrl = new URL(testDatabaseUrl);
  adminUrl.pathname = "/postgres";
  const adminClient = new Client({ connectionString: adminUrl.toString() });
  await adminClient.connect();

  try {
    const existing = await adminClient.query(
      "SELECT 1 FROM pg_database WHERE datname = $1",
      [testDatabaseName],
    );

    if (!existing.rowCount) {
      await adminClient.query(`CREATE DATABASE "${testDatabaseName}"`);
    }
  } finally {
    await adminClient.end();
  }
}

async function resetTestSchema(): Promise<void> {
  const client = new Client({ connectionString: testDatabaseUrl });
  await client.connect();

  try {
    await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  } finally {
    await client.end();
  }

  await runMigrations(testDatabaseUrl);
}

async function clearTestData(): Promise<void> {
  const client = new Client({ connectionString: testDatabaseUrl });
  await client.connect();

  try {
    await client.query(
      "TRUNCATE sessions, completions, habits, users RESTART IDENTITY CASCADE",
    );
  } finally {
    await client.end();
  }
}

describe("Habit API (PostgreSQL e2e)", () => {
  let app: INestApplication;

  async function createTestApp(): Promise<INestApplication> {
    process.env.DATABASE_URL = testDatabaseUrl;
    // 必须在设置测试环境变量后加载 AppModule，避免 ConfigModule 缓存生产连接串。
    const { AppModule } = await import("../src/app.module");
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const testApp = moduleRef.createNestApplication();
    configureApp(testApp);
    await testApp.init();

    const database = testApp.get(PostgresDatabase);
    const currentDatabase = await database.query<{ name: string }>(
      "SELECT current_database() AS name",
    );

    if (currentDatabase.rows[0].name !== testDatabaseName) {
      await testApp.close();
      throw new Error(
        `测试连接到错误数据库：${currentDatabase.rows[0].name}`,
      );
    }

    return testApp;
  }

  async function registerAgent(
    email: string,
    password = DEFAULT_PASSWORD,
  ) {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post("/api/auth/register")
      .send({ email, password })
      .expect(201);
    return agent;
  }

  beforeAll(async () => {
    await ensureTestDatabase();
    await resetTestSchema();
  });

  beforeEach(async () => {
    await clearTestData();
    app = await createTestApp();
  });

  afterEach(async () => {
    await app.close();
  });

  it("exposes public liveness and database readiness checks", async () => {
    await request(app.getHttpServer())
      .get("/api/health/live")
      .expect(200)
      .expect((response) => {
        expect(response.body.status).toBe("ok");
      });

    await request(app.getHttpServer())
      .get("/api/health/ready")
      .expect(200)
      .expect((response) => {
        expect(response.body).toMatchObject({
          status: "ok",
          database: "up",
        });
      });
  });

  it("requires a session before accessing habit data", async () => {
    await request(app.getHttpServer())
      .get("/api/habits")
      .expect(401)
      .expect({
        error: {
          code: "UNAUTHENTICATED",
          message: "请先登录",
        },
      });
  });

  it("registers, authenticates, logs out, and hashes passwords with Argon2id", async () => {
    const agent = request.agent(app.getHttpServer());
    const registerResponse = await agent
      .post("/api/auth/register")
      .send({ email: "Owner@Example.com", password: DEFAULT_PASSWORD })
      .expect(201);

    expect(registerResponse.body).toMatchObject({
      email: "owner@example.com",
    });
    expect(registerResponse.body).not.toHaveProperty("password");

    const setCookie = registerResponse.headers["set-cookie"];
    const cookieText = Array.isArray(setCookie)
      ? setCookie.join(";")
      : String(setCookie);
    expect(cookieText).toContain("habit_session=");
    expect(cookieText).toContain("HttpOnly");
    expect(cookieText).toContain("SameSite=Lax");
    expect(cookieText).toContain("Path=/");

    const database = app.get(PostgresDatabase);
    const userResult = await database.query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE email_key = $1",
      ["owner@example.com"],
    );
    expect(userResult.rows[0].password_hash).toMatch(/^\$argon2id\$/);
    expect(userResult.rows[0].password_hash).not.toBe(DEFAULT_PASSWORD);

    await agent.get("/api/auth/me").expect(200).expect({
      id: registerResponse.body.id,
      email: "owner@example.com",
    });

    await agent.post("/api/auth/logout").expect(204);
    await agent.get("/api/auth/me").expect(401);

    await agent
      .post("/api/auth/login")
      .send({ email: "owner@example.com", password: "wrong-password" })
      .expect(401)
      .expect((response) => {
        expect(response.body.error.code).toBe("INVALID_CREDENTIALS");
      });

    await agent
      .post("/api/auth/login")
      .send({ email: "owner@example.com", password: DEFAULT_PASSWORD })
      .expect(200);
    await agent.get("/api/auth/me").expect(200);

    await agent
      .post("/api/auth/register")
      .send({ email: "OWNER@example.com", password: DEFAULT_PASSWORD })
      .expect(409)
      .expect((response) => {
        expect(response.body.error.code).toBe("EMAIL_TAKEN");
      });
  });

  it("rejects cross-site state-changing requests", async () => {
    await request(app.getHttpServer())
      .post("/api/auth/login")
      .set("Origin", "https://attacker.example")
      .send({ email: "owner@example.com", password: DEFAULT_PASSWORD })
      .expect(403)
      .expect((response) => {
        expect(response.body.error.code).toBe("FORBIDDEN");
      });
  });

  it("supports the complete habit and completion lifecycle", async () => {
    await request(app.getHttpServer())
      .get("/api/habits")
      .set("Origin", "http://localhost:5173")
      .expect("Access-Control-Allow-Origin", "http://localhost:5173")
      .expect("Access-Control-Allow-Credentials", "true")
      .expect(401);

    const agent = await registerAgent("lifecycle@example.com");
    await agent.get("/api/habits").expect(200).expect([]);

    const waterResponse = await agent
      .post("/api/habits")
      .send({ name: "  喝   水  " })
      .expect(201);
    expect(waterResponse.body).toMatchObject({ name: "喝 水" });

    await agent
      .post("/api/habits")
      .send({ name: "  喝   水  " })
      .expect(409);

    const readingResponse = await agent
      .post("/api/habits")
      .send({ name: "阅读" })
      .expect(201);
    const renamedResponse = await agent
      .patch(`/api/habits/${waterResponse.body.id}`)
      .send({ name: "早起喝水" })
      .expect(200);
    expect(renamedResponse.body.name).toBe("早起喝水");

    await agent
      .patch(`/api/habits/${readingResponse.body.id}`)
      .send({ name: "早起喝水" })
      .expect(409);

    const date = "2026-11-29";
    await agent
      .put(`/api/completions/${date}/${waterResponse.body.id}`)
      .expect(204);
    await agent
      .put(`/api/completions/${date}/${waterResponse.body.id}`)
      .expect(204);
    await agent
      .get(`/api/completions?date=${date}`)
      .expect(200)
      .expect({
        date,
        completedHabitIds: [waterResponse.body.id],
      });

    await agent
      .delete(`/api/completions/${date}/${waterResponse.body.id}`)
      .expect(204);

    await agent
      .put(`/api/completions/${date}/${readingResponse.body.id}`)
      .expect(204);
    await agent.delete(`/api/habits/${readingResponse.body.id}`).expect(204);
    await agent
      .get(`/api/completions?date=${date}`)
      .expect(200)
      .expect({ date, completedHabitIds: [] });

    const remainingHabits = await agent.get("/api/habits").expect(200);
    expect(remainingHabits.body).toHaveLength(1);
    expect(remainingHabits.body[0]).toMatchObject({ name: "早起喝水" });
  });

  it("isolates habits and completions between users", async () => {
    const owner = await registerAgent("owner@example.com");
    const other = await registerAgent("other@example.com");

    const ownerHabit = await owner
      .post("/api/habits")
      .send({ name: "喝水" })
      .expect(201);
    await owner
      .put(`/api/completions/2026-12-19/${ownerHabit.body.id}`)
      .expect(204);

    await other.get("/api/habits").expect(200).expect([]);
    await other
      .get("/api/completions?date=2026-12-19")
      .expect(200)
      .expect({ date: "2026-12-19", completedHabitIds: [] });

    await other.post("/api/habits").send({ name: "喝水" }).expect(201);
    await other
      .patch(`/api/habits/${ownerHabit.body.id}`)
      .send({ name: "被篡改" })
      .expect(404);
    await other
      .put(`/api/completions/2026-12-19/${ownerHabit.body.id}`)
      .expect(404);
    await other
      .delete(`/api/habits/${ownerHabit.body.id}`)
      .expect(404);

    const ownerHabits = await owner.get("/api/habits").expect(200);
    expect(ownerHabits.body).toEqual([
      expect.objectContaining({ id: ownerHabit.body.id, name: "喝水" }),
    ]);
    await owner
      .get("/api/completions?date=2026-12-19")
      .expect(200)
      .expect({
        date: "2026-12-19",
        completedHabitIds: [ownerHabit.body.id],
      });
  });

  it("keeps users, habits, and completions after the API restarts", async () => {
    const firstAgent = await registerAgent("restart@example.com");
    const createdHabit = await firstAgent
      .post("/api/habits")
      .send({ name: "晨跑" })
      .expect(201);
    await firstAgent
      .put(`/api/completions/2026-12-18/${createdHabit.body.id}`)
      .expect(204);

    await app.close();
    app = await createTestApp();

    const nextAgent = request.agent(app.getHttpServer());
    await nextAgent
      .post("/api/auth/login")
      .send({ email: "restart@example.com", password: DEFAULT_PASSWORD })
      .expect(200);

    const habitsResponse = await nextAgent.get("/api/habits").expect(200);
    expect(habitsResponse.body).toEqual([
      expect.objectContaining({ id: createdHabit.body.id, name: "晨跑" }),
    ]);
    await nextAgent
      .get("/api/completions?date=2026-12-18")
      .expect(200)
      .expect({
        date: "2026-12-18",
        completedHabitIds: [createdHabit.body.id],
      });
  });

  it("invalidates an expired session", async () => {
    const agent = await registerAgent("expired@example.com");
    const database = app.get(PostgresDatabase);
    await database.query(
      `UPDATE sessions
       SET expires_at = '2000-01-01T00:00:00.000Z'
       WHERE user_id = (SELECT id FROM users WHERE email_key = $1)`,
      ["expired@example.com"],
    );

    await agent
      .get("/api/auth/me")
      .expect(401)
      .expect((response) => {
        expect(response.body.error.code).toBe("UNAUTHENTICATED");
      });
  });

  it("uses PostgreSQL constraints and indexes", async () => {
    const database = app.get(PostgresDatabase);
    const result = await database.query<{ index_name: string }>(
      "SELECT to_regclass('public.idx_completions_date')::text AS index_name",
    );
    expect(result.rows[0].index_name).toBe("idx_completions_date");

    const constraints = await database.query<{ conname: string }>(
      "SELECT conname FROM pg_constraint WHERE conname = 'ux_habits_user_name_key'",
    );
    expect(constraints.rows[0]?.conname).toBe("ux_habits_user_name_key");
  });
});

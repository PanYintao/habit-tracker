import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.setup";
import { LEGACY_OWNER_ID } from "../src/auth/auth.constants";
import { SqliteDatabase } from "../src/database/sqlite-database.service";

const DEFAULT_PASSWORD = "habit-pass-2026";

describe("Habit API (e2e)", () => {
  let app: INestApplication;
  let temporaryDirectory: string;
  let databasePath: string;
  let legacyJsonPath: string;

  async function createTestApp(): Promise<INestApplication> {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    const testApp = moduleRef.createNestApplication();
    configureApp(testApp);
    await testApp.init();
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

  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), "habit-api-"));
    databasePath = join(temporaryDirectory, "habits.sqlite");
    legacyJsonPath = join(temporaryDirectory, "habits.json");
    process.env.HABIT_DB_FILE = databasePath;
    process.env.HABIT_DATA_FILE = legacyJsonPath;
    delete process.env.COOKIE_SECURE;
    app = await createTestApp();
  });

  afterEach(async () => {
    await app.close();
    await rm(temporaryDirectory, { recursive: true, force: true });
    delete process.env.HABIT_DB_FILE;
    delete process.env.HABIT_DATA_FILE;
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
    expect(registerResponse.body).not.toHaveProperty("passwordHash");

    const setCookie = registerResponse.headers["set-cookie"];
    const cookieText = Array.isArray(setCookie)
      ? setCookie.join(";")
      : String(setCookie);
    expect(cookieText).toContain("habit_session=");
    expect(cookieText).toContain("HttpOnly");
    expect(cookieText).toContain("SameSite=Lax");
    expect(cookieText).toContain("Path=/");

    const database = app.get(SqliteDatabase);
    const userRow = database.connection
      .prepare(
        "SELECT password_hash FROM users WHERE email_key = 'owner@example.com'",
      )
      .get() as unknown as { password_hash: string };
    expect(userRow.password_hash).toMatch(/^\$argon2id\$/);
    expect(userRow.password_hash).not.toBe(DEFAULT_PASSWORD);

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
    let agent = request.agent(app.getHttpServer());

    await request(app.getHttpServer())
      .get("/api/habits")
      .set("Origin", "http://localhost:5173")
      .expect("Access-Control-Allow-Origin", "http://localhost:5173")
      .expect("Access-Control-Allow-Credentials", "true")
      .expect(401);

    agent = await registerAgent("lifecycle@example.com");

    await agent.get("/api/habits").expect(200).expect([]);

    const waterResponse = await agent
      .post("/api/habits")
      .send({ name: "  喝   水  " })
      .expect(201);

    expect(waterResponse.body).toMatchObject({ name: "喝 水" });
    expect(waterResponse.body.id).toEqual(expect.any(String));

    await agent
      .post("/api/habits")
      .send({ name: "  喝   水  " })
      .expect(409)
      .expect((response) => {
        expect(response.body.error.code).toBe("DUPLICATE_NAME");
      });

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

    // 同一完成接口重复调用应保持幂等，不会生成重复记录。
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
      .get(`/api/completions?date=${date}`)
      .expect(200)
      .expect({ date, completedHabitIds: [] });

    // 删除有完成记录的习惯时，由外键级联同步删除完成数据。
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

    // 不同用户可以使用相同名称；但无法修改、打卡或删除其他用户的记录。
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

  it("returns standardized validation and not-found errors", async () => {
    const agent = await registerAgent("errors@example.com");

    await agent
      .post("/api/habits")
      .send({ name: "   " })
      .expect(400)
      .expect((response) => {
        expect(response.body.error.code).toBe("INVALID_NAME");
      });

    await agent
      .get("/api/completions?date=29-11-2026")
      .expect(400)
      .expect((response) => {
        expect(response.body.error.code).toBe("VALIDATION_ERROR");
      });

    await agent
      .patch("/api/habits/missing")
      .send({ name: "阅读" })
      .expect(404)
      .expect((response) => {
        expect(response.body.error.code).toBe("NOT_FOUND");
      });

    await agent
      .put("/api/completions/2026-12-18/missing")
      .expect(404)
      .expect((response) => {
        expect(response.body.error.code).toBe("NOT_FOUND");
      });
  });

  it("serializes concurrent writes without losing users' habits", async () => {
    const agent = await registerAgent("concurrent@example.com");
    const names = ["喝水", "运动", "阅读", "早睡", "散步"];

    const responses = await Promise.all(
      names.map((name) => agent.post("/api/habits").send({ name })),
    );

    expect(responses.map((response) => response.status)).toEqual(
      names.map(() => 201),
    );
    const listResponse = await agent.get("/api/habits").expect(200);
    expect(listResponse.body).toHaveLength(names.length);
  });

  it("keeps users, sessions, and habits after the API process restarts", async () => {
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
    const database = app.get(SqliteDatabase);
    database.connection
      .prepare(
        "UPDATE sessions SET expires_at = '2000-01-01T00:00:00.000Z' WHERE user_id = (SELECT id FROM users WHERE email_key = ?)",
      )
      .run("expired@example.com");

    await agent
      .get("/api/auth/me")
      .expect(401)
      .expect((response) => {
        expect(response.body.error.code).toBe("UNAUTHENTICATED");
      });
  });

  it("lets the first registered user claim legacy JSON data", async () => {
    await app.close();

    const legacyState = {
      version: 1,
      habits: [
        {
          id: "legacy-habit-1",
          name: "喝水",
          createdAt: "2026-11-29T00:00:00.000Z",
        },
      ],
      completedByDate: { "2026-11-29": ["legacy-habit-1"] },
    };
    await writeFile(legacyJsonPath, JSON.stringify(legacyState), "utf8");

    app = await createTestApp();
    const owner = await registerAgent("legacy-owner@example.com");

    await owner.get("/api/auth/me").expect(200).expect({
      id: LEGACY_OWNER_ID,
      email: "legacy-owner@example.com",
    });
    await owner
      .get("/api/habits")
      .expect(200)
      .expect([
        {
          id: "legacy-habit-1",
          name: "喝水",
          createdAt: "2026-11-29T00:00:00.000Z",
        },
      ]);
    await owner
      .get("/api/completions?date=2026-11-29")
      .expect(200)
      .expect({
        date: "2026-11-29",
        completedHabitIds: ["legacy-habit-1"],
      });

    await app.close();
    app = await createTestApp();

    const nextAgent = request.agent(app.getHttpServer());
    await nextAgent
      .post("/api/auth/login")
      .send({
        email: "legacy-owner@example.com",
        password: DEFAULT_PASSWORD,
      })
      .expect(200);
    const habitsAfterRestart = await nextAgent
      .get("/api/habits")
      .expect(200);
    expect(habitsAfterRestart.body).toHaveLength(1);
  });

  it("rolls back a failed legacy import and retries after the data is fixed", async () => {
    await app.close();

    const invalidLegacyState = {
      version: 1,
      habits: [
        {
          id: "legacy-habit-1",
          name: "喝水",
          createdAt: "2026-11-29T00:00:00.000Z",
        },
        {
          id: "legacy-habit-2",
          name: " 喝水 ",
          createdAt: "2026-11-29T00:00:00.000Z",
        },
      ],
      completedByDate: { "2026-11-29": ["legacy-habit-1"] },
    };
    await writeFile(
      legacyJsonPath,
      JSON.stringify(invalidLegacyState),
      "utf8",
    );

    await expect(createTestApp()).rejects.toThrow("UNIQUE constraint failed");

    const inspectionDatabase = new DatabaseSync(databasePath);
    const habitCount = inspectionDatabase
      .prepare("SELECT COUNT(*) AS count FROM habits")
      .get() as unknown as { count: number };
    const marker = inspectionDatabase
      .prepare("SELECT 1 AS present FROM data_migrations WHERE name = 'json_v1'")
      .get();

    expect(habitCount.count).toBe(0);
    expect(marker).toBeUndefined();
    inspectionDatabase.close();

    await rm(legacyJsonPath, { force: true });
    app = await createTestApp();
  });

  it("uses the date index for daily completion queries", async () => {
    const database = app.get(SqliteDatabase);
    const plan = database.connection
      .prepare(
        "EXPLAIN QUERY PLAN SELECT habit_id FROM completions WHERE date = ?",
      )
      .all("2026-12-18") as unknown as Array<{ detail: string }>;

    expect(
      plan.some((step) => step.detail.includes("idx_completions_date")),
    ).toBe(true);
  });
});

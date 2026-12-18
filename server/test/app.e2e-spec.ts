import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.setup";
import { SqliteDatabase } from "../src/database/sqlite-database.service";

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

  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), "habit-api-"));
    databasePath = join(temporaryDirectory, "habits.sqlite");
    legacyJsonPath = join(temporaryDirectory, "habits.json");
    process.env.HABIT_DB_FILE = databasePath;
    process.env.HABIT_DATA_FILE = legacyJsonPath;
    app = await createTestApp();
  });

  afterEach(async () => {
    await app.close();
    await rm(temporaryDirectory, { recursive: true, force: true });
    delete process.env.HABIT_DB_FILE;
    delete process.env.HABIT_DATA_FILE;
  });

  it("supports the complete habit and completion lifecycle", async () => {
    await request(app.getHttpServer())
      .get("/api/habits")
      .set("Origin", "http://localhost:5173")
      .expect("Access-Control-Allow-Origin", "http://localhost:5173")
      .expect(200)
      .expect([]);

    const waterResponse = await request(app.getHttpServer())
      .post("/api/habits")
      .send({ name: "  喝   水  " })
      .expect(201);

    expect(waterResponse.body).toMatchObject({ name: "喝 水" });
    expect(waterResponse.body.id).toEqual(expect.any(String));

    await request(app.getHttpServer())
      .post("/api/habits")
      .send({ name: "  喝   水  " })
      .expect(409)
      .expect({
        error: {
          code: "DUPLICATE_NAME",
          message: "这个习惯已经存在",
        },
      });

    const readingResponse = await request(app.getHttpServer())
      .post("/api/habits")
      .send({ name: "阅读" })
      .expect(201);

    const renamedResponse = await request(app.getHttpServer())
      .patch(`/api/habits/${waterResponse.body.id}`)
      .send({ name: "早起喝水" })
      .expect(200);

    expect(renamedResponse.body.name).toBe("早起喝水");

    await request(app.getHttpServer())
      .patch(`/api/habits/${readingResponse.body.id}`)
      .send({ name: "早起喝水" })
      .expect(409)
      .expect((response) => {
        expect(response.body.error.code).toBe("DUPLICATE_NAME");
      });

    const date = "2026-11-29";

    // 同一完成接口重复调用应保持幂等，不会生成重复记录。
    await request(app.getHttpServer())
      .put(`/api/completions/${date}/${waterResponse.body.id}`)
      .expect(204);
    await request(app.getHttpServer())
      .put(`/api/completions/${date}/${waterResponse.body.id}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/completions?date=${date}`)
      .expect(200)
      .expect({
        date,
        completedHabitIds: [waterResponse.body.id],
      });

    await request(app.getHttpServer())
      .delete(`/api/completions/${date}/${waterResponse.body.id}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/completions?date=${date}`)
      .expect(200)
      .expect({ date, completedHabitIds: [] });

    // 删除有完成记录的习惯时，由外键级联同步删除完成数据。
    await request(app.getHttpServer())
      .put(`/api/completions/${date}/${readingResponse.body.id}`)
      .expect(204);
    await request(app.getHttpServer())
      .delete(`/api/habits/${readingResponse.body.id}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/completions?date=${date}`)
      .expect(200)
      .expect({ date, completedHabitIds: [] });

    const remainingHabits = await request(app.getHttpServer())
      .get("/api/habits")
      .expect(200);

    expect(remainingHabits.body).toHaveLength(1);
    expect(remainingHabits.body[0]).toMatchObject({ name: "早起喝水" });
  });

  it("returns standardized validation and not-found errors", async () => {
    await request(app.getHttpServer())
      .post("/api/habits")
      .send({ name: "   " })
      .expect(400)
      .expect((response) => {
        expect(response.body.error.code).toBe("INVALID_NAME");
      });

    await request(app.getHttpServer())
      .get("/api/completions?date=29-11-2026")
      .expect(400)
      .expect((response) => {
        expect(response.body.error.code).toBe("VALIDATION_ERROR");
      });

    await request(app.getHttpServer())
      .patch("/api/habits/missing")
      .send({ name: "阅读" })
      .expect(404)
      .expect({
        error: {
          code: "NOT_FOUND",
          message: "没有找到这个习惯",
        },
      });

    await request(app.getHttpServer())
      .put("/api/completions/2026-12-18/missing")
      .expect(404)
      .expect((response) => {
        expect(response.body.error.code).toBe("NOT_FOUND");
      });
  });

  it("serializes concurrent writes without losing habits", async () => {
    const names = ["喝水", "运动", "阅读", "早睡", "散步"];

    const responses = await Promise.all(
      names.map((name) =>
        request(app.getHttpServer()).post("/api/habits").send({ name }),
      ),
    );

    expect(responses.map((response) => response.status)).toEqual(
      names.map(() => 201),
    );

    const listResponse = await request(app.getHttpServer())
      .get("/api/habits")
      .expect(200);

    expect(listResponse.body).toHaveLength(names.length);
  });

  it("keeps data after the API process restarts", async () => {
    const createdHabit = await request(app.getHttpServer())
      .post("/api/habits")
      .send({ name: "晨跑" })
      .expect(201);

    await request(app.getHttpServer())
      .put(`/api/completions/2026-12-18/${createdHabit.body.id}`)
      .expect(204);

    await app.close();
    app = await createTestApp();

    const habitsResponse = await request(app.getHttpServer())
      .get("/api/habits")
      .expect(200);
    expect(habitsResponse.body).toEqual([
      expect.objectContaining({ id: createdHabit.body.id, name: "晨跑" }),
    ]);

    await request(app.getHttpServer())
      .get("/api/completions?date=2026-12-18")
      .expect(200)
      .expect({
        date: "2026-12-18",
        completedHabitIds: [createdHabit.body.id],
      });
  });

  it("imports legacy JSON once inside a transaction", async () => {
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

    await request(app.getHttpServer())
      .get("/api/habits")
      .expect(200)
      .expect([
        {
          id: "legacy-habit-1",
          name: "喝水",
          createdAt: "2026-11-29T00:00:00.000Z",
        },
      ]);

    await request(app.getHttpServer())
      .get("/api/completions?date=2026-11-29")
      .expect(200)
      .expect({
        date: "2026-11-29",
        completedHabitIds: ["legacy-habit-1"],
      });

    await app.close();
    app = await createTestApp();

    const habitsAfterRestart = await request(app.getHttpServer())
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

    expect(plan.some((step) => step.detail.includes("idx_completions_date"))).toBe(
      true,
    );
  });
});

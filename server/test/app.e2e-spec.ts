import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.setup";

describe("Habit API (e2e)", () => {
  let app: INestApplication;
  let temporaryDirectory: string;

  beforeEach(async () => {
    temporaryDirectory = await mkdtemp(join(tmpdir(), "habit-api-"));
    process.env.HABIT_DATA_FILE = join(temporaryDirectory, "habits.json");

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    await rm(temporaryDirectory, { recursive: true, force: true });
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

    const date = "2026-11-29";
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

    await request(app.getHttpServer())
      .delete(`/api/habits/${readingResponse.body.id}`)
      .expect(204);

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
});



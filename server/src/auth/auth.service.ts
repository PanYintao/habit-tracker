import { Injectable } from "@nestjs/common";
import * as argon2 from "argon2";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { PostgresDatabase } from "../database/postgres-database.service";
import { SESSION_TTL_MS } from "./auth.constants";
import {
  AuthDomainError,
  type AuthenticatedUser,
} from "./auth.types";

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
}

interface SessionUserRow extends UserRow {
  last_seen_at: Date;
}

export interface CreatedSession {
  user: AuthenticatedUser;
  token: string;
  expiresAt: string;
}

function isUniqueConstraintError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

function normalizeEmail(email: string): string {
  return email.trim().normalize("NFKC").toLowerCase();
}

function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

@Injectable()
export class AuthService {
  constructor(private readonly database: PostgresDatabase) {}

  async register(email: string, password: string): Promise<CreatedSession> {
    const normalizedEmail = normalizeEmail(email);
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
    });

    try {
      return await this.database.transaction(async (client) => {
        const existingUser = await client.query(
          "SELECT 1 FROM users WHERE email_key = $1",
          [normalizedEmail],
        );

        if (existingUser.rowCount) {
          throw new AuthDomainError("EMAIL_TAKEN");
        }

        const userId = randomUUID();
        const now = new Date().toISOString();
        await client.query(
          `INSERT INTO users (id, email, email_key, password_hash, created_at)
           VALUES ($1, $2, $3, $4, $5)`,
          [userId, normalizedEmail, normalizedEmail, passwordHash, now],
        );

        return this.createSessionRecord(
          client,
          { id: userId, email: normalizedEmail },
          now,
        );
      });
    } catch (error: unknown) {
      if (error instanceof AuthDomainError) {
        throw error;
      }

      if (isUniqueConstraintError(error)) {
        throw new AuthDomainError("EMAIL_TAKEN");
      }

      throw error;
    }
  }

  async login(email: string, password: string): Promise<CreatedSession> {
    const normalizedEmail = normalizeEmail(email);
    const result = await this.database.query<UserRow>(
      "SELECT id, email, password_hash FROM users WHERE email_key = $1",
      [normalizedEmail],
    );
    const user = result.rows[0];

    if (!user) {
      throw new AuthDomainError("INVALID_CREDENTIALS");
    }

    let passwordMatches = false;

    try {
      passwordMatches = await argon2.verify(user.password_hash, password);
    } catch {
      passwordMatches = false;
    }

    if (!passwordMatches) {
      throw new AuthDomainError("INVALID_CREDENTIALS");
    }

    return this.database.transaction((client) =>
      this.createSessionRecord(
        client,
        { id: user.id, email: user.email },
        new Date().toISOString(),
      ),
    );
  }

  async logout(token: string | null): Promise<void> {
    if (!token) return;

    await this.database.query(
      "DELETE FROM sessions WHERE token_hash = $1",
      [hashSessionToken(token)],
    );
  }

  async authenticateSession(
    token: string,
  ): Promise<AuthenticatedUser | null> {
    const now = new Date();
    const tokenHash = hashSessionToken(token);
    const result = await this.database.query<SessionUserRow>(
      `SELECT u.id, u.email, u.password_hash, s.last_seen_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = $1 AND s.expires_at > $2`,
      [tokenHash, now.toISOString()],
    );
    const row = result.rows[0];

    if (!row) {
      return null;
    }

    // 每次请求都写数据库会放大写入压力，活跃时间最多每天刷新一次。
    if (now.getTime() - new Date(row.last_seen_at).getTime() > 24 * 60 * 60 * 1000) {
      await this.database.query(
        "UPDATE sessions SET last_seen_at = $1 WHERE token_hash = $2",
        [now.toISOString(), tokenHash],
      );
    }

    return { id: row.id, email: row.email };
  }

  private async createSessionRecord(
    client: PoolClient,
    user: AuthenticatedUser,
    now: string,
  ): Promise<CreatedSession> {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(
      Date.parse(now) + SESSION_TTL_MS,
    ).toISOString();

    await client.query("DELETE FROM sessions WHERE expires_at <= $1", [now]);
    await client.query(
      `INSERT INTO sessions (
        id, user_id, token_hash, expires_at, created_at, last_seen_at
      ) VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        randomUUID(),
        user.id,
        hashSessionToken(token),
        expiresAt,
        now,
        now,
      ],
    );

    return { user, token, expiresAt };
  }
}

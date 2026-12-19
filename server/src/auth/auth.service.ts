import { Injectable } from "@nestjs/common";
import * as argon2 from "argon2";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { SqliteDatabase } from "../database/sqlite-database.service";
import {
  DISABLED_PASSWORD_HASH,
  LEGACY_OWNER_ID,
  SESSION_TTL_MS,
} from "./auth.constants";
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
  last_seen_at: string;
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
    "errcode" in error &&
    ((error as { errcode?: unknown }).errcode === 2067 ||
      (error as { errcode?: unknown }).errcode === 1555)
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
  constructor(private readonly database: SqliteDatabase) {}

  async register(email: string, password: string): Promise<CreatedSession> {
    const normalizedEmail = normalizeEmail(email);
    const passwordHash = await argon2.hash(password, {
      type: argon2.argon2id,
    });

    try {
      return this.database.transaction(() => {
        const existingUser = this.database.connection
          .prepare("SELECT 1 AS present FROM users WHERE email_key = ?")
          .get(normalizedEmail);

        if (existingUser) {
          throw new AuthDomainError("EMAIL_TAKEN");
        }

        const legacyOwner = this.database.connection
          .prepare(
            "SELECT id FROM users WHERE id = ? AND password_hash = ?",
          )
          .get(LEGACY_OWNER_ID, DISABLED_PASSWORD_HASH) as
          | { id: string }
          | undefined;
        const now = new Date().toISOString();
        let userId: string;

        if (legacyOwner) {
          // 第一个真实账号认领旧数据，沿用占位用户 ID，避免重写历史外键。
          userId = legacyOwner.id;
          this.database.connection
            .prepare(
              `UPDATE users
               SET email = ?, email_key = ?, password_hash = ?, created_at = ?
               WHERE id = ? AND password_hash = ?`,
            )
            .run(
              normalizedEmail,
              normalizedEmail,
              passwordHash,
              now,
              userId,
              DISABLED_PASSWORD_HASH,
            );
        } else {
          userId = randomUUID();
          this.database.connection
            .prepare(
              `INSERT INTO users (id, email, email_key, password_hash, created_at)
               VALUES (?, ?, ?, ?, ?)`,
            )
            .run(userId, normalizedEmail, normalizedEmail, passwordHash, now);
        }

        return this.createSessionRecord(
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
    const user = this.database.connection
      .prepare(
        "SELECT id, email, password_hash FROM users WHERE email_key = ?",
      )
      .get(normalizedEmail) as unknown as UserRow | undefined;

    if (!user || user.password_hash === DISABLED_PASSWORD_HASH) {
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

    return this.database.transaction(() =>
      this.createSessionRecord(
        { id: user.id, email: user.email },
        new Date().toISOString(),
      ),
    );
  }

  logout(token: string | null): void {
    if (!token) return;

    this.database.connection
      .prepare("DELETE FROM sessions WHERE token_hash = ?")
      .run(hashSessionToken(token));
  }

  authenticateSession(token: string): AuthenticatedUser | null {
    const now = new Date();
    const tokenHash = hashSessionToken(token);
    const row = this.database.connection
      .prepare(
        `SELECT u.id, u.email, u.password_hash, s.last_seen_at
         FROM sessions s
         JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = ?
           AND s.expires_at > ?
           AND u.password_hash <> ?`,
      )
      .get(
        tokenHash,
        now.toISOString(),
        DISABLED_PASSWORD_HASH,
      ) as unknown as SessionUserRow | undefined;

    if (!row) {
      return null;
    }

    // 每次请求都写数据库会放大 SQLite 写锁，活跃时间最多每天刷新一次。
    if (
      now.getTime() - Date.parse(row.last_seen_at) >
      24 * 60 * 60 * 1000
    ) {
      this.database.connection
        .prepare("UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?")
        .run(now.toISOString(), tokenHash);
    }

    return { id: row.id, email: row.email };
  }

  private createSessionRecord(
    user: AuthenticatedUser,
    now: string,
  ): CreatedSession {
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(
      Date.parse(now) + SESSION_TTL_MS,
    ).toISOString();

    this.database.connection
      .prepare("DELETE FROM sessions WHERE expires_at <= ?")
      .run(now);
    this.database.connection
      .prepare(
        `INSERT INTO sessions (
          id, user_id, token_hash, expires_at, created_at, last_seen_at
        ) VALUES (?, ?, ?, ?, ?, ?)`,
      )
      .run(
        randomUUID(),
        user.id,
        hashSessionToken(token),
        expiresAt,
        now,
        now,
      );

    return { user, token, expiresAt };
  }
}

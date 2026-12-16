import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import "dotenv/config";
import { pool } from "./pool.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Additive, idempotent upgrades.
 *
 * New indexes live here, after the ADD COLUMN statements, so an existing
 * database can take the columns before any index references them.
 * schema.sql already creates those columns for a brand-new database.
 */
const ALTERS = [
  `ALTER TABLE news ADD COLUMN IF NOT EXISTS author_image TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS image TEXT NOT NULL DEFAULT ''`,
  `ALTER TABLE comments ADD COLUMN IF NOT EXISTS parent_id INT`,
  `
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'comments_parent_id_fkey'
      ) THEN
        ALTER TABLE comments
          ADD CONSTRAINT comments_parent_id_fkey
          FOREIGN KEY (parent_id) REFERENCES comments(id) ON DELETE CASCADE;
      END IF;
    END $$;
  `,
  `CREATE INDEX IF NOT EXISTS idx_comments_parent_id ON comments(parent_id)`,
  `ALTER TABLE news ADD COLUMN IF NOT EXISTS publish_at TIMESTAMPTZ`,
  `ALTER TABLE news ADD COLUMN IF NOT EXISTS published_time TIMESTAMPTZ`,
  `ALTER TABLE news ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published'`,
  `
    DO $$
    BEGIN
      IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'news_status_check'
      ) THEN
        ALTER TABLE news
          ADD CONSTRAINT news_status_check
          CHECK (status IN ('draft', 'published'));
      END IF;
    END $$;
  `,
  `ALTER TABLE news ADD COLUMN IF NOT EXISTS views INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE news ADD COLUMN IF NOT EXISTS key_points JSONB NOT NULL DEFAULT '[]'::jsonb`,
  `ALTER TABLE news ADD COLUMN IF NOT EXISTS title_en TEXT`,
  `ALTER TABLE news ADD COLUMN IF NOT EXISTS summary_en TEXT`,
  `ALTER TABLE news ADD COLUMN IF NOT EXISTS content_en TEXT`,
  `ALTER TABLE news ADD COLUMN IF NOT EXISTS key_points_en JSONB`,
  `ALTER TABLE news ADD COLUMN IF NOT EXISTS featured_until TIMESTAMPTZ`,
  `ALTER TABLE news ADD COLUMN IF NOT EXISTS featured_at TIMESTAMPTZ`,
  `CREATE INDEX IF NOT EXISTS idx_news_publish_at ON news(publish_at)`,
  `CREATE INDEX IF NOT EXISTS idx_news_status ON news(status)`,
  `CREATE INDEX IF NOT EXISTS idx_news_featured_until ON news(featured_until)`,
];

export const BACKFILL_PUBLISHED_TIME = `
  UPDATE news
  SET published_time = created_at
  WHERE published_time IS NULL
    AND status = 'published'
`;

const HTTPS_WWW = "https://www.bers.mn/";

function rewriteHttpBersPrefix(column) {
  return `replace(replace(${column}, 'http://www.bers.mn/', '${HTTPS_WWW}'), 'http://bers.mn/', '${HTTPS_WWW}')`;
}

function httpBersPrefixMatch(column) {
  return `${column} LIKE 'http://www.bers.mn/%' OR ${column} LIKE 'http://bers.mn/%'`;
}

/**
 * Old uploads were saved as http://bers.mn/uploads/... behind nginx.
 * Safari will not load those. Rewriting only the http prefixes is idempotent:
 * a second run matches no rows.
 */
export const REWRITE_HTTP_BERS_URLS = [
  `
    UPDATE news
    SET
      image = ${rewriteHttpBersPrefix("image")},
      author_image = ${rewriteHttpBersPrefix("author_image")}
    WHERE ${httpBersPrefixMatch("image")}
       OR ${httpBersPrefixMatch("author_image")}
  `,
  `
    UPDATE ads
    SET image = ${rewriteHttpBersPrefix("image")}
    WHERE ${httpBersPrefixMatch("image")}
  `,
  `
    UPDATE users
    SET image = ${rewriteHttpBersPrefix("image")}
    WHERE ${httpBersPrefixMatch("image")}
  `,
];

export async function applyMigrations(client) {
  const schema = fs.readFileSync(path.join(__dirname, "schema.sql"), "utf8");
  await client.query(schema);
  for (const sql of ALTERS) {
    await client.query(sql);
  }
  await client.query(BACKFILL_PUBLISHED_TIME);
  for (const sql of REWRITE_HTTP_BERS_URLS) {
    await client.query(sql);
  }
}

export async function backfillPublishedTime(client) {
  await client.query(BACKFILL_PUBLISHED_TIME);
}

export async function prepareDatabase() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await applyMigrations(client);
    await client.query("COMMIT");
  } catch (err) {
    try {
      await client.query("ROLLBACK");
    } catch {
      // The connection may already be closed.
    }
    throw err;
  } finally {
    client.release();
  }
}

async function run() {
  try {
    await prepareDatabase();
    console.log("Database migrations applied");
  } catch (err) {
    console.error("Migration failed:", err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

const entry = process.argv[1] || "";
if (entry.endsWith("migrate.js")) {
  run();
}

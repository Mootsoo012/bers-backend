# BERS.mn Backend

Minimal Express.js + PostgreSQL API for the news site.

## Setup

1. Create Postgres database:

```bash
createdb bers_news
```

2. Copy env and install:

```bash
cp .env.example .env
npm install
```

3. Init schema + seed:

```bash
npm run db:init
```

4. Start:

```bash
npm run dev
```

API: `http://localhost:4000`

## Auth

Default admin after `npm run db:init`:

- Email: `admin@bers.mn`
- Password: `admin123`

Roles:
- `admin` — мэдээ + хэрэглэгч удирдлага
- `publisher` — зөвхөн мэдээ

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/auth/login` | Login |
| GET | `/api/auth/me` | Current user |
| POST | `/api/auth/logout` | Logout |
| GET/POST/DELETE | `/api/users` | Users (admin only) |

| Method | Path | Description |
|--------|------|-------------|
| GET | `/health` | Health check |
| GET | `/api/categories` | All categories |
| GET | `/api/categories/:slug` | One category |
| GET | `/api/news` | Published news (`?category=slug&limit=10`). Drafts and future `publishAt` are hidden. |
| GET | `/api/news?status=draft` | Drafts. Staff only; anonymous callers get an empty list. |
| GET | `/api/news?includeScheduled=1` | Staff also see articles whose `publishAt` is still in the future. |
| GET | `/api/news/popular?limit=5` | Popular / latest public news |
| GET | `/api/news/:slug` | One public article. Staff also receive drafts and scheduled articles. `:slug` may also be the numeric id. |
| POST | `/api/news` | Create article (staff) |
| PUT | `/api/news/:slug` | Update article (staff). `:slug` may also be the numeric id. |
| PATCH | `/api/news/:slug` | Partial update (staff). Send only the fields to change. `:slug` may also be the numeric id. |
| DELETE | `/api/news/:slug` | Delete article (staff) |
| POST | `/api/news/:slug/view` | Count one public view. No auth. |
| PUT | `/api/news/:slug/feature` | Set or clear the home-hero pin (staff) |

List responses include `meta.statusFilter` of `"published"` or `"draft"`.

### Create news body

```json
{
  "slug": "my-article",
  "categorySlug": "law-policy",
  "title": "Гарчиг",
  "summary": "Товч",
  "content": "Дэлгэрэнгүй",
  "author": "Нэр",
  "image": "https://...",
  "date": "2026-07-24",
  "publishAt": "2026-12-08T16:00:00.000Z",
  "status": "published",
  "published": true,
  "keyPoints": ["Эхний санаа", "Хоёр дахь санаа"],
  "titleEn": "Headline",
  "summaryEn": "Short English summary",
  "contentEn": "English body",
  "keyPointsEn": ["First point", "Second point"]
}
```

`date` is the calendar day shown on the article (`YYYY-MM-DD`). `createdAt`, `publishedAt`, and `updatedAt` are full ISO datetimes. `publishAt` is optional. Omit it, or send `null`, to publish immediately (existing articles already work this way). Send a future ISO timestamp to keep the article off every public read until that moment. No cron: list, popular, slug, and comment routes hide a row while `publish_at` is in the future. Staff with `Authorization: Bearer …` and `?includeScheduled=1` on `GET /api/news` can see those rows. `GET /api/news/:slug` returns a future article only to staff.

`status` is `"draft"` or `"published"`. `published: false` is the same as a draft. Omit both to keep the previous behavior and publish. Drafts are hidden from public list, detail, popular, and comment routes.

`keyPoints` is an array of strings, or one string with a point per line. It is returned on the article. Omit it on update to leave the stored points unchanged.

`titleEn`, `summaryEn`, `contentEn`, and `keyPointsEn` are optional English copies stored beside the Mongolian fields. They are returned on list and detail. Omit them and the stored Mongolian text and any English already saved stay as they are. `null` or `""` clears that English field. `keyPointsEn` uses the same array or one-point-per-line string as `keyPoints`. Existing rows stay `null` until a translation is saved.

`PATCH /api/news/:slug` (or `PATCH /api/news/:id`) updates only the keys present in the body, so an article can be backfilled with English fields without resending the Mongolian title, summary, content, or key points. `PUT` still requires `slug`, `categorySlug`, and `title`. Omitting the English keys on `PUT` leaves them in place.

`PUT /api/news/:slug/feature` with `{ "featuredUntil": "<ISO>", "featuredAt": "<ISO>" }` pins the article on the home hero until that time. Send nulls to unpin. The same fields come back on list and detail.

`POST /api/news/:slug/view` increments `views`. The counter is included on news responses, including the admin list. Drafts and not-yet-public articles are not counted.

### Migrations

Starting the API (`npm start` or `npm run dev`) applies idempotent migrations before it listens: new columns use `ADD COLUMN IF NOT EXISTS` and safe defaults (`status` defaults to `published`, `views` to `0`). `title_en`, `summary_en`, `content_en`, and `key_points_en` are nullable with no default, so existing rows stay `NULL` and the add does not rewrite the table. The same startup pass rewrites stored `http://bers.mn/` and `http://www.bers.mn/` prefixes to `https://www.bers.mn/` on news images, ad images, and user and author avatars. A deploy or restart is enough. Running the migration twice is a no-op.

Upload URLs are always `https`. Set `PUBLIC_BASE_URL` to override the origin. When it is unset, uploads use `https://www.bers.mn`. `PORT` and `DATABASE_URL` are unchanged.

`npm run db:migrate` runs those same steps without seeding. `npm run db:init` is still the first-time setup; it also re-runs the seed.

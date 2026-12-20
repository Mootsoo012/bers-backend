import { Router } from "express";
import { query } from "../db/pool.js";
import { PUBLIC_NEWS_PREDICATE } from "../lib/publish.js";
import { optionalStaff, requireAdmin } from "../middleware/auth.js";

const router = Router({ mergeParams: true });

function mapComment(row) {
  return {
    id: row.id,
    newsId: row.news_id,
    parentId: row.parent_id || null,
    authorName: row.author_name,
    body: row.body,
    createdAt: row.created_at,
  };
}

function buildCommentTree(rows) {
  const items = rows.map(mapComment);
  const byId = new Map(items.map((item) => [item.id, { ...item, replies: [] }]));
  const roots = [];

  for (const item of byId.values()) {
    if (item.parentId && byId.has(item.parentId)) {
      byId.get(item.parentId).replies.push(item);
    } else {
      roots.push(item);
    }
  }

  const sortRecursive = (list) => {
    list.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
    list.forEach((node) => sortRecursive(node.replies));
  };

  // Root comments: newest first; replies: oldest first (conversation order)
  roots.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  roots.forEach((node) => sortRecursive(node.replies));

  return roots;
}

function countComments(nodes) {
  return nodes.reduce(
    (sum, node) => sum + 1 + countComments(node.replies || []),
    0
  );
}

async function getNewsIdBySlug(slug, staff) {
  const { rows } = await query(
    `SELECT n.id FROM news n
     WHERE n.slug = $1
       AND ($2::boolean OR ${PUBLIC_NEWS_PREDICATE})`,
    [slug, Boolean(staff)]
  );
  return rows[0]?.id || null;
}

router.use(optionalStaff);

router.get("/", async (req, res) => {
  try {
    const newsId = await getNewsIdBySlug(req.params.slug, req.user);
    if (!newsId) {
      return res.status(404).json({ data: null, error: "Мэдээ олдсонгүй" });
    }

    const { rows } = await query(
      `SELECT id, news_id, parent_id, author_name, body, created_at
       FROM comments
       WHERE news_id = $1
       ORDER BY created_at ASC`,
      [newsId]
    );

    const tree = buildCommentTree(rows);
    res.json({
      data: {
        comments: tree,
        total: countComments(tree),
      },
    });
  } catch (err) {
    console.error(err);
    res.status(500).json({ data: null, error: "Сэтгэгдэл ачаалж чадсангүй" });
  }
});

router.post("/", async (req, res) => {
  try {
    const newsId = await getNewsIdBySlug(req.params.slug, req.user);
    if (!newsId) {
      return res.status(404).json({ data: null, error: "Мэдээ олдсонгүй" });
    }

    const { authorName, body, parentId = null } = req.body || {};
    const name = String(authorName || "").trim();
    const text = String(body || "").trim();
    const parent =
      parentId === null || parentId === undefined || parentId === ""
        ? null
        : Number(parentId);

    if (!name || !text) {
      return res.status(400).json({
        data: null,
        error: "Нэр болон сэтгэгдэл шаардлагатай",
      });
    }

    if (name.length > 80) {
      return res.status(400).json({ data: null, error: "Нэр хэт урт байна" });
    }

    if (text.length > 2000) {
      return res.status(400).json({
        data: null,
        error: "Сэтгэгдэл хэт урт байна (2000 тэмдэгт)",
      });
    }

    if (parent !== null) {
      if (!Number.isInteger(parent)) {
        return res.status(400).json({ data: null, error: "Буруу parentId" });
      }

      const parentRow = await query(
        `SELECT id FROM comments WHERE id = $1 AND news_id = $2`,
        [parent, newsId]
      );
      if (!parentRow.rows[0]) {
        return res.status(400).json({
          data: null,
          error: "Хариулах сэтгэгдэл олдсонгүй",
        });
      }
    }

    const { rows } = await query(
      `INSERT INTO comments (news_id, parent_id, author_name, body)
       VALUES ($1, $2, $3, $4)
       RETURNING id, news_id, parent_id, author_name, body, created_at`,
      [newsId, parent, name, text]
    );

    res.status(201).json({ data: { ...mapComment(rows[0]), replies: [] } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ data: null, error: "Сэтгэгдэл илгээж чадсангүй" });
  }
});

router.delete("/:id", ...requireAdmin, async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) {
      return res.status(400).json({ data: null, error: "Буруу ID" });
    }

    const newsId = await getNewsIdBySlug(req.params.slug, req.user);
    if (!newsId) {
      return res.status(404).json({ data: null, error: "Мэдээ олдсонгүй" });
    }

    const { rows } = await query(
      `DELETE FROM comments WHERE id = $1 AND news_id = $2 RETURNING id`,
      [id, newsId]
    );

    if (!rows[0]) {
      return res.status(404).json({ data: null, error: "Сэтгэгдэл олдсонгүй" });
    }

    res.json({ data: { ok: true } });
  } catch (err) {
    console.error(err);
    res.status(500).json({ data: null, error: "Устгаж чадсангүй" });
  }
});

export default router;

import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Router } from "express";
import multer from "multer";
import { uploadFileUrl } from "../lib/publicUrl.js";
import { requireStaff } from "../middleware/auth.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const uploadsDir = "/var/www/bers/uploads";

if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || ".jpg";
    const safeExt = [".jpg", ".jpeg", ".png", ".webp", ".gif"].includes(ext)
      ? ext
      : ".jpg";
    cb(null, `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      return cb(new Error("Зөвхөн зураг оруулна"));
    }
    cb(null, true);
  },
});

const router = Router();

router.post("/", ...requireStaff, (req, res) => {
  upload.single("file")(req, res, (err) => {
    if (err) {
      return res.status(400).json({ data: null, error: err.message });
    }
    if (!req.file) {
      return res.status(400).json({ data: null, error: "Файл олдсонгүй" });
    }

    const url = uploadFileUrl(req.file.filename);

    res.status(201).json({
      data: {
        filename: req.file.filename,
        url,
        mimeType: req.file.mimetype,
        size: req.file.size,
      },
    });
  });
});

export default router;

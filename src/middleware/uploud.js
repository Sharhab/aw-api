const multer = require("multer");

// Keep uploads in memory only. New images are streamed to Cloudinary;
// no temporary files are written to the API server's filesystem.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 8 * 1024 * 1024, // 8MB
    files: 1,
  },
  fileFilter: (_req, file, cb) => {
    const allowedTypes = new Set([
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "image/avif",
    ]);

    if (!allowedTypes.has(file.mimetype)) {
      return cb(new Error("Only JPEG, PNG, WebP, GIF, and AVIF images are allowed"));
    }

    cb(null, true);
  },
});

module.exports = upload;

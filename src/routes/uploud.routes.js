const router = require("express").Router();
const multer = require("multer");
const upload = require("../middleware/uploud");

router.post("/image", (req, res) => {
  upload.single("file")(req, res, (err) => {
    if (err instanceof multer.MulterError) {
      if (err.code === "LIMIT_FILE_SIZE") {
        return res.status(400).json({
          message: "Image too large. Please upload an image below 8MB.",
        });
      }

      return res.status(400).json({ message: err.message });
    }

    if (err) {
      return res.status(400).json({
        message: err.message || "Upload failed",
      });
    }

    if (!req.file) {
      return res.status(400).json({
        message: "No file uploaded",
      });
    }

    const fileUrl = `http://localhost:4000/uploads/${req.file.filename}`;

    res.json({
      message: "Upload successful",
      url: fileUrl,
      filename: req.file.filename,
      size: req.file.size,
    });
  });
});

module.exports = router;
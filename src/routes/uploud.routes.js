const router = require("express").Router();
const multer = require("multer");
const upload = require("../middleware/uploud");
const { uploadImageToCloudinary } = require("../services/cloudinary");
const { auth, allowRoles } = require("../middleware/auth");
const { tenantScope } = require("../middleware/tenantScop");

// Image uploads are for authenticated business/admin workflows only.
// Customer accounts must never be able to upload images.
router.use(auth, allowRoles("tenant_admin", "super_admin", "staff"), tenantScope);

router.post("/image", (req, res) => {
  upload.single("file")(req, res, async (err) => {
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

    try {
      const image = await uploadImageToCloudinary(req.file);

      // Preserve the existing response fields used by clients.
      // "filename" now contains Cloudinary's public ID, not a local filename.
      return res.json({
        message: "Upload successful",
        url: image.url,
        filename: image.publicId,
        publicId: image.publicId,
        size: image.size,
        format: image.format,
      });
    } catch (error) {
      console.error("Cloudinary image upload failed:", error.message);
      return res.status(error.status || 502).json({
        message: error.message || "Image upload failed",
      });
    }
  });
});

module.exports = router;

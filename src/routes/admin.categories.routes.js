const router = require("express").Router();
const { z } = require("zod");

const Category = require("../models/Category");
const { auth } = require("../middleware/auth");
const { requireRole } = require("../middleware/requireRole");
const { tenantScope } = require("../middleware/tenantScop");

router.use(auth, requireRole("super_admin", "tenant_admin", "staff"), tenantScope);

function normalizeKey(s) {
  return String(s)
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")       // spaces -> underscore
    .replace(/[^a-z0-9_]/g, "_") // keep safe chars
    .replace(/_+/g, "_")        // collapse multiple _
    .replace(/^_+|_+$/g, "");   // trim _
}

// LIST
router.get("/", async (req, res, next) => {
  try {
    const tenantId = req.tenantId; // tenantScope guarantees it
    const items = await Category.find({ tenantId }).sort({ createdAt: -1 }).lean();
    res.json(items);
  } catch (e) {
    next(e);
  }
});

// CREATE
router.post("/", async (req, res, next) => {
  try {
    const tenantId = req.tenantId;

    const schema = z.object({
      key: z.string().min(2),
      title: z.string().min(2),
      subtitle: z.string().optional(),
      icon: z.string().optional(),
      colors: z.array(z.string()).min(2).optional(),
      isActive: z.boolean().optional(),
    });

    const body = schema.parse(req.body);

    const key = normalizeKey(body.key);
    if (!key) return res.status(400).json({ message: "Invalid category key" });

    // ✅ prevent duplicates per tenant
    const exists = await Category.findOne({ tenantId, key }).lean();
    if (exists) return res.status(409).json({ message: "Category key already exists for this tenant" });

    const created = await Category.create({
      tenantId,
      key,
      title: body.title,
      subtitle: body.subtitle || "",
      icon: body.icon || "🏪",
      colors: body.colors || ["#111827", "#334155"],
      isActive: body.isActive ?? true,
    });

    res.status(201).json(created);
  } catch (e) {
    next(e);
  }
});

// UPDATE (only title/subtitle/icon/colors/isActive)
router.patch("/:id", async (req, res, next) => {
  try {
    const tenantId = req.tenantId;

    const schema = z.object({
      title: z.string().optional(),
      subtitle: z.string().optional(),
      icon: z.string().optional(),
      colors: z.array(z.string()).min(2).optional(),
      isActive: z.boolean().optional(),
    });

    const body = schema.parse(req.body);

    const updated = await Category.findOneAndUpdate(
      { _id: req.params.id, tenantId },
      { $set: body },
      { new: true }
    ).lean();

    if (!updated) return res.status(404).json({ message: "Not found" });
    res.json(updated);
  } catch (e) {
    next(e);
  }
});

// DELETE
router.delete("/:id", async (req, res, next) => {
  try {
    const tenantId = req.tenantId;

    const del = await Category.findOneAndDelete({ _id: req.params.id, tenantId }).lean();
    if (!del) return res.status(404).json({ message: "Not found" });
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
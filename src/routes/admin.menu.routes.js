const router = require("express").Router();
const { z } = require("zod");

const MenuItem = require("../models/MenuItem");
const Shop = require("../models/Shop");
const { auth } = require("../middleware/auth");
const { requireRole } = require("../middleware/requireRole");
const { tenantScope } = require("../middleware/tenantScop");

router.use(auth, requireRole("super_admin", "tenant_admin", "staff"), tenantScope);

router.get("/:shopId", async (req, res, next) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ message: "tenantId required for super_admin" });
    }

    const items = await MenuItem.find({ tenantId, shopId: req.params.shopId })
      .sort({ createdAt: -1 })
      .lean();

    res.json(items);
  } catch (e) {
    next(e);
  }
});

router.post("/:shopId", async (req, res, next) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ message: "tenantId required for super_admin" });
    }

    const shop = await Shop.findOne({ _id: req.params.shopId, tenantId });
    if (!shop) return res.status(404).json({ message: "Shop not found" });

    const schema = z.object({
      name: z.string().min(2),
      description: z.string().optional(),
      price: z.number().int().nonnegative(),
      imageUrl: z.string().optional(),
      isAvailable: z.boolean().optional(),
    });

    const body = schema.parse(req.body);

    const created = await MenuItem.create({
      tenantId,
      shopId: shop._id,
      name: body.name,
      description: body.description || "",
      price: body.price,
      imageUrl: body.imageUrl || "",
      isAvailable: body.isAvailable ?? true,
    });

    res.json(created);
  } catch (e) {
    next(e);
  }
});

router.patch("/item/:id", async (req, res, next) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ message: "tenantId required for super_admin" });
    }

    const schema = z.object({
      name: z.string().optional(),
      description: z.string().optional(),
      price: z.number().int().nonnegative().optional(),
      imageUrl: z.string().optional(),
      isAvailable: z.boolean().optional(),
    });

    const body = schema.parse(req.body);

    const updated = await MenuItem.findOneAndUpdate(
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

router.delete("/item/:id", async (req, res, next) => {
  try {
    const tenantId = req.tenantId;
    if (!tenantId) {
      return res.status(400).json({ message: "tenantId required for super_admin" });
    }

    const del = await MenuItem.findOneAndDelete({ _id: req.params.id, tenantId }).lean();
    if (!del) return res.status(404).json({ message: "Not found" });

    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
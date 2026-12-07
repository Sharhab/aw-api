const router = require("express").Router();
const Shop = require("../models/Shop");
const Category = require("../models/Category");

const { auth } = require("../middleware/auth");
const { requireRole } = require("../middleware/requireRole");
const { tenantScope } = require("../middleware/tenantScop");

router.use(auth);
router.use(requireRole("tenant_admin", "super_admin"));
router.use(tenantScope);

function normalizeKey(s) {
  return String(s || "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_")
    .replace(/[^a-z0-9_]/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function normalizeRiderPhone(value) {
  const phone = String(value || "").trim();
  if (!phone) return "";
  const compact = phone.replace(/[\s()-]/g, "");
  if (!/^\+?[0-9]{7,15}$/.test(compact)) {
    const error = new Error("Enter a valid assigned rider phone number");
    error.statusCode = 400;
    throw error;
  }
  return compact;
}

// GET /admin/shops?category=restaurant&q=burger
router.get("/", async (req, res, next) => {
  try {
    const { category, q } = req.query;
    const filter = { tenantId: req.tenantId };
    if (category) filter.categoryKey = normalizeKey(String(category));
    if (q) filter.name = { $regex: String(q), $options: "i" };
    const items = await Shop.find(filter).sort({ createdAt: -1 }).lean();
    res.json(items);
  } catch (e) {
    next(e);
  }
});

// GET /admin/shops/:id
router.get("/:id", async (req, res, next) => {
  try {
    const shop = await Shop.findOne({
      _id: req.params.id,
      tenantId: req.tenantId,
    }).lean();
    if (!shop) return res.status(404).json({ message: "Shop not found" });
    res.json(shop);
  } catch (e) {
    next(e);
  }
});

// POST /admin/shops
router.post("/", async (req, res, next) => {
  try {
    const {
      categoryKey,
      categoryId,
      name,
      description,
      popularFoods,
      isOpen,
      logoUrl,
      location,
      riderPhone,
    } = req.body || {};

    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ message: "Shop name is required (min 2 chars)" });
    }

    const key = normalizeKey(categoryKey);
    const cat = await Category.findOne({
      tenantId: req.tenantId,
      ...(categoryId ? { _id: categoryId } : { key }),
    }).lean();

    if (!cat) {
      const available = await Category.find({ tenantId: req.tenantId })
        .select("key title")
        .lean();
      return res.status(400).json({
        message: "Invalid categoryKey for this tenant",
        received: { categoryKey, normalizedKey: key, categoryId: categoryId || null },
        available,
      });
    }

    const pickupLat = Number(location?.lat);
    const pickupLng = Number(location?.lng);
    if (
      !Number.isFinite(pickupLat) ||
      !Number.isFinite(pickupLng) ||
      pickupLat < -90 || pickupLat > 90 ||
      pickupLng < -180 || pickupLng > 180
    ) {
      return res.status(400).json({
        message: "Valid restaurant pickup GPS latitude and longitude are required",
      });
    }

    const created = await Shop.create({
      tenantId: req.tenantId,
      categoryKey: cat.key,
      name: String(name).trim(),
      description: description ? String(description).trim() : "",
      popularFoods: Array.isArray(popularFoods) ? [...new Set(popularFoods.map((v) => String(v).trim().slice(0, 60)).filter(Boolean))].slice(0, 20) : [],
      isOpen: typeof isOpen === "boolean" ? isOpen : true,
      logoUrl: logoUrl ? String(logoUrl).trim() : "",
      riderPhone: normalizeRiderPhone(riderPhone),
      location: {
        address: location?.address ? String(location.address).trim() : "",
        lat: pickupLat,
        lng: pickupLng,
      },
    });

    res.status(201).json(created);
  } catch (e) {
    if (e.statusCode) return res.status(e.statusCode).json({ message: e.message });
    next(e);
  }
});

// PUT /admin/shops/:id
router.put("/:id", async (req, res, next) => {
  try {
    const {
      categoryKey,
      categoryId,
      name,
      description,
      popularFoods,
      isOpen,
      logoUrl,
      location,
      riderPhone,
    } = req.body || {};

    const updates = {};

    if (categoryKey !== undefined || categoryId !== undefined) {
      const key = normalizeKey(categoryKey);
      const cat = await Category.findOne({
        tenantId: req.tenantId,
        ...(categoryId ? { _id: categoryId } : { key }),
      }).lean();

      if (!cat) {
        return res.status(400).json({
          message: "Invalid categoryKey for this tenant",
          received: { categoryKey, normalizedKey: key, categoryId: categoryId || null },
        });
      }
      updates.categoryKey = cat.key;
    }

    if (name !== undefined) updates.name = String(name).trim();
    if (description !== undefined) updates.description = String(description).trim();
    if (popularFoods !== undefined) updates.popularFoods = Array.isArray(popularFoods) ? [...new Set(popularFoods.map((v) => String(v).trim().slice(0, 60)).filter(Boolean))].slice(0, 20) : [];
    if (isOpen !== undefined) updates.isOpen = !!isOpen;
    if (logoUrl !== undefined) updates.logoUrl = String(logoUrl).trim();
    if (riderPhone !== undefined) updates.riderPhone = normalizeRiderPhone(riderPhone);

    if (location !== undefined) {
      updates.location = {
        address: location?.address ? String(location.address).trim() : "",
        lat: typeof location?.lat === "number" ? location.lat : undefined,
        lng: typeof location?.lng === "number" ? location.lng : undefined,
      };
    }

    const updated = await Shop.findOneAndUpdate(
      { _id: req.params.id, tenantId: req.tenantId },
      updates,
      { new: true, runValidators: true }
    ).lean();

    if (!updated) return res.status(404).json({ message: "Shop not found" });
    res.json(updated);
  } catch (e) {
    if (e.statusCode) return res.status(e.statusCode).json({ message: e.message });
    next(e);
  }
});

// DELETE /admin/shops/:id
router.delete("/:id", async (req, res, next) => {
  try {
    const deleted = await Shop.findOneAndDelete({
      _id: req.params.id,
      tenantId: req.tenantId,
    }).lean();
    if (!deleted) return res.status(404).json({ message: "Shop not found" });
    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

module.exports = router;

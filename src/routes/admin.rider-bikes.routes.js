const router = require("express").Router();
const RiderBike = require("../models/RiderBike");

const { auth } = require("../middleware/auth");
const { requireRole } = require("../middleware/requireRole");
const { tenantScope } = require("../middleware/tenantScop");

router.use(auth);
router.use(requireRole("tenant_admin", "super_admin"));
router.use(tenantScope);

router.get("/", async (req, res, next) => {
  try {
    if (!req.tenantId) {
      return res.status(400).json({ message: "Missing tenant scope (x-tenant-id)" });
    }

    const items = await RiderBike.find({ tenantId: req.tenantId })
      .sort({ createdAt: -1 })
      .lean();

    res.json(items);
  } catch (e) {
    next(e);
  }
});

router.post("/", async (req, res, next) => {
  try {
    if (!req.tenantId) {
      return res.status(400).json({ message: "Missing tenant scope (x-tenant-id)" });
    }

    const { name, description, imageUrl, baseFare, pricePerKm, isActive } = req.body || {};

    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ message: "Bike name is required" });
    }

    const created = await RiderBike.create({
      tenantId: req.tenantId,
      name: String(name).trim(),
      description: description ? String(description) : "",
      imageUrl: imageUrl ? String(imageUrl) : "",
      baseFare: Number(baseFare || 500),
      pricePerKm: Number(pricePerKm || 150),
      isActive: typeof isActive === "boolean" ? isActive : true,
    });

    res.status(201).json(created);
  } catch (e) {
    next(e);
  }
});

router.put("/:id", async (req, res, next) => {
  try {
    if (!req.tenantId) {
      return res.status(400).json({ message: "Missing tenant scope (x-tenant-id)" });
    }

    const { name, description, imageUrl, baseFare, pricePerKm, isActive } = req.body || {};
    const updates = {};

    if (name !== undefined) updates.name = String(name).trim();
    if (description !== undefined) updates.description = String(description);
    if (imageUrl !== undefined) updates.imageUrl = String(imageUrl);
    if (baseFare !== undefined) updates.baseFare = Number(baseFare);
    if (pricePerKm !== undefined) updates.pricePerKm = Number(pricePerKm);
    if (isActive !== undefined) updates.isActive = !!isActive;

    const updated = await RiderBike.findOneAndUpdate(
      { _id: req.params.id, tenantId: req.tenantId },
      updates,
      { new: true }
    ).lean();

    if (!updated) return res.status(404).json({ message: "Bike not found" });

    res.json(updated);
  } catch (e) {
    next(e);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    if (!req.tenantId) {
      return res.status(400).json({ message: "Missing tenant scope (x-tenant-id)" });
    }

    const deleted = await RiderBike.findOneAndDelete({
      _id: req.params.id,
      tenantId: req.tenantId,
    }).lean();

    if (!deleted) return res.status(404).json({ message: "Bike not found" });

    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
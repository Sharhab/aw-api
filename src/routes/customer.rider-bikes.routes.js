const router = require("express").Router();
const RiderBike = require("../models/RiderBike");

// Customer app is global: no tenant header needed
router.get("/", async (req, res, next) => {
  try {
    const tenantId = String(req.query.tenantId || "");\n    if (!tenantId) return res.status(400).json({ message: "tenantId is required" });\n    const items = await RiderBike.find({ tenantId, isActive: true })
      .sort({ createdAt: -1 })
      .lean();

    res.json(items);
  } catch (e) {
    next(e);
  }
});

module.exports = router;
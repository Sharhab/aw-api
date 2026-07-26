const router = require("express").Router();
const RiderBike = require("../models/RiderBike");

// Customer app is global: no tenant header needed
router.get("/", async (_req, res, next) => {
  try {
    const items = await RiderBike.find({ isActive: true })
      .sort({ createdAt: -1 })
      .lean();

    res.json(items);
  } catch (e) {
    next(e);
  }
});

module.exports = router;
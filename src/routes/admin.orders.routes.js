const router = require("express").Router();
const Order = require("../models/Order");

const { auth } = require("../middleware/auth");
const { requireRole } = require("../middleware/requireRole");
const { tenantScope } = require("../middleware/tenantScop");

router.use(auth);
router.use(requireRole("tenant_admin", "super_admin"));
router.use(tenantScope);

// LIST ORDERS
router.get("/", async (req, res, next) => {
  try {
    if (!req.tenantId) {
      return res
        .status(400)
        .json({ message: "Missing tenant scope (x-tenant-id)" });
    }

    const { status, shopId } = req.query;
    const filter = { tenantId: req.tenantId };

    if (status) filter.orderStatus = String(status);
    if (shopId) filter.shopId = String(shopId);

    const items = await Order.find(filter)
      .populate("shopId", "name logoUrl categoryKey location") // ✅ NEW
      .sort({ createdAt: -1 })
      .lean();

    res.json(items);
  } catch (e) {
    next(e);
  }
});

// GET ONE ORDER
router.get("/:id", async (req, res, next) => {
  try {
    if (!req.tenantId) {
      return res
        .status(400)
        .json({ message: "Missing tenant scope (x-tenant-id)" });
    }

    const item = await Order.findOne({
      _id: req.params.id,
      tenantId: req.tenantId,
    })
      .populate("shopId", "name logoUrl categoryKey location") // ✅ NEW
      .lean();

    if (!item) return res.status(404).json({ message: "Order not found" });

    res.json(item);
  } catch (e) {
    next(e);
  }
});

// UPDATE ORDER STATUS
router.put("/:id/status", async (req, res, next) => {
  try {
    if (!req.tenantId) {
      return res
        .status(400)
        .json({ message: "Missing tenant scope (x-tenant-id)" });
    }

    const { orderStatus, paymentStatus, assignedRiderName, assignedRiderPhone } = req.body || {};
    const updates = {};
    if (assignedRiderName !== undefined || assignedRiderPhone !== undefined) {
      const riderName = String(assignedRiderName || "").trim();
      const riderPhone = String(assignedRiderPhone || "").trim().replace(/[\s()-]/g, "");
      if (!riderName || riderName.length > 80 || !/^\+?[0-9]{7,15}$/.test(riderPhone)) {
        return res.status(400).json({
          message: "Enter the assigned rider's full name and a valid phone number",
        });
      }
      updates.assignedRiderName = riderName;
      updates.assignedRiderPhone = riderPhone;
    }

    const allowedOrderStatuses = [
      "pending",
      "confirmed",
      "preparing",
      "ready",
      "out_for_delivery",
      "delivered",
      "cancelled",
    ];

    const allowedPaymentStatuses = ["pending", "paid", "failed"];

    if (orderStatus !== undefined) {
      if (!allowedOrderStatuses.includes(orderStatus)) {
        return res.status(400).json({ message: "Invalid orderStatus" });
      }
      updates.orderStatus = orderStatus;
    }

    if (paymentStatus !== undefined) {
      if (!allowedPaymentStatuses.includes(paymentStatus)) {
        return res.status(400).json({ message: "Invalid paymentStatus" });
      }
      updates.paymentStatus = paymentStatus;
    }

    const updated = await Order.findOneAndUpdate(
      { _id: req.params.id, tenantId: req.tenantId },
      updates,
      { new: true }
    )
      .populate("shopId", "name logoUrl categoryKey location") // ✅ keep consistent
      .lean();

    if (!updated) return res.status(404).json({ message: "Order not found" });

    res.json(updated);
  } catch (e) {
    next(e);
  }
});

module.exports = router;
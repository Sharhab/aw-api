const router = require("express").Router();
const mongoose = require("mongoose");

const Order = require("../models/Order");
const Shop = require("../models/Shop");
const MenuItem = require("../models/MenuItem");
const { isKadunaAddress, serviceAreaErrorMessage } = require("../utils/serviceArea");

router.post("/", async (req, res, next) => {
  try {
    const {
      type,
      shopId,
      customerName,
      customerPhone,
      deliveryAddress,
      address,
      note,
      items,
      paymentMethod,
      paymentStatus,
      paystackRef,
      amount,
      phone,
      rider,
    } = req.body || {};

    if (type === "rider") {
      if (!rider?.pickup || !rider?.dropoff) {
        return res.status(400).json({ message: "Rider pickup and dropoff are required" });
      }

      if (!rider?.phone && !phone) {
        return res.status(400).json({ message: "Customer phone is required" });
      }

      const pickupAddress = rider?.pickup?.address || "";
      const dropoffAddress = rider?.dropoff?.address || "";

      if (!isKadunaAddress(pickupAddress) || !isKadunaAddress(dropoffAddress)) {
        return res.status(400).json({ message: serviceAreaErrorMessage() });
      }

      const created = await Order.create({
        tenantId: rider?.bike?.tenantId || null,
        type: "rider",
        shopId: null,
        customerName: customerName || "Rider Customer",
        customerPhone: String(phone || rider.phone || ""),
        deliveryAddress: String(address || deliveryAddress || dropoffAddress || ""),
        note: note ? String(note) : "",
        items: [],
        subtotal: Number(amount || rider.amount || 0),
        deliveryFee: 0,
        total: Number(amount || rider.amount || 0),
        paymentMethod: paymentMethod || "paystack",
        paymentStatus: paymentStatus || "paid",
        paystackRef: paystackRef || "",
        orderStatus: "pending",
        rider,
      });

      return res.status(201).json(created);
    }

    if (!shopId || !mongoose.Types.ObjectId.isValid(shopId)) {
      return res.status(400).json({ message: "Valid shopId is required" });
    }

    const finalCustomerName = customerName || "Customer";
    const finalCustomerPhone = customerPhone || phone || "";
    const finalDeliveryAddress = deliveryAddress || address || "";

    if (!finalCustomerName || String(finalCustomerName).trim().length < 2) {
      return res.status(400).json({ message: "Customer name is required" });
    }

    if (!finalCustomerPhone || String(finalCustomerPhone).trim().length < 5) {
      return res.status(400).json({ message: "Customer phone is required" });
    }

    if (!finalDeliveryAddress || String(finalDeliveryAddress).trim().length < 5) {
      return res.status(400).json({ message: "Delivery address is required" });
    }

    if (!isKadunaAddress(finalDeliveryAddress)) {
      return res.status(400).json({ message: serviceAreaErrorMessage() });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({ message: "Order items are required" });
    }

    const shop = await Shop.findOne({
      _id: shopId,
      isOpen: true,
    }).lean();

    if (!shop) {
      return res.status(404).json({ message: "Shop not found or closed" });
    }

    const itemIds = items
      .map((i) => i.itemId || i._id)
      .filter((id) => mongoose.Types.ObjectId.isValid(id));

    const dbItems = await MenuItem.find({
      _id: { $in: itemIds },
      tenantId: shop.tenantId,
      shopId: shop._id,
      isAvailable: true,
    }).lean();

    if (dbItems.length === 0) {
      return res.status(400).json({ message: "No valid menu items found" });
    }

    const normalizedItems = [];
    let subtotal = 0;

    for (const raw of items) {
      const rawId = raw.itemId || raw._id;
      const dbItem = dbItems.find((d) => String(d._id) === String(rawId));
      if (!dbItem) continue;

      const qty = Math.max(1, Number(raw.qty || raw.quantity || 1));

      normalizedItems.push({
        itemId: dbItem._id,
        name: dbItem.name,
        price: dbItem.price,
        qty,
        imageUrl: dbItem.imageUrl || "",
      });

      subtotal += dbItem.price * qty;
    }

    if (normalizedItems.length === 0) {
      return res.status(400).json({ message: "No valid order items after validation" });
    }

    const deliveryFee = 0;
    const total = Number(amount || subtotal + deliveryFee);

    const created = await Order.create({
      tenantId: shop.tenantId,
      type: "shop",
      shopId: shop._id,
      customerName: String(finalCustomerName).trim(),
      customerPhone: String(finalCustomerPhone).trim(),
      deliveryAddress: String(finalDeliveryAddress).trim(),
      note: note ? String(note) : "",
      items: normalizedItems,
      subtotal,
      deliveryFee,
      total,
      paymentMethod: paymentMethod || "paystack",
      paymentStatus: paymentStatus || "paid",
      paystackRef: paystackRef || "",
      orderStatus: "pending",
    });

    res.status(201).json(created);
  } catch (e) {
    next(e);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id).lean();

    if (!order) return res.status(404).json({ message: "Order not found" });

    res.json(order);
  } catch (e) {
    next(e);
  }
});

module.exports = router;
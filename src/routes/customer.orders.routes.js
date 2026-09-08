const router = require("express").Router();
const mongoose = require("mongoose");
const axios = require("axios");

const Order = require("../models/Order");
const Shop = require("../models/Shop");
const MenuItem = require("../models/MenuItem");
const {
  isKadunaAddress,
  serviceAreaErrorMessage,
} = require("../utils/serviceArea");

/**
 * Verify a Paystack transaction on the server.
 *
 * IMPORTANT:
 * PAYSTACK_SECRET_KEY must exist ONLY on the backend/Render.
 * Never put the secret key inside the Expo/mobile application.
 */
async function verifyPaystackTransaction(reference) {
  const secretKey = process.env.PAYSTACK_SECRET_KEY;

  if (!secretKey) {
    throw new Error("PAYSTACK_SECRET_KEY is not configured on the server");
  }

  const response = await axios.get(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(
      reference
    )}`,
    {
      headers: {
        Authorization: `Bearer ${secretKey}`,
        Accept: "application/json",
      },
      timeout: 15000,
    }
  );

  if (!response.data?.status || !response.data?.data) {
    throw new Error("Unable to verify Paystack transaction");
  }

  return response.data.data;
}

/**
 * Confirm Paystack payment before creating an order.
 */
async function confirmPayment(reference, expectedAmountNaira) {
  if (!reference || typeof reference !== "string") {
    return {
      ok: false,
      message: "Paystack payment reference is required",
    };
  }

  let transaction;

  try {
    transaction = await verifyPaystackTransaction(reference.trim());
  } catch (error) {
    console.error(
      "PAYSTACK VERIFICATION ERROR:",
      error?.response?.data || error?.message || error
    );

    return {
      ok: false,
      message: "Unable to verify payment with Paystack",
    };
  }

  /**
   * Paystack amounts are returned in the smallest currency unit.
   * For NGN, that means kobo.
   */
  const expectedAmountKobo = Math.round(Number(expectedAmountNaira) * 100);
  const paidAmountKobo = Number(transaction.amount);

  if (transaction.status !== "success") {
    return {
      ok: false,
      message: `Payment is not successful. Current status: ${transaction.status}`,
    };
  }

  if (transaction.currency !== "NGN") {
    return {
      ok: false,
      message: "Payment currency is not supported",
    };
  }

  if (paidAmountKobo !== expectedAmountKobo) {
    console.error("PAYMENT AMOUNT MISMATCH:", {
      reference,
      expectedAmountKobo,
      paidAmountKobo,
    });

    return {
      ok: false,
      message: "Payment amount does not match the order total",
    };
  }

  return {
    ok: true,
    transaction,
  };
}

/**
 * Create order only after successful Paystack verification.
 */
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
      paystackRef,
      phone,
      rider,
    } = req.body || {};

    /**
     * We currently create orders only after Paystack payment.
     */
    if (paymentMethod !== "paystack") {
      return res.status(400).json({
        message: "Payment must be completed through Paystack before creating an order",
      });
    }

    if (!paystackRef || typeof paystackRef !== "string") {
      return res.status(400).json({
        message: "Paystack payment reference is required",
      });
    }

    /**
     * =========================================================
     * RIDER ORDER
     * =========================================================
     */
    if (type === "rider") {
      if (!rider?.pickup || !rider?.dropoff) {
        return res.status(400).json({
          message: "Rider pickup and dropoff are required",
        });
      }

      if (!rider?.phone && !phone) {
        return res.status(400).json({
          message: "Customer phone is required",
        });
      }

      const pickupAddress = String(rider?.pickup?.address || "").trim();
      const dropoffAddress = String(rider?.dropoff?.address || "").trim();

      if (!isKadunaAddress(pickupAddress) || !isKadunaAddress(dropoffAddress)) {
        return res.status(400).json({
          message: serviceAreaErrorMessage(),
        });
      }

      const riderAmount = Number(rider?.amount);

      if (!Number.isFinite(riderAmount) || riderAmount <= 0) {
        return res.status(400).json({
          message: "Valid rider payment amount is required",
        });
      }

      /**
       * Verify payment BEFORE creating the order.
       */
      const payment = await confirmPayment(paystackRef, riderAmount);

      if (!payment.ok) {
        return res.status(402).json({
          message: payment.message,
        });
      }

      /**
       * Prevent the same Paystack reference from creating
       * multiple orders.
       */
      const existingOrder = await Order.findOne({
        paystackRef: paystackRef.trim(),
      }).lean();

      if (existingOrder) {
        return res.status(409).json({
          message: "This payment has already been used for an order",
          order: existingOrder,
        });
      }

      if (!rider?.bike?.tenantId) {
        return res.status(400).json({
          message: "Rider service provider information is missing",
        });
      }

      const created = await Order.create({
        tenantId: rider.bike.tenantId,
        type: "rider",
        shopId: null,

        customerName: String(customerName || "Rider Customer").trim(),

        customerPhone: String(
          phone || rider.phone || ""
        ).trim(),

        deliveryAddress: String(
          address ||
            deliveryAddress ||
            dropoffAddress
        ).trim(),

        note: note ? String(note).trim() : "",

        items: [],

        subtotal: riderAmount,
        deliveryFee: 0,
        total: riderAmount,

        paymentMethod: "paystack",
        paymentStatus: "paid",
        paystackRef: paystackRef.trim(),

        orderStatus: "pending",

        rider,
      });

      return res.status(201).json(created);
    }

    /**
     * =========================================================
     * SHOP ORDER
     * =========================================================
     */

    if (!shopId || !mongoose.Types.ObjectId.isValid(shopId)) {
      return res.status(400).json({
        message: "Valid shopId is required",
      });
    }

    const finalCustomerName = customerName || "Customer";
    const finalCustomerPhone = customerPhone || phone || "";
    const finalDeliveryAddress = deliveryAddress || address || "";

    if (
      !finalCustomerName ||
      String(finalCustomerName).trim().length < 2
    ) {
      return res.status(400).json({
        message: "Customer name is required",
      });
    }

    if (
      !finalCustomerPhone ||
      String(finalCustomerPhone).trim().length < 5
    ) {
      return res.status(400).json({
        message: "Customer phone is required",
      });
    }

    if (
      !finalDeliveryAddress ||
      String(finalDeliveryAddress).trim().length < 5
    ) {
      return res.status(400).json({
        message: "Delivery address is required",
      });
    }

    if (!isKadunaAddress(finalDeliveryAddress)) {
      return res.status(400).json({
        message: serviceAreaErrorMessage(),
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        message: "Order items are required",
      });
    }

    const shop = await Shop.findOne({
      _id: shopId,
      isOpen: true,
    }).lean();

    if (!shop) {
      return res.status(404).json({
        message: "Shop not found or closed",
      });
    }

    /**
     * Load the actual menu items and prices from MongoDB.
     *
     * We intentionally DO NOT trust the amount sent by the mobile app.
     */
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
      return res.status(400).json({
        message: "No valid menu items found",
      });
    }

    const normalizedItems = [];
    let subtotal = 0;

    for (const raw of items) {
      const rawId = raw.itemId || raw._id;

      const dbItem = dbItems.find(
        (d) => String(d._id) === String(rawId)
      );

      if (!dbItem) continue;

      const qty = Math.max(
        1,
        Number(raw.qty || raw.quantity || 1)
      );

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
      return res.status(400).json({
        message: "No valid order items after validation",
      });
    }

    /**
     * Calculate the amount from the server-side database data.
     */
    const deliveryFee = 0;
    const total = Number(subtotal + deliveryFee);

    if (!Number.isFinite(total) || total <= 0) {
      return res.status(400).json({
        message: "Invalid order total",
      });
    }

    /**
     * Verify Paystack payment BEFORE creating the order.
     */
    const payment = await confirmPayment(paystackRef, total);

    if (!payment.ok) {
      return res.status(402).json({
        message: payment.message,
      });
    }

    /**
     * Prevent duplicate order creation if the same
     * Paystack reference is submitted twice.
     */
    const existingOrder = await Order.findOne({
      paystackRef: paystackRef.trim(),
    }).lean();

    if (existingOrder) {
      return res.status(409).json({
        message: "This payment has already been used for an order",
        order: existingOrder,
      });
    }

    /**
     * Payment has now been verified successfully.
     * ONLY NOW do we create the order.
     */
    const created = await Order.create({
      tenantId: shop.tenantId,
      type: "shop",
      shopId: shop._id,

      customerName: String(finalCustomerName).trim(),

      customerPhone: String(finalCustomerPhone).trim(),

      deliveryAddress: String(finalDeliveryAddress).trim(),

      note: note ? String(note).trim() : "",

      items: normalizedItems,

      subtotal,
      deliveryFee,
      total,

      paymentMethod: "paystack",
      paymentStatus: "paid",

      paystackRef: paystackRef.trim(),

      orderStatus: "pending",
    });

    return res.status(201).json(created);
  } catch (e) {
    console.error("CREATE ORDER ERROR:", e);
    next(e);
  }
});

/**
 * Get a single order.
 */
router.get("/:id", async (req, res, next) => {
  try {
    const order = await Order.findById(req.params.id).lean();

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    res.json(order);
  } catch (e) {
    next(e);
  }
});

module.exports = router;


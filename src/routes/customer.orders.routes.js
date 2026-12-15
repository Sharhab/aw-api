const router = require("express").Router();
const mongoose = require("mongoose");
const axios = require("axios");
const crypto = require("crypto");

const Order = require("../models/Order");
const Shop = require("../models/Shop");
const MenuItem = require("../models/MenuItem");
const RiderBike = require("../models/RiderBike");
const Tenant = require("../models/Tenant");

const {
  isAddressInState,
  serviceAreaErrorMessage,
} = require("../utils/serviceArea");

const PAYSTACK_SECRET_KEY = process.env.PAYSTACK_SECRET_KEY;

function haversineKm(a, b) {
  const toRad = (value) => (value * Math.PI) / 180;

  const R = 6371;

  const dLat = toRad(b.latitude - a.latitude);
  const dLon = toRad(b.longitude - a.longitude);

  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(a.latitude)) *
      Math.cos(toRad(b.latitude)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);

  return 2 * R * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

async function verifyPaystackPayment(reference, expectedAmount) {
  if (!PAYSTACK_SECRET_KEY) {
    throw new Error("PAYSTACK_SECRET_KEY is not configured on the server");
  }

  if (!reference) {
    const error = new Error("Paystack reference is required");
    error.statusCode = 400;
    throw error;
  }

  const response = await axios.get(
    `https://api.paystack.co/transaction/verify/${encodeURIComponent(
      reference
    )}`,
    {
      headers: {
        Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
        "Content-Type": "application/json",
      },
      timeout: 15000,
    }
  );

  const data = response?.data?.data;

  if (!data) {
    const error = new Error("Invalid Paystack verification response");
    error.statusCode = 502;
    throw error;
  }

  if (data.status !== "success") {
    const error = new Error("Paystack payment was not successful");
    error.statusCode = 400;
    throw error;
  }

  if (data.currency !== "NGN") {
    const error = new Error("Unsupported payment currency");
    error.statusCode = 400;
    throw error;
  }

  /*
   * Paystack amounts are in the smallest currency unit.
   * For NGN:
   *
   * ₦1 = 100 kobo
   */
  const expectedKobo = Math.round(Number(expectedAmount) * 100);
  const paidKobo = Number(data.amount);

  if (!Number.isFinite(expectedKobo) || expectedKobo <= 0) {
    const error = new Error("Invalid expected payment amount");
    error.statusCode = 400;
    throw error;
  }

  if (paidKobo !== expectedKobo) {
    const error = new Error(
      `Payment amount mismatch. Expected ₦${Number(
        expectedAmount
      ).toLocaleString("en-NG")}, received ₦${(
        paidKobo / 100
      ).toLocaleString("en-NG")}`
    );

    error.statusCode = 400;
    throw error;
  }

  return data;
}


const ORDER_QUOTE_SECRET = process.env.ORDER_QUOTE_SECRET || PAYSTACK_SECRET_KEY;
function signRestaurantQuote(payload) {
  if (!ORDER_QUOTE_SECRET) { const error = new Error("ORDER_QUOTE_SECRET is not configured on the server"); error.statusCode = 500; throw error; }
  const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = crypto.createHmac("sha256", ORDER_QUOTE_SECRET).update(encoded).digest("base64url");
  return encoded + "." + signature;
}
function verifyRestaurantQuote(token) {
  if (!ORDER_QUOTE_SECRET || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const expected = crypto.createHmac("sha256", ORDER_QUOTE_SECRET).update(parts[0]).digest();
  let supplied;
  try { supplied = Buffer.from(parts[1], "base64url"); } catch (_) { return null; }
  if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) return null;
  try { const payload = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8")); return payload && Number.isFinite(payload.expiresAt) && payload.expiresAt >= Date.now() ? payload : null; } catch (_) { return null; }
}

function createTrackingToken() {
  return crypto.randomBytes(32).toString("hex");
}

function hashTrackingToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

async function ensureReferenceNotUsed(paystackRef) {
  if (!paystackRef) return;

  const existing = await Order.findOne({
    paystackRef: String(paystackRef),
  })
    .select("_id")
    .lean();

  if (existing) {
    const error = new Error("This Paystack payment has already been used");
    error.statusCode = 409;
    throw error;
  }
}


router.post("/restaurant-quote", async (req, res, next) => {
  try {
    const { shopId, bikeId, tenantId } = req.body || {};
    if (!tenantId || !mongoose.Types.ObjectId.isValid(tenantId)) return res.status(400).json({ message: "A valid selected tenantId is required" });
    const point = req.body?.dropoff || {};
    const address = String(req.body?.deliveryAddress || point.address || "").trim();
    if (!shopId || !mongoose.Types.ObjectId.isValid(shopId)) return res.status(400).json({ message: "Valid shopId is required" });
    if (!bikeId || !mongoose.Types.ObjectId.isValid(bikeId)) return res.status(400).json({ message: "A valid delivery option is required" });
    if (!address) return res.status(400).json({ message: "Delivery address is required" });
    const shop = await Shop.findOne({ _id: shopId, isOpen: true }).lean();
    if (!shop) return res.status(404).json({ message: "Restaurant not found or closed" });
    const tenant = await Tenant.findById(shop.tenantId).select("serviceState").lean();
    const serviceState = tenant?.serviceState || "Kaduna";
    if (!isAddressInState(address, serviceState)) return res.status(400).json({ message: serviceAreaErrorMessage(serviceState) });
    if (req.body?.tenantId && String(req.body.tenantId) !== String(shop.tenantId)) return res.status(409).json({ message: "Selected service location does not match this restaurant." });
    const pickup = { latitude: Number(shop.location?.lat), longitude: Number(shop.location?.lng) };
    const dropoff = { latitude: Number(point.latitude), longitude: Number(point.longitude) };
    if (!Number.isFinite(pickup.latitude) || !Number.isFinite(pickup.longitude) || pickup.latitude < -90 || pickup.latitude > 90 || pickup.longitude < -180 || pickup.longitude > 180) return res.status(422).json({ message: "Restaurant GPS coordinates are missing or invalid" });
    if (!Number.isFinite(dropoff.latitude) || !Number.isFinite(dropoff.longitude) || dropoff.latitude < -90 || dropoff.latitude > 90 || dropoff.longitude < -180 || dropoff.longitude > 180) return res.status(400).json({ message: "Valid delivery GPS coordinates are required" });
    const bike = await RiderBike.findOne({ _id: bikeId, tenantId: shop.tenantId, isActive: true }).lean();
    if (!bike) return res.status(404).json({ message: "Selected delivery option is unavailable" });
    const distanceKm = haversineKm(pickup, dropoff);
    if (!Number.isFinite(distanceKm) || distanceKm <= 0) return res.status(400).json({ message: "Restaurant and delivery locations must be different" });
    const baseFare = Number(bike.baseFare || 0), pricePerKm = Number(bike.pricePerKm || 0);
    if (!Number.isFinite(baseFare) || !Number.isFinite(pricePerKm) || baseFare < 0 || pricePerKm < 0) return res.status(500).json({ message: "Delivery pricing is not configured correctly" });
    const deliveryFee = Math.max(baseFare, Math.round(baseFare + distanceKm * pricePerKm));
    const expiresAt = Date.now() + 10 * 60 * 1000;
    const quoteToken = signRestaurantQuote({ shopId: String(shop._id), tenantId: String(shop.tenantId), bikeId: String(bike._id), pickup, dropoff, distanceKm, deliveryFee, expiresAt });
    return res.json({ quoteToken, distanceKm: Number(distanceKm.toFixed(2)), deliveryFee, expiresAt });
  } catch (error) { next(error); }
});

router.post("/", async (req, res, next) => {
  try {
    const body = req.body || {};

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
    } = body;

    /*
     * ------------------------------------------------------------
     * RIDER ORDER
     * ------------------------------------------------------------
     *
     * Rider orders are completely independent of shops.
     *
     * The selected RiderBike determines:
     * - tenantId
     * - baseFare
     * - pricePerKm
     * - bike name/details
     *
     * The client does NOT determine the final payment amount.
     */
    if (type === "rider") {
      if (!body.tenantId || !mongoose.Types.ObjectId.isValid(body.tenantId)) return res.status(400).json({ message: "A valid selected tenantId is required" });
      if (paymentMethod !== "paystack") {
        return res.status(400).json({
          message: "Rider orders require Paystack payment",
        });
      }

      if (!paystackRef) {
        return res.status(400).json({
          message: "Paystack reference is required",
        });
      }

      if (!rider?.bike?._id) {
        return res.status(400).json({
          message: "Rider bike is required",
        });
      }

      if (!rider?.pickup || !rider?.dropoff) {
        return res.status(400).json({
          message: "Rider pickup and dropoff are required",
        });
      }

      if (!rider.pickup.latitude || !rider.pickup.longitude) {
        return res.status(400).json({
          message: "Valid pickup coordinates are required",
        });
      }

      if (!rider.dropoff.latitude || !rider.dropoff.longitude) {
        return res.status(400).json({
          message: "Valid dropoff coordinates are required",
        });
      }

      const customerPhone = String(
        phone || rider.phone || customerPhone || ""
      ).trim();

      if (!customerPhone || customerPhone.length < 5) {
        return res.status(400).json({
          message: "Customer phone is required",
        });
      }

      const pickupAddress = String(
        rider.pickup.address || ""
      ).trim();

      const dropoffAddress = String(
        rider.dropoff.address || ""
      ).trim();

      if (!pickupAddress || !dropoffAddress) {
        return res.status(400).json({
          message: "Pickup and dropoff addresses are required",
        });
      }

      /*
       * IMPORTANT:
       * Load the bike from MongoDB.
       *
       * We intentionally do NOT trust:
       * - rider.bike.baseFare
       * - rider.bike.pricePerKm
       * - rider.amount
       * - rider.distanceKm
       *
       * Those values came from the mobile client.
       */
      const bike = await RiderBike.findOne({
        _id: rider.bike._id,
        isActive: true,
      }).lean();

      if (!bike) {
        return res.status(404).json({
          message: "Selected rider bike is no longer available",
        });
      }

      if (!bike.tenantId) {
        return res.status(400).json({
          message: "Selected rider bike has no assigned tenant",
        });
      }

      const tenant = await Tenant.findById(bike.tenantId).select("serviceState").lean();
      const serviceState = tenant?.serviceState || "Kaduna";
      if (req.body?.tenantId && String(req.body.tenantId) !== String(bike.tenantId)) return res.status(409).json({ message: "Selected service location does not match this rider service." });
      if (!isAddressInState(pickupAddress, serviceState) || !isAddressInState(dropoffAddress, serviceState)) return res.status(400).json({ message: serviceAreaErrorMessage(serviceState) });

      const pickup = {
        latitude: Number(rider.pickup.latitude),
        longitude: Number(rider.pickup.longitude),
      };

      const dropoff = {
        latitude: Number(rider.dropoff.latitude),
        longitude: Number(rider.dropoff.longitude),
      };

      if (
        !Number.isFinite(pickup.latitude) ||
        !Number.isFinite(pickup.longitude) ||
        !Number.isFinite(dropoff.latitude) ||
        !Number.isFinite(dropoff.longitude)
      ) {
        return res.status(400).json({
          message: "Invalid pickup or dropoff coordinates",
        });
      }

      /*
       * Server-authoritative distance.
       *
       * This intentionally matches the mobile app's current
       * Haversine calculation.
       */
      const distanceKm = haversineKm(pickup, dropoff);

      const baseFare = Number(bike.baseFare || 0);
      const pricePerKm = Number(bike.pricePerKm || 0);

      if (!Number.isFinite(baseFare) || !Number.isFinite(pricePerKm)) {
        return res.status(500).json({
          message: "Invalid rider pricing configuration",
        });
      }

      if (distanceKm <= 0) {
        return res.status(400).json({
          message: "Pickup and dropoff must be different locations",
        });
      }

      /*
       * Same formula currently used by RiderRequestScreen:
       *
       * baseFare + distanceKm * pricePerKm
       */
      const serverAmount = Math.max(
        baseFare,
        Math.round(baseFare + distanceKm * pricePerKm)
      );

      await ensureReferenceNotUsed(paystackRef);

      /*
       * Verify the actual Paystack transaction before creating
       * the database order.
       */
      const payment = await verifyPaystackPayment(
        paystackRef,
        serverAmount
      );

      const trackingToken = createTrackingToken();
      const created = await Order.create({
        trackingTokenHash: hashTrackingToken(trackingToken),
        tenantId: bike.tenantId,
        type: "rider",

        /*
         * Rider orders do NOT belong to a shop.
         */
        shopId: null,

        customerName:
          String(customerName || "Rider Customer").trim() ||
          "Rider Customer",

        customerPhone,

        deliveryAddress:
          String(
            address ||
              deliveryAddress ||
              dropoffAddress
          ).trim(),

        note: note ? String(note).trim() : "",

        /*
         * Rider orders don't contain menu items.
         */
        items: [],

        subtotal: serverAmount,
        deliveryFee: 0,
        total: serverAmount,

        paymentMethod: "paystack",
        paymentStatus: "paid",

        /*
         * Store the verified Paystack reference.
         */
        paystackRef: String(payment.reference || paystackRef),

        orderStatus: "pending",

        rider: {
          bike: {
            _id: bike._id,
            tenantId: bike.tenantId,
            name: bike.name,
            description: bike.description || "",
            imageUrl: bike.imageUrl || "",
            baseFare,
            pricePerKm,
          },

          pickup: {
            latitude: pickup.latitude,
            longitude: pickup.longitude,
            address: pickupAddress,
          },

          dropoff: {
            latitude: dropoff.latitude,
            longitude: dropoff.longitude,
            address: dropoffAddress,
          },

          phone: customerPhone,

          distanceKm,

          /*
           * Always store the server-calculated amount.
           */
          amount: serverAmount,
        },
      });

      const responseOrder = created.toObject();
      delete responseOrder.trackingTokenHash;
      return res.status(201).json({ ...responseOrder, trackingToken });
    }

    /*
     * RESTAURANT DELIVERY ORDER (NO MENU)
     */
    if (type === "restaurant_delivery") {
      if (!body.tenantId || !mongoose.Types.ObjectId.isValid(body.tenantId)) return res.status(400).json({ message: "A valid selected tenantId is required" });
      if (paymentMethod !== "paystack") return res.status(400).json({ message: "Restaurant delivery requires Paystack payment" });
      if (!paystackRef) return res.status(400).json({ message: "Paystack reference is required" });
      if (!shopId || !mongoose.Types.ObjectId.isValid(shopId)) return res.status(400).json({ message: "Valid shopId is required" });
      const finalName = String(customerName || "").trim();
      const finalPhone = String(customerPhone || phone || "").trim();
      const dropoffAddress = String(deliveryAddress || address || "").trim();
      const dropoffInput = body.dropoff || {};
      const bikeId = body.bikeId || body.rider?.bike?._id;
      if (finalName.length < 2 || finalPhone.replace(/\\D/g, "").length < 10 || dropoffAddress.length < 5) return res.status(400).json({ message: "Customer name, valid phone and delivery address are required" });
      if (!bikeId || !mongoose.Types.ObjectId.isValid(bikeId)) return res.status(400).json({ message: "A valid delivery option is required" });
      const quote = verifyRestaurantQuote(body.quoteToken);
      if (!quote || quote.shopId !== String(shopId) || quote.bikeId !== String(bikeId) || Number(quote.dropoff?.latitude) !== Number(dropoffInput.latitude) || Number(quote.dropoff?.longitude) !== Number(dropoffInput.longitude)) return res.status(409).json({ message: "Delivery quote is missing, expired or does not match. Please request a new quote." });
      const shop = await Shop.findOne({ _id: shopId, isOpen: true }).lean();
      if (!shop || String(shop.tenantId) !== quote.tenantId) return res.status(404).json({ message: "Restaurant not found or closed" });
      const tenant = await Tenant.findById(shop.tenantId).select("serviceState").lean();
      const serviceState = tenant?.serviceState || "Kaduna";
      if (req.body?.tenantId && String(req.body.tenantId) !== String(shop.tenantId)) return res.status(409).json({ message: "Selected service location does not match this restaurant." });
      if (!isAddressInState(dropoffAddress, serviceState)) return res.status(400).json({ message: serviceAreaErrorMessage(serviceState) });
      const pickup = { latitude: Number(shop.location?.lat), longitude: Number(shop.location?.lng) };
      if (pickup.latitude !== Number(quote.pickup?.latitude) || pickup.longitude !== Number(quote.pickup?.longitude)) return res.status(409).json({ message: "Restaurant pickup location changed. Please request a new quote." });
      const dropoff = { latitude: Number(quote.dropoff.latitude), longitude: Number(quote.dropoff.longitude) };
      const bike = await RiderBike.findOne({ _id: bikeId, tenantId: shop.tenantId, isActive: true }).lean();
      if (!bike) return res.status(404).json({ message: "Selected delivery option is unavailable" });
      const deliveryFee = Number(quote.deliveryFee), distanceKm = Number(quote.distanceKm);
      if (!Number.isFinite(deliveryFee) || deliveryFee <= 0 || !Number.isFinite(distanceKm) || distanceKm <= 0) return res.status(400).json({ message: "Invalid delivery quote" });
      await ensureReferenceNotUsed(paystackRef);
      const payment = await verifyPaystackPayment(paystackRef, deliveryFee);
      const trackingToken = createTrackingToken();
      const created = await Order.create({ trackingTokenHash: hashTrackingToken(trackingToken), tenantId: shop.tenantId, type: "restaurant_delivery", shopId: shop._id, customerName: finalName, customerPhone: finalPhone, deliveryAddress: dropoffAddress, note: note ? String(note).trim() : "", items: [], subtotal: 0, deliveryFee, total: deliveryFee, paymentMethod: "paystack", paymentStatus: "paid", paystackRef: String(payment.reference || paystackRef), orderStatus: "pending", assignedRiderPhone: "", shopSnapshot: { name: shop.name || "", address: shop.location?.address || "", logoUrl: shop.logoUrl || "", latitude: pickup.latitude, longitude: pickup.longitude }, rider: { bike: { _id: bike._id, tenantId: bike.tenantId, name: bike.name, description: bike.description || "", imageUrl: bike.imageUrl || "", baseFare: Number(bike.baseFare || 0), pricePerKm: Number(bike.pricePerKm || 0) }, pickup: { latitude: pickup.latitude, longitude: pickup.longitude, address: shop.location?.address || shop.name }, dropoff: { latitude: dropoff.latitude, longitude: dropoff.longitude, address: dropoffAddress }, phone: finalPhone, distanceKm, amount: deliveryFee } });
      const responseOrder = created.toObject(); delete responseOrder.trackingTokenHash;
      return res.status(201).json({ ...responseOrder, trackingToken });
    }

    /*
     * ------------------------------------------------------------
     * SHOP ORDER
     * ------------------------------------------------------------
     */
    if (type !== "shop") {
      return res.status(400).json({
        message: "Invalid order type",
      });
    }

    if (!body.tenantId || !mongoose.Types.ObjectId.isValid(body.tenantId)) return res.status(400).json({ message: "A valid selected tenantId is required" });
    if (paymentMethod !== "paystack") {
      return res.status(400).json({
        message: "Shop orders require Paystack payment",
      });
    }

    if (!paystackRef) {
      return res.status(400).json({
        message: "Paystack reference is required",
      });
    }

    if (
      !shopId ||
      !mongoose.Types.ObjectId.isValid(shopId)
    ) {
      return res.status(400).json({
        message: "Valid shopId is required",
      });
    }

    const finalCustomerName =
      String(customerName || "Customer").trim();

    const finalCustomerPhone = String(
      customerPhone || phone || ""
    ).trim();

    const finalDeliveryAddress = String(
      deliveryAddress || address || ""
    ).trim();

    if (
      !finalCustomerName ||
      finalCustomerName.length < 2
    ) {
      return res.status(400).json({
        message: "Customer name is required",
      });
    }

    if (
      !finalCustomerPhone ||
      finalCustomerPhone.length < 5
    ) {
      return res.status(400).json({
        message: "Customer phone is required",
      });
    }

    if (
      !finalDeliveryAddress ||
      finalDeliveryAddress.length < 5
    ) {
      return res.status(400).json({
        message: "Delivery address is required",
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

    const tenant = await Tenant.findById(shop.tenantId).select("serviceState").lean();
    const serviceState = tenant?.serviceState || "Kaduna";
    if (req.body?.tenantId && String(req.body.tenantId) !== String(shop.tenantId)) return res.status(409).json({ message: "Selected service location does not match this shop." });
    if (!isAddressInState(finalDeliveryAddress, serviceState)) return res.status(400).json({ message: serviceAreaErrorMessage(serviceState) });

    const itemIds = items
      .map((item) => item.itemId || item._id)
      .filter((id) => mongoose.Types.ObjectId.isValid(id));

    if (itemIds.length === 0) {
      return res.status(400).json({
        message: "No valid menu items supplied",
      });
    }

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
        (item) => String(item._id) === String(rawId)
      );

      if (!dbItem) continue;

      const qty = Math.max(
        1,
        Number(raw.qty || raw.quantity || 1)
      );

      const itemPrice = Number(dbItem.price || 0);

      normalizedItems.push({
        itemId: dbItem._id,
        name: dbItem.name,
        price: itemPrice,
        qty,
        imageUrl: dbItem.imageUrl || "",
      });

      subtotal += itemPrice * qty;
    }

    if (normalizedItems.length === 0) {
      return res.status(400).json({
        message: "No valid order items after validation",
      });
    }

    /*
     * Keep the current delivery fee behavior.
     */
    const deliveryFee = 0;

    /*
     * Server is authoritative for the total.
     * We intentionally ignore req.body.amount.
     */
    const total = Number(subtotal + deliveryFee);

    if (!Number.isFinite(total) || total <= 0) {
      return res.status(400).json({
        message: "Invalid order total",
      });
    }

    await ensureReferenceNotUsed(paystackRef);

    /*
     * Verify actual Paystack payment against the amount
     * calculated from database prices.
     */
    const payment = await verifyPaystackPayment(
      paystackRef,
      total
    );

    const trackingToken = createTrackingToken();
    const created = await Order.create({
      trackingTokenHash: hashTrackingToken(trackingToken),
      tenantId: shop.tenantId,
      type: "shop",
      shopId: shop._id,

      customerName: finalCustomerName,
      customerPhone: finalCustomerPhone,
      deliveryAddress: finalDeliveryAddress,

      note: note ? String(note).trim() : "",

      items: normalizedItems,

      subtotal,
      deliveryFee,
      total,

      paymentMethod: "paystack",
      paymentStatus: "paid",

      paystackRef: String(payment.reference || paystackRef),

      orderStatus: "pending",
      assignedRiderPhone: shop.riderPhone || "",
      shopSnapshot: {
        name: shop.name || "",
        address: shop.location?.address || "",
        latitude: shop.location?.lat,
        longitude: shop.location?.lng,
      },
    });

    const responseOrder = created.toObject();
    delete responseOrder.trackingTokenHash;
    return res.status(201).json({ ...responseOrder, trackingToken });
  } catch (error) {
    console.error("CREATE ORDER ERROR:", error);

    if (error?.response?.data) {
      console.error(
        "PAYSTACK ERROR:",
        error.response.data
      );
    }

    next(error);
  }
});

router.get("/:id", async (req, res, next) => {
  try {
    const trackingToken = String(
      req.get("x-order-tracking-token") || ""
    ).trim();

    if (!trackingToken || trackingToken.length !== 64) {
      return res.status(401).json({
        message: "A valid order tracking token is required",
      });
    }

    const order = await Order.findById(req.params.id)
      .select("+trackingTokenHash")
      .lean();

    if (!order) {
      return res.status(404).json({
        message: "Order not found",
      });
    }

    const suppliedHash = hashTrackingToken(trackingToken);
    const storedHash = String(order.trackingTokenHash || "");

    const suppliedBuffer = Buffer.from(suppliedHash, "hex");
    const storedBuffer = Buffer.from(storedHash, "hex");

    if (
      storedBuffer.length !== suppliedBuffer.length ||
      !crypto.timingSafeEqual(storedBuffer, suppliedBuffer)
    ) {
      return res.status(403).json({
        message: "You are not authorized to view this order",
      });
    }

    delete order.trackingTokenHash;
    res.json(order);
  } catch (error) {
    next(error);
  }
});

module.exports = router;

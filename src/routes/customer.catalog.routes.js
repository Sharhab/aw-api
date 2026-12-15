const router = require("express").Router();
const Category = require("../models/Category");
const Shop = require("../models/Shop");
const MenuItem = require("../models/MenuItem");
const Tenant = require("../models/Tenant");

function normalizeKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/&/g, "and")
    .replace(/\s+/g, "_")
    .replace(/-/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function categoryAliases(category) {
  const key = normalizeKey(category);

  if (key === "restaurant" || key === "restaurants") {
    return ["restaurant", "restaurants", "food", "foods"];
  }

  if (
    key === "icecream" ||
    key === "ice_cream" ||
    key === "ice_creams" ||
    key === "ice_cream_shop" ||
    key === "ice_cream_shops"
  ) {
    return [
      "icecream",
      "ice_cream",
      "ice cream",
      "ice_creams",
      "ice_cream_shop",
      "ice_cream_shops",
      "ice-creams",
    ];
  }

  return [key];
}

router.get("/service-locations", async (_req, res, next) => {
  try {
    const tenants = await Tenant.find({ isActive: { $ne: false }, serviceState: { $exists: true, $ne: "" } }).select("_id name slug serviceState").sort({ serviceState: 1, name: 1 }).lean();
    const seen = new Set();
    const locations = tenants.filter((tenant) => { const key = String(tenant.serviceState || "").trim().toLowerCase(); if (!key || seen.has(key)) return false; seen.add(key); return true; }).map((tenant) => ({ tenantId: String(tenant._id), tenantName: tenant.name, slug: tenant.slug, state: tenant.serviceState }));
    res.json(locations);
  } catch (e) { next(e); }
});

router.get("/categories", async (req, res, next) => {
  try {
    const tenantId = String(req.query.tenantId || "");
    if (!tenantId) return res.status(400).json({ message: "tenantId is required" });
    const items = await Category.find({ tenantId, isActive: true })
      .sort({ sort: 1, createdAt: 1 })
      .lean();

    res.json(items);
  } catch (e) {
    next(e);
  }
});

router.get("/shops", async (req, res, next) => {
  try {
    const { category, tenantId } = req.query;
    if (!tenantId) return res.status(400).json({ message: "tenantId is required" });
    const filter = { tenantId, isOpen: true };

    if (category) {
      filter.categoryKey = {
        $in: categoryAliases(category),
      };
    }

    console.log("CATALOG SHOPS QUERY =>", req.query);
    console.log("CATALOG SHOPS FILTER =>", filter);

    const items = await Shop.find(filter)
      .select("categoryKey name description popularFoods isOpen logoUrl location.address location.lat location.lng")
      .sort({ createdAt: -1 })
      .lean();

    console.log("CATALOG SHOPS COUNT =>", items.length);

    res.json(items);
  } catch (e) {
    next(e);
  }
});

router.get("/shops/:shopId/menu", async (req, res, next) => {
  try {
    const shop = await Shop.findOne({ _id: req.params.shopId, tenantId: String(req.query.tenantId || "") })
      .select("name description logoUrl")
      .lean();

    if (!shop) {
      return res.status(404).json({ message: "Shop not found" });
    }

    const items = await MenuItem.find({
      shopId: shop._id,
      isAvailable: true,
    })
      .sort({ createdAt: -1 })
      .lean();

    res.json({
      shop,
      menu: items,
    });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
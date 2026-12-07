const router = require("express").Router();
const Category = require("../models/Category");
const Shop = require("../models/Shop");
const MenuItem = require("../models/MenuItem");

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

router.get("/categories", async (_req, res, next) => {
  try {
    const items = await Category.find({ isActive: true })
      .sort({ sort: 1, createdAt: 1 })
      .lean();

    res.json(items);
  } catch (e) {
    next(e);
  }
});

router.get("/shops", async (req, res, next) => {
  try {
    const { category } = req.query;

    const filter = { isOpen: true };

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
    const shop = await Shop.findById(req.params.shopId)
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
const express = require("express");
const cors = require("cors");
const path = require("path");

const app = express();

app.use(cors());
app.use(express.json());

app.get("/health", (_, res) => res.json({ ok: true }));

function safeUse(routePath, mod) {
  const handler = typeof mod === "function" ? mod : mod?.default;

  console.log("Mounting", routePath, "=>", typeof handler);

  if (typeof handler !== "function") {
    console.error("❌ Not a router for", routePath, "module=", mod);
    throw new Error(
      `Route at ${routePath} is not a function. Check module.exports`
    );
  }

  app.use(routePath, handler);
}

app.get("/health", (_, res) => res.json({ ok: true }));
console.log("✅ LOADING APP.JS FROM:", __filename);
// ROUTES
const authRoutes = require("./routes/auth.routes");
const adminCategories = require("./routes/admin.categories.routes");
const adminShops = require("./routes/admin.shops.routes");
const adminMenu = require("./routes/admin.menu.routes");
const adminTenants = require("./routes/admin.tenants.routes");
const adminStats = require("./routes/admin.stats.routes");
const adminOrders = require("./routes/admin.orders.routes");
const uploadRoutes = require("./routes/uploud.routes"); // ✅ use correct name
const customerCatalog = require("./routes/customer.catalog.routes");
const customerOrders = require("./routes/customer.orders.routes");
//const customerRider = require("./routes/customer.rider.routes");
const adminRiderBikes = require("./routes/admin.rider-bikes.routes");
const adminFleet = require("./routes/admin.fleet.routes");
const customerRiderBikes = require("./routes/customer.rider-bikes.routes");

// STATIC UPLOADS
app.use("/uploads", express.static(path.join(process.cwd(), "uploads")));

// MOUNT ROUTES
safeUse("/auth", authRoutes);
safeUse("/upload", uploadRoutes);

safeUse("/admin/tenants", adminTenants);
safeUse("/admin/categories", adminCategories);
safeUse("/admin/shops", adminShops);
safeUse("/admin/menu", adminMenu);
safeUse("/admin/stats", adminStats);
safeUse("/admin/orders", adminOrders);
safeUse("/admin/rider-bikes", adminRiderBikes);
safeUse("/admin/fleet", adminFleet);
safeUse("/catalog/rider-bikes", customerRiderBikes);
safeUse("/catalog", customerCatalog);
safeUse("/orders", customerOrders); // ✅ not /api/orders

// 404
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.originalUrl}`,
  });
});

// ERROR
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({
    success: false,
    message: err?.message || "Server error",
  });
});

module.exports = app;
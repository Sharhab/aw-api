require("dotenv").config();
const app = require("./app");
const { connectDB } = require("./db"); // or your mongo connect file
const { seedSuperAdmin } = require("./seed/superAdmin");

const PORT = process.env.PORT || 4000;
const HOST = "0.0.0.0";

async function start() {
  try {
    await connectDB();

    // ✅ seed super admin after DB is ready
    await seedSuperAdmin();

  app.listen(PORT, HOST, () => {
  console.log(`🚀 API running on http://${HOST}:${PORT}`);
});
  } catch (err) {
    console.error("❌ Server start failed:", err);
    process.exit(1);
  }
}

start();
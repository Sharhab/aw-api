const bcrypt = require("bcrypt");
const User = require("../models/User");

/**
 * Seeds a single super admin user from .env
 * - Creates if missing
 * - Ensures role is super_admin
 * - Optionally updates password if env password changes
 */
async function seedSuperAdmin() {
  const email = (process.env.SUPER_ADMIN_EMAIL || "").trim().toLowerCase();
  const password = process.env.SUPER_ADMIN_PASSWORD || "";
  const name = process.env.SUPER_ADMIN_NAME || "Super Admin";

  if (!email || !password) {
    console.log("ℹ️  Super admin seed skipped (missing SUPER_ADMIN_EMAIL/PASSWORD)");
    return;
  }

  // Find by email
  const existing = await User.findOne({ email });

  // Hash the env password
  const passwordHash = await bcrypt.hash(password, 10);

  if (!existing) {
    await User.create({
      tenantId: null,
      name,
      email,
      passwordHash,
      role: "super_admin",
    });

    console.log(`✅ Super admin created: ${email}`);
    return;
  }

  // Ensure role is correct
  let changed = false;

  if (existing.role !== "super_admin") {
    existing.role = "super_admin";
    changed = true;
  }

  // Ensure tenantId is null for super admin
  if (existing.tenantId !== null) {
    existing.tenantId = null;
    changed = true;
  }

  // OPTIONAL: update password if env changes
  // (This is helpful while developing; remove if you don’t want auto password updates)
  existing.passwordHash = passwordHash;
  changed = true;

  if (changed) {
    await existing.save();
    console.log(`✅ Super admin updated: ${email}`);
  } else {
    console.log(`✅ Super admin already OK: ${email}`);
  }
}

module.exports = { seedSuperAdmin };
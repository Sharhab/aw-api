const mongoose = require("mongoose");

/**
 * tenantScope
 * - For tenant-scoped routes, REQUIRE x-tenant-id
 * - super_admin can switch tenant by setting x-tenant-id
 * - tenant_admin cannot spoof other tenants (must match their own tenantId)
 */
function tenantScope(req, res, next) {
  const raw =
    req.header("x-tenant-id") ||
    req.header("tenant-id") ||
    req.header("X-Tenant-Id");

  const tenantIdStr = String(raw || "").trim();

  // tenant routes always require tenant header
  if (!tenantIdStr || tenantIdStr === "null" || tenantIdStr === "undefined") {
    return res.status(400).json({ message: "Missing tenant scope (x-tenant-id)" });
  }

  if (!mongoose.Types.ObjectId.isValid(tenantIdStr)) {
    return res.status(400).json({
      message: "Invalid tenantId. Must be a valid ObjectId.",
      tenantId: tenantIdStr,
    });
  }

  const tenantObjectId = new mongoose.Types.ObjectId(tenantIdStr);

  // tenant_admin must stay inside own tenant
  if (req.user?.role === "tenant_admin") {
    const userTenant = req.user?.tenantId ? String(req.user.tenantId) : "";
    if (!userTenant) {
      return res.status(403).json({ message: "Tenant admin has no tenant assigned." });
    }
    if (String(tenantObjectId) !== String(userTenant)) {
      return res.status(403).json({ message: "Forbidden: tenant mismatch." });
    }
  }

  // super_admin can use any tenant id
  req.tenantId = tenantObjectId;
  next();
}

module.exports = { tenantScope };
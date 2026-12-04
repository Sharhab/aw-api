const mongoose = require("mongoose");

/**
 * tenantScope
 * - Tenant-scoped routes require x-tenant-id.
 * - super_admin may explicitly select a tenant.
 * - Every other authenticated role must remain inside its JWT tenant.
 */
function tenantScope(req, res, next) {
  const raw =
    req.header("x-tenant-id") ||
    req.header("tenant-id") ||
    req.header("X-Tenant-Id");

  const tenantIdStr = String(raw || "").trim();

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

  // Only super_admin may choose a tenant other than the one in their own JWT.
  if (req.user?.role !== "super_admin") {
    const userTenant = req.user?.tenantId ? String(req.user.tenantId) : "";

    if (!userTenant) {
      return res.status(403).json({
        message: "Authenticated user has no tenant assigned.",
      });
    }

    if (String(tenantObjectId) !== userTenant) {
      return res.status(403).json({ message: "Forbidden: tenant mismatch." });
    }
  }

  req.tenantId = tenantObjectId;
  next();
}

module.exports = { tenantScope };

const jwt = require("jsonwebtoken");
const { JWT_SECRET } = require("../config");

/**
 * AUTH MIDDLEWARE
 * - verifies JWT
 * - attaches user to req.user
 * expected payload:
 * {
 *   userId,
 *   tenantId,
 *   role
 * }
 */
function auth(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: "Missing token" });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);

    if (!payload?.userId) {
      return res.status(401).json({ message: "Invalid token payload" });
    }

    req.user = payload;

    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid token" });
  }
}

/**
 * ROLE GUARD (FOR ADMIN ROUTES ONLY)
 * Usage:
 * router.use(allowRoles("super_admin", "tenant_admin"))
 */
function allowRoles(...roles) {
  return (req, res, next) => {
    if (!req.user?.role) {
      return res.status(403).json({ message: "Forbidden" });
    }

    if (!roles.includes(req.user.role)) {
      return res.status(403).json({
        message: `Access denied for role: ${req.user.role}`,
      });
    }

    next();
  };
}

module.exports = { auth, allowRoles };
const router = require("express").Router();
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { z } = require("zod");

const Tenant = require("../models/Tenant");
const User = require("../models/User");
const Category = require("../models/Category");
const { JWT_SECRET } = require("../config");


console.log("✅ LOADING AUTH ROUTES FROM:", __filename);
function normalizeSlug(s) {
  return String(s || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// Create tenant + tenant_admin
router.post("/register-tenant", async (req, res, next) => {
  try {
    const schema = z.object({
      tenantName: z.string().min(2),
      slug: z.string().min(2),
      name: z.string().min(2),
      email: z.string().email(),
      password: z.string().min(6),
    });

    const { tenantName, slug, name, email, password } = schema.parse(req.body);

    const cleanSlug = normalizeSlug(slug);

    const existingTenant = await Tenant.findOne({ slug: cleanSlug });
    if (existingTenant) {
      return res.status(409).json({ message: "Tenant slug already exists" });
    }

    const existingUser = await User.findOne({ email: email.toLowerCase() });
    if (existingUser) {
      return res.status(409).json({ message: "Email already exists" });
    }

    const tenant = await Tenant.create({
      name: tenantName,
      slug: cleanSlug,
    });

    await Category.insertMany([
      {
        tenantId: tenant._id,
        key: "restaurant",
        title: "Restaurant",
        subtitle: "Meals & food",
        icon: "🍽️",
        colors: ["#f97316", "#fb7185", "#8b5cf6"],
      },
      {
        tenantId: tenant._id,
        key: "ice_cream",
        title: "Ice Cream",
        subtitle: "Cold & sweet",
        icon: "🍦",
        colors: ["#38bdf8", "#a78bfa", "#f472b6"],
      },
      {
        tenantId: tenant._id,
        key: "rider",
        title: "Rider",
        subtitle: "Request a rider",
        icon: "🛵",
        colors: ["#22c55e", "#14b8a6", "#3b82f6"],
      },
    ]);

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await User.create({
      tenantId: tenant._id,
      name,
      email: email.toLowerCase(),
      passwordHash,
      role: "tenant_admin",
    });

    tenant.ownerUserId = user._id;
    await tenant.save();

    const token = jwt.sign(
      {
        userId: user._id,
        role: user.role,
        tenantId: user.tenantId,
      },
      JWT_SECRET,
      { expiresIn: "30d" }
    );

    res.json({
      token,
      tenantId: tenant._id,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (e) {
    next(e);
  }
});

// Login
router.post("/test", (req, res) => {
  res.json({ ok: true, message: "auth router test works" });
});

router.post("/login", async (req, res, next) => {
  try {
    console.log("🔥 HIT /auth/login");
    console.log("🔥 BODY:", req.body);

    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
    });

    const { email, password } = schema.parse(req.body);

    console.log("🔥 Parsed:", email);

    const user = await User.findOne({ email: email.toLowerCase() });

    console.log("🔥 User found:", !!user);

    if (!user) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const hash = user.passwordHash || user.password;

    console.log("🔥 Has hash:", !!hash);

    if (!hash) {
      return res.status(500).json({
        message: "User has no password hash stored",
      });
    }

    const ok = await bcrypt.compare(password, hash);

    console.log("🔥 Password match:", ok);

    if (!ok) {
      return res.status(401).json({ message: "Invalid credentials" });
    }

    const token = jwt.sign(
      {
        userId: user._id,
        role: user.role,
        ...(user.tenantId ? { tenantId: user.tenantId } : {}),
      },
      JWT_SECRET,
      { expiresIn: "30d" }
    );

    console.log("🔥 LOGIN SUCCESS");

    res.json({
      token,
      tenantId: user.tenantId || null,
      user: {
        id: user._id,
        name: user.name || "",
        email: user.email,
        role: user.role,
      },
    });
  } catch (e) {
    console.log("🔥 LOGIN ERROR:", e);
    next(e);
  }
});
module.exports = router;
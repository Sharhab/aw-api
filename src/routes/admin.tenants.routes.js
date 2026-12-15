const router = require('express').Router();
const { z } = require('zod');
const bcrypt = require('bcryptjs');

const Tenant = require('../models/Tenant');
const User = require('../models/User');

const { auth } = require('../middleware/auth');
const { requireRole } = require('../middleware/requireRole');

function normalizeSlug(s) {
  return String(s)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')   // spaces/symbols -> "-"
    .replace(/^-+|-+$/g, '');     // trim "-"
}

router.use(auth, requireRole('super_admin'));

/** LIST */
router.get('/', async (_req, res, next) => {
  try {
    const items = await Tenant.find({}).sort({ createdAt: -1 });
    res.json(items);
  } catch (e) {
    next(e);
  }
});

/** CREATE TENANT + TENANT ADMIN */
router.post('/', async (req, res, next) => {
  try {
    const schema = z.object({
      tenantName: z.string().min(2),
      serviceState: z.string().min(2).default('Kaduna'),
      slug: z.string().min(2),
      adminName: z.string().min(2),
      adminEmail: z.string().email(),
      adminPassword: z.string().min(6),
    });

    const body = schema.parse(req.body);

    const slug = normalizeSlug(body.slug);
    if (!slug) return res.status(400).json({ message: 'Invalid slug' });

    // One active customer-facing tenant per service state keeps state routing unambiguous.
    const requestedState = body.serviceState.trim().toLowerCase().replace(/\s+state$/i, "");
    const activeTenants = await Tenant.find({ isActive: { $ne: false } }).select("serviceState").lean();
    const stateAlreadyAssigned = activeTenants.some((item) =>
      String(item.serviceState || "Kaduna").trim().toLowerCase().replace(/\s+state$/i, "") === requestedState
    );
    if (stateAlreadyAssigned) return res.status(409).json({ message: `A tenant is already assigned to ${body.serviceState} State.` });

    // Ensure slug unique
    const existing = await Tenant.findOne({ slug });
    if (existing) return res.status(409).json({ message: 'Slug already exists' });

    // Ensure email unique
    const existingUser = await User.findOne({ email: body.adminEmail.toLowerCase() });
    if (existingUser) return res.status(409).json({ message: 'Admin email already exists' });

    const tenant = await Tenant.create({
      name: body.tenantName,
      serviceState: body.serviceState.trim(),
      slug,
      domains: [],
    });

    const passwordHash = await bcrypt.hash(body.adminPassword, 10);

    const admin = await User.create({
      tenantId: tenant._id,
      name: body.adminName,
      email: body.adminEmail.toLowerCase(),
      passwordHash,
      role: 'tenant_admin',
    });

    res.json({
      tenant,
      admin: {
        _id: admin._id,
        name: admin.name,
        email: admin.email,
        role: admin.role,
        tenantId: admin.tenantId,
      },
    });
  } catch (e) {
    next(e);
  }
});

/** DELETE TENANT (optional, DANGEROUS) */
router.delete('/:id', async (req, res, next) => {
  try {
    // For safety you can disable deletion later.
    const tenant = await Tenant.findByIdAndDelete(req.params.id);
    if (!tenant) return res.status(404).json({ message: 'Tenant not found' });

    // Optionally also delete users of that tenant (optional)
    await User.deleteMany({ tenantId: tenant._id });

    res.json({ ok: true });
  } catch (e) {
    next(e);
  }
});

module.exports = router;
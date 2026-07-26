const router = require('express').Router();

const { auth } = require('../middleware/auth');
const { requireRole } = require('../middleware/requireRole');
const { tenantScope } = require('../middleware/tenantScop');

const Category = require('../models/Category');
const Shop = require('../models/Shop');
const MenuItem = require('../models/MenuItem');
const Order = require('../models/Order'); // if you don't have it yet, see note below

router.use(auth);
router.use(requireRole('tenant_admin', 'super_admin'));
router.use(tenantScope);

// GET /admin/stats
router.get('/', async (req, res, next) => {
  try {
    const tenantId = req.tenantId;

    const [categories, shops, menuItems, orders] = await Promise.all([
      Category.countDocuments({ tenantId }),
      Shop.countDocuments({ tenantId }),
      MenuItem.countDocuments({ tenantId }),
      // If you haven't created Order model yet, return 0 (handled below)
      Order ? Order.countDocuments({ tenantId }) : Promise.resolve(0),
    ]);

    res.json({
      categories,
      shops,
      menuItems,
      orders,
    });
  } catch (e) {
    // If Order model is missing, don't crash:
    if (String(e?.message || '').includes("Cannot find module") || String(e?.message || '').includes("Order")) {
      return res.json({
        categories: await Category.countDocuments({ tenantId: req.tenantId }),
        shops: await Shop.countDocuments({ tenantId: req.tenantId }),
        menuItems: await MenuItem.countDocuments({ tenantId: req.tenantId }),
        orders: 0,
      });
    }
    next(e);
  }
});

module.exports = router;
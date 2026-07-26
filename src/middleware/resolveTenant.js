const mongoose = require('mongoose');

function resolveTenant(req, res, next) {
  const tid = req.header('x-tenant-id');
  if (!tid) return res.status(400).json({ message: 'x-tenant-id header is required' });

  if (!mongoose.isValidObjectId(tid)) {
    return res.status(400).json({ message: 'Invalid tenant id' });
  }

  req.tenantId = tid;
  next();
}

module.exports = { resolveTenant };
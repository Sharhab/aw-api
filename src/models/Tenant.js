const mongoose = require('mongoose');

const TenantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },

    // Public customer service location assigned to this tenant.
    serviceState: { type: String, required: true, default: 'Kaduna', trim: true, index: true },
    isActive: { type: Boolean, default: true, index: true },

    // ✅ unique tenant code used by subdomain or admin selection
    slug: { type: String, required: true, unique: true, index: true }, // "auta-waziri"

    // ✅ optional custom domains later
    domains: { type: [String], default: [] }, // ["autawaziridelivery.com"]

    ownerUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Tenant', TenantSchema);
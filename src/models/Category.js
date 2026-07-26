const mongoose = require('mongoose');

const CategorySchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    key: { type: String, required: true }, // restaurant, icecream, rider...
    title: { type: String, required: true },
    subtitle: { type: String, default: '' },
    icon: { type: String, default: '🍽️' },
    colors: { type: [String], default: ['#111827', '#334155'] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// unique per tenant
CategorySchema.index({ tenantId: 1, key: 1 }, { unique: true });

module.exports = mongoose.model('Category', CategorySchema);
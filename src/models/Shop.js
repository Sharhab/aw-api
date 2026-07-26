const mongoose = require('mongoose');

const ShopSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    categoryKey: { type: String, required: true, index: true }, // matches Category.key

    name: { type: String, required: true },
    description: { type: String, default: '' },
    isOpen: { type: Boolean, default: true },
    logoUrl: { type: String, default: '' },

    location: {
      address: String,
      lat: Number,
      lng: Number,
    },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Shop', ShopSchema);
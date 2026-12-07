const mongoose = require('mongoose');

const ShopSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    categoryKey: { type: String, required: true, index: true },

    name: { type: String, required: true },
    description: { type: String, default: '' },
    // Informational food examples shown like a menu; prices are intentionally omitted.
    popularFoods: { type: [String], default: [] },
    isOpen: { type: Boolean, default: true },
    logoUrl: { type: String, default: '' },

    location: {
      address: String,
      lat: Number,
      lng: Number,
    },

    // Assigned rider contact for restaurant purchase-and-delivery requests.
    riderPhone: { type: String, default: '', trim: true },

    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Shop', ShopSchema);

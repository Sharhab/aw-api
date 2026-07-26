const mongoose = require('mongoose');

const RiderRequestSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: 'Tenant', required: true, index: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },

    pickup: { address: String, lat: Number, lng: Number },
    dropoff: { address: String, lat: Number, lng: Number },

    amount: { type: Number, required: true },
    status: {
      type: String,
      enum: ['pending', 'paid', 'searching', 'assigned', 'arrived_pickup', 'on_route', 'delivered', 'cancelled'],
      default: 'pending',
      index: true,
    },

    riderId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    paystackRef: { type: String, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('RiderRequest', RiderRequestSchema);
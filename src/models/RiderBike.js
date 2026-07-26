const mongoose = require("mongoose");

const RiderBikeSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tenant",
      required: true,
      index: true,
    },

    name: { type: String, required: true }, // Standard Bike, Dispatch Bike
    description: { type: String, default: "" },
    imageUrl: { type: String, default: "" },

    baseFare: { type: Number, required: true, default: 500 },
    pricePerKm: { type: Number, required: true, default: 150 },

    isActive: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model("RiderBike", RiderBikeSchema);
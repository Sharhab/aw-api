const mongoose = require("mongoose");

const FleetBikeSchema = new mongoose.Schema(
  {
    tenantId: { type: mongoose.Schema.Types.ObjectId, ref: "Tenant", required: true, index: true },
    fleetCode: { type: String, required: true, trim: true },
    registrationNumber: { type: String, required: true, trim: true, uppercase: true },
    makeModel: { type: String, default: "", trim: true },
    color: { type: String, default: "", trim: true },
    trackerImei: { type: String, required: true, trim: true, index: true },
    simNumber: { type: String, default: "", trim: true },
    traccarDeviceId: { type: Number, default: null, index: true },
    assignedRiderName: { type: String, default: "", trim: true },
    assignedRiderPhone: { type: String, default: "", trim: true },
    status: { type: String, enum: ["active", "maintenance", "inactive", "stolen"], default: "active", index: true },
    notes: { type: String, default: "" },
  },
  { timestamps: true }
);

FleetBikeSchema.index({ tenantId: 1, fleetCode: 1 }, { unique: true });
FleetBikeSchema.index({ tenantId: 1, registrationNumber: 1 }, { unique: true });
FleetBikeSchema.index({ tenantId: 1, trackerImei: 1 }, { unique: true });

module.exports = mongoose.model("FleetBike", FleetBikeSchema);

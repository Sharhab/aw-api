const mongoose = require("mongoose");

const UserSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tenant",
      default: null,
      index: true,
    },

    name: { type: String, required: true },
    email: { type: String, required: true, unique: true, index: true },

    // ✅ Use passwordHash (NOT plain password)
    passwordHash: { type: String, required: true },

    // ✅ Roles you actually use in code
    role: {
      type: String,
      enum: ["super_admin", "tenant_admin", "staff"],
      required: true,
      default: "tenant_admin",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("User", UserSchema);
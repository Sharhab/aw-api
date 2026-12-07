const mongoose = require("mongoose");

const OrderItemSchema = new mongoose.Schema(
  {
    itemId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "MenuItem",
      required: true,
    },

    name: {
      type: String,
      required: true,
    },

    price: {
      type: Number,
      required: true,
    },

    qty: {
      type: Number,
      required: true,
      min: 1,
    },

    imageUrl: {
      type: String,
      default: "",
    },
  },
  {
    _id: false,
  }
);

const RiderInfoSchema = new mongoose.Schema(
  {
    bike: {
      _id: mongoose.Schema.Types.ObjectId,
      tenantId: mongoose.Schema.Types.ObjectId,
      name: String,
      description: String,
      imageUrl: String,
      baseFare: Number,
      pricePerKm: Number,
    },

    pickup: {
      latitude: Number,
      longitude: Number,
      address: String,
    },

    dropoff: {
      latitude: Number,
      longitude: Number,
      address: String,
    },

    phone: {
      type: String,
      default: "",
    },

    distanceKm: {
      type: Number,
      default: 0,
    },

    amount: {
      type: Number,
      default: 0,
    },
  },
  {
    _id: false,
  }
);

const OrderSchema = new mongoose.Schema(
  {
    tenantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Tenant",
      required: true,
      index: true,
    },

    // shop order OR rider order
    type: {
      type: String,
      enum: ["shop", "rider", "restaurant_delivery"],
      default: "shop",
      index: true,
    },

    // nullable for rider orders
    shopId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Shop",
      default: null,
      index: true,
    },

    customerName: {
      type: String,
      required: true,
      trim: true,
    },

    customerPhone: {
      type: String,
      required: true,
      trim: true,
    },

    deliveryAddress: {
      type: String,
      required: true,
      trim: true,
    },

    note: {
      type: String,
      default: "",
    },

    // Required only for food orders
    items: {
      type: [OrderItemSchema],
      default: [],
      validate: {
        validator: function (value) {
          if (this.type === "rider" || this.type === "restaurant_delivery") {
            return true;
          }

          return Array.isArray(value) && value.length > 0;
        },
        message: "Order must contain at least one item",
      },
    },

    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },

    deliveryFee: {
      type: Number,
      default: 0,
      min: 0,
    },

    total: {
      type: Number,
      required: true,
      min: 0,
    },

    paymentMethod: {
      type: String,
      enum: ["cash", "paystack", "flutterwave"],
      default: "cash",
    },

    paymentStatus: {
      type: String,
      enum: ["pending", "paid", "failed"],
      default: "pending",
      index: true,
    },

    orderStatus: {
      type: String,
      enum: [
        "pending",
        "confirmed",
        "preparing",
        "ready",
        "out_for_delivery",
        "delivered",
        "cancelled",
      ],
      default: "pending",
      index: true,
    },

    paystackRef: {
      type: String,
      default: "",
    },

    trackingTokenHash: {
      type: String,
      default: "",
      select: false,
    },

    assignedRiderName: { type: String, default: "", trim: true },
    assignedRiderPhone: { type: String, default: "", trim: true },
    shopSnapshot: {
      name: { type: String, default: "" },
      address: { type: String, default: "" },
      logoUrl: { type: String, default: "" },
      latitude: Number,
      longitude: Number,
    },
    // Used only for independent rider delivery requests
    rider: {
      type: RiderInfoSchema,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

module.exports = mongoose.model("Order", OrderSchema);
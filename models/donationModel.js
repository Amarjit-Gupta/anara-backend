import mongoose from "mongoose";

const donationSchema = new mongoose.Schema({
  donationAmount: {
    type: Number,
    required: [true, "Donation amount is required"],
    min: [100, "Donation amount must be at least 100"],
  },
  date: {
    type: Date,
    default: Date.now,
  },
  paymentImageURL: {
    type: String,
    required: [true, "Payment Image URL is required"],
  },
  status: {
    type: String,
    enum: ["Verified", "Pending", "Rejected"],
    default: "Pending",
  },
  donorType: {
    type: String,
    enum: ["Individual", "Institutional"],
    required: [true, "Donor type is required"],
  },
  donorName: {
    type: String,
    required: [true, "Donor name is required"],
  },
  donorEmail: {
    type: String,
    required: [true, "Donor email is required"],
    trim: true,
    lowercase: true,
    match: [/^\S+@\S+\.\S+$/, "Please enter a valid email"],
  },
  donorPhone: {
    type: String,
    required: [true, "Donor phone number is required"],
    match: [/^[6-9]\d{9}$/, "Please enter a valid Indian phone number"],
  },
  donorPAN: {
    type: String,
    required: [true, "Donor PAN number is required"],
    match: [/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/, "Valid PAN number is required"],
  },
  donorAddress: {
    type: String,
    required: [true, "Donor address is required"],
  },
  transactionId: {
    type: String,
    unique: true,
    required: [true, "Transaction ID is required"],
  },
  donor: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "donor",
    required: [true, "Donor is required"],
  },
  receiptNumber: {
    type: Number,
    default: null,
  },
  statusUpdatedAt: {
    type: Date,
    default: null,
  },
  statusUpdatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "admin",
    default: null,
  },
});

export const Donation = mongoose.model("donation", donationSchema);

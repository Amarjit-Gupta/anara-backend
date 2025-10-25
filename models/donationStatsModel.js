import mongoose from "mongoose";

const donationStatsSchema = new mongoose.Schema({
  verifiedDonations: {
    type: Number,
    default: 0,
  },
});

export const DonationStats = mongoose.model("DonationStats", donationStatsSchema);

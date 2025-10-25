import express from "express";
import { upload } from "../multer/upload.js";
import {
  generate80G,
  getDonorProfile,
  login,
  logout,
  uploadDonorPayment,
} from "../controllers/donorController.js";
import { isDonorAuthenticated } from "../middlewares/authDonor.js";
const router = express.Router();

router.post(
  "/upload-payment",
  upload.fields([{ name: "paymentImage", maxCount: 1 }]),
  uploadDonorPayment
);

router.post("/login", login);
router.get("/profile", isDonorAuthenticated, getDonorProfile);
router.get("/logout", isDonorAuthenticated, logout);
router.get("/80g/:donationId", isDonorAuthenticated, generate80G);

export default router;

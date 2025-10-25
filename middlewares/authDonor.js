import { Donor } from "../models/donorModel.js";
import { catchAsyncError } from "./catchAsyncError.js";
import ErrorHandler from "./error.js";
import jwt from "jsonwebtoken";

export const isDonorAuthenticated = catchAsyncError(async (req, res, next) => {
  let token = req.cookies.token;

  if (!token && req.headers.authorization) {
    token = req.headers.authorization.split(" ")[1];
  }

  if (!token) {
    return next(new ErrorHandler("Donor is not authenticated.", 401));
  }

  const decoded = jwt.verify(token, process.env.DONOR_SECRET_KEY);
  req.user = await Donor.findById(decoded.id);

  if (!req.user) {
    return res
      .status(401)
      .clearCookie("token", {
        httpOnly: true,
      })
      .json({
        success: false,
        message: "Token is invalid, please login again.",
      });
  }

  next();
});

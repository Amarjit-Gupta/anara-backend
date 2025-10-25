import ErrorHandler from "../middlewares/error.js";
import { catchAsyncError } from "../middlewares/catchAsyncError.js";
import crypto from "crypto";
import { Donor } from "../models/donorModel.js";
import { Donation } from "../models/donationModel.js";
import { cloudinaryInstance } from "../config/cloudinary.js";
import streamifier from "streamifier";
import nodemailer from "nodemailer";
import { ToWords } from "to-words";
import { jsPDF } from "jspdf";
import fs from "fs";
const sign = fs.readFileSync("./uploads/A2$37X&4T.png").toString("base64");
const logo = fs.readFileSync("./uploads/logo.png").toString("base64");
const toWords = new ToWords({
  localeCode: "en-IN",
  converterOptions: {
    currency: true,
  },
});

/* Cloudinary upload function */
export const uploadToCloudinary = (buffer, folder, resourceType = "auto") => {
  return new Promise((resolve, reject) => {
    const uploadStream = cloudinaryInstance.uploader.upload_stream(
      { folder, resource_type: resourceType },
      (error, result) => {
        if (error) reject(error);
        else resolve(result.secure_url);
      }
    );
    streamifier.createReadStream(buffer).pipe(uploadStream);
  });
};

/* Upload payment and create donor account if not present */
export const uploadDonorPayment = catchAsyncError(async (req, res, next) => {
  const {
    donorName,
    donorEmail,
    donorPhone,
    donorPAN,
    donorAddress,
    donationAmount,
    donorType,
  } = req.body;

  if (
    !donorName ||
    !donorEmail ||
    !donorPhone ||
    !donorPAN ||
    !donorAddress ||
    !donationAmount ||
    !donorType
  ) {
    return next(new ErrorHandler("All fields are required", 400));
  }

  // Check if payment image is provided
  if (!req.files || !req.files.paymentImage) {
    return next(new ErrorHandler("Payment proof image is required", 400));
  }

  // Upload payment image to Cloudinary
  const paymentImageURL = await uploadToCloudinary(
    req.files.paymentImage[0].buffer,
    "donor_payments"
  );

  // Check if donor already exists based on email
  let donor = await Donor.findOne({
    email: donorEmail.toLowerCase(),
  });

  // Create new donor account if not present
  let donorTempPassword = null;
  if (!donor) {
    donorTempPassword = crypto.randomBytes(8).toString("hex");
    donor = await Donor.create({
      name: donorName,
      email: donorEmail.toLowerCase(),
      phone: donorPhone,
      PAN: donorPAN,
      address: donorAddress,
      password: donorTempPassword,
    });
  }

  // Create new donation record
  const donationRecord = {
    ...req.body,
    paymentImageURL,
    donorEmail: donorEmail.toLowerCase(),
    transactionId: crypto.randomBytes(4).toString("hex").toUpperCase(),
    donor: donor._id,
    status: "Pending",
  };

  // Save donation record
  const donation = await Donation.create(donationRecord);

  // Update donor's donation list
  donor.donations.push(donation._id);
  await donor.save();

  // Send confirmation email to donor
 const emailHtml = `
  <div style="font-family: Arial, sans-serif; padding: 20px; max-width: 600px; margin: auto; border: 1px solid #ddd; border-radius: 10px;">
    <h2 style="color: #007bff; text-align: center;">🌟 Donation Status 🌟</h2>
    <p style="font-size: 16px;">Dear ${donorName},</p>
    <p>
      Your recent payment of <strong>₹${donationAmount}</strong> to Anara Skills Foundation is under processing.
    </p>
    ${
      donorTempPassword
        ? `
      <p>We have created a donor account for you. Please use the following credentials to log in and check your donation status:</p>
      <div style="background: #f8f9fa; padding: 10px; border-radius: 5px;">
        <p><strong>Email:</strong> ${donorEmail}</p>
        <p><strong>Password:</strong> ${donorTempPassword}</p>
      </div>
      <p>You can log in at: <a href="https://donation.anaraskills.org/login" style="color: #007bff;">https://donation.anaraskills.org/login</a></p>
      `
        : `
      <p>You can log in to our donor portal to view the donation status and history:</p>
      <div style="background: #f8f9fa; padding: 10px; border-radius: 5px;">
        <p><strong>Email:</strong> ${donorEmail}</p>
      </div>
      <p>Log in at: <a href="https://donation.anaraskills.org/login" style="color: #007bff;">https://donation.anaraskills.org/login</a></p>
      `
    }
    <p>If you have any questions, feel free to reach out to our support team.</p>
    <p>Thank you for donating to Anara Skills Foundation!</p>
    <hr style="border: none; border-top: 1px solid #ddd;">
    <p style="text-align: center; font-size: 12px; color: #888;">This is an automated email, please do not reply.</p>
  </div>`;
  
  const mailOptions = {
    from: "donors@anaraskills.org",
    to: donorEmail.toLowerCase(),
    subject: "Anara Skills Foundation - Donation Status",
    html: emailHtml,
  };

  try {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.SMTP_DONOR_MAIL,
        pass: process.env.SMTP_DONOR_PASSWORD,
      },
    });
    await transporter.sendMail(mailOptions);
    console.log("Donation email sent to:", donorEmail);
  } catch (error) {
    console.log("Error sending email:", error);
  }

  res.status(201).json({
    success: true,
    message: "Successfully created donation record",
  });
});

/* Login */
export const login = catchAsyncError(async (req, res, next) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return next(new ErrorHandler("Email and password are required.", 400));
  }

  const donor = await Donor.findOne({ email: email.toLowerCase() }).select(
    "+password"
  );
  if (!donor) {
    return next(new ErrorHandler("Invalid email or password.", 400));
  }

  const isPasswordMatched = await donor.comparePassword(password);
  if (!isPasswordMatched) {
    return next(new ErrorHandler("Invalid email or password.", 400));
  }

  const token = donor.generateToken();
  res
    .status(200)
    .cookie("token", token, {
      expires: new Date(
        Date.now() + process.env.COOKIE_EXPIRE * 24 * 60 * 60 * 1000
      ),
      httpOnly: true,
    })
    .json({
      success: true,
      message: "Donor successfully logged in",
    });
});

/* Logout */
export const logout = catchAsyncError(async (req, res, next) => {
  res
    .status(200)
    .clearCookie("token", {
      httpOnly: true,
    })
    .json({
      success: true,
      message: "Donor successfully logged out",
    });
});

/* Helper function to format date as DD-MM-YYYY */
const timeFormatter = (localeDateStringDate) => {
  const dateParts = localeDateStringDate.split("/");
  return `${dateParts[1].padStart(2, "0")}/${dateParts[0].padStart(2, "0")}/${
    dateParts[2]
  }`;
};

/* Get donor profile */
export const getDonorProfile = catchAsyncError(async (req, res, next) => {
  const donor = await Donor.findById(req.user._id).populate("donations");
  if (!donor) {
    return next(new ErrorHandler("Donor not found", 404));
  }

  res.status(200).json({
    success: true,
    donor: {
      id: donor._id,
      name: donor.name,
      email: donor.email,
      phone: donor.phone,
      donations: donor.donations.map((donation) => {
        return {
          id: donation._id,
          transactionId: donation.transactionId,
          date: donation.date,
          amount: donation.donationAmount,
          status: donation.status,
        };
      }),
    },
  });
});

/* Generate donation PDF */
export const generate80G = catchAsyncError(async (req, res, next) => {
  const donor = req.user;
  if (!donor) {
    return next(new ErrorHandler("Donor not found", 404));
  }

  const donationId = req.params.donationId;
  if (!donationId) {
    return next(new ErrorHandler("Donation ID is required", 400));
  }

  const donation = await Donation.findById(donationId);
  if (!donation) {
    return next(new ErrorHandler("Donation record not found", 404));
  }

  // Check if donation is approved
  if (donation.status !== "Verified") {
    return next(new ErrorHandler("Donation is not approved yet", 400));
  }

  const date = timeFormatter(donation.date.toLocaleDateString());

  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();

  // Layout constants - now using full width for content
  const mx = 15; // page margin
  const contentWidth = pageWidth - 2 * mx; // Full width content area
  const contentX = mx; // Content starts at left margin

  let y = 20;
  const lineHeight = 6;

  // ===== HEADER SECTION =====
  // Header background (light gray)
  doc.setFillColor(240, 240, 240);
  doc.rect(0, 0, pageWidth, 45, "F");

  // Add actual logo
  doc.addImage(logo, "PNG", mx, 10, 25, 25);

  // Foundation name and details
  doc.setFontSize(24);
  doc.setFont("helvetica", "bold");
  doc.text("ANARA SKILLS FOUNDATION", mx + 32, 25);

  y = 55; // Start content after header

  // ===== MAIN CONTENT - CENTERED =====

  // Add PAN above the document title (right aligned)
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  const panText = "PAN: ABBCA5151B";
  const panWidth = doc.getTextWidth(panText);
  doc.text(panText, pageWidth - mx - panWidth, y);
  y += lineHeight + 5;

  // Document title - centered
  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  const title = "DONATION RECEIPT & TAX EXEMPTION CERTIFICATE";
  const titleLines = doc.splitTextToSize(title, contentWidth);
  titleLines.forEach((line) => {
    const textWidth = doc.getTextWidth(line);
    doc.text(line, contentX + (contentWidth - textWidth) / 2, y);
    y += lineHeight;
  });
  y += 10;

  // Receipt details
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");

  const receiptNumber = `ASF/2025-26/${(donation.receiptNumber || 1)
    .toString()
    .padStart(4, "0")}`;

  doc.text(`Receipt No: ${receiptNumber}`, contentX, y);
  const dateText = `Date: ${date}`;
  const dateWidth = doc.getTextWidth(dateText);
  doc.text(dateText, contentX + contentWidth - dateWidth, y);
  y += lineHeight;

  // Recipient
  doc.text("To: Anara Skills Foundation", contentX, y);
  y += lineHeight + 5;

  // Donor details
  const donorDetails = [
    `Name of Donor: ${donor.name}`,
    `Address: ${donor.address}`,
    `Mobile No: +91 ${donor.phone}`,
    `Email: ${donor.email}`,
    `PAN: ${donor.PAN}`,
    `Transaction ID: ${donation.transactionId}`,
    `Type of Donor: ${donation.donorType}`,
  ];

  donorDetails.forEach((detail) => {
    const detailLines = doc.splitTextToSize(detail, contentWidth);
    detailLines.forEach((line) => {
      doc.text(line, contentX, y);
      y += lineHeight;
    });
  });

  y += 5;

  // Thank you message
  const thankYouText = `On behalf of Anara Skills Foundation, we sincerely thank you for your generous support in "Building Skills and Shaping Tomorrow."`;
  const thankYouLines = doc.splitTextToSize(thankYouText, contentWidth);
  thankYouLines.forEach((line) => {
    doc.text(line, contentX, y);
    y += lineHeight;
  });
  y += 5;

  // Donation amount acknowledgment
  const amountInWords = toWords.convert(donation.donationAmount);
  const acknowledgmentText = `We acknowledge the receipt of your donation of Rs. ${donation.donationAmount} (${amountInWords}) on ${date}.`;
  const acknowledgmentLines = doc.splitTextToSize(
    acknowledgmentText,
    contentWidth
  );
  acknowledgmentLines.forEach((line) => {
    doc.text(line, contentX, y);
    y += lineHeight;
  });
  y += 5;

  // Impact message
  const impactText =
    "Your contribution plays a vital role in empowering individuals through skill development and strengthening the nation's workforce.";
  const impactLines = doc.splitTextToSize(impactText, contentWidth);
  impactLines.forEach((line) => {
    doc.text(line, contentX, y);
    y += lineHeight;
  });
  y += 5;

  // Closing
  doc.setFont("helvetica", "bold");
  doc.text("Thank you for your support!", contentX, y);
  y += lineHeight;

  doc.setFont("helvetica", "normal");
  doc.text("Warm regards,", contentX, y);
  y += 3;

  // Signature
  const signatureWidth = 25;
  doc.addImage(sign, "PNG", mx, y, signatureWidth, 20);
  y += 25;

  doc.setFont("helvetica", "bold");
  const signatoryText = "Anara Skills Foundation";
  doc.text(signatoryText, mx, y);
  y += 10;

  // Footer note
  doc.line(contentX, y, contentX + contentWidth, y);
  y += 8;

  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  const noteText =
    "Note: Donations to Anara Skills Foundation qualify for tax exemption under Section 80G (5) of the Income Tax Act of India, vide Document Identification No: ABBCA5151BF2025101 and Unique Registration No: ABBCA5151BF20251, valid from AY 2025-26 to AY 2027-28, as per approval dated January 14, 2025.";
  const noteLines = doc.splitTextToSize(noteText, contentWidth);
  noteLines.forEach((line) => {
    doc.text(line, contentX, y);
    y += 4;
  });

  y += 15;

  // ===== BOARD OF DIRECTORS - HORIZONTAL AT BOTTOM =====
  // Board of Directors section background
  doc.setFillColor(248, 249, 250); // Light gray background
  const boardSectionHeight = 20;
  doc.rect(
    0,
    pageHeight - boardSectionHeight - 10,
    pageWidth,
    boardSectionHeight + 10,
    "F"
  );

  // Section title
  y = pageHeight - boardSectionHeight;

  // Board members in horizontal layout
  const boardMembers = [
    { name: "Subodh Saxena", title: "Founder & CEO" },
    { name: "Sumita Saxena", title: "Founder & CPO" },
    { name: "Dipa Padmakumar", title: "Founder & COO" },
    { name: "Baiju K J", title: "Founder & CTO" },
    { name: "Shruti Lokre", title: "Founder & CLO" },
  ];

  const memberWidth =
    (contentWidth - (boardMembers.length - 1) * 5) / boardMembers.length; // Width per member with gaps
  let memberX = contentX;

  boardMembers.forEach((member, index) => {
    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");

    // Member name - centered in their column
    const nameWidth = doc.getTextWidth(member.name);
    const nameX = memberX + (memberWidth - nameWidth) / 2;
    doc.text(member.name, nameX, y);

    // Member title - centered in their column
    doc.setFontSize(6);
    doc.setFont("helvetica", "normal");
    const titleLines = doc.splitTextToSize(member.title, memberWidth);
    titleLines.forEach((line, lineIndex) => {
      const lineWidth = doc.getTextWidth(line);
      const lineX = memberX + (memberWidth - lineWidth) / 2;
      doc.text(line, lineX, y + 4 + lineIndex * 3);
    });

    memberX += memberWidth + 5; // Move to next member position
  });

  // Footer address
  y = pageHeight - 5;
  doc.setFontSize(7);
  doc.setFont("helvetica", "bold");
  const footerText =
    "CIN: U88900KA2024NPL193940 | Website: www.anaraskills.org";
  const footerWidth = doc.getTextWidth(footerText);
  doc.text(footerText, (pageWidth - footerWidth) / 2, y);

  // Send PDF as response
  const pdfBuffer = doc.output("arraybuffer");
  res.set({
    "Content-Type": "application/pdf",
    "Content-Disposition": 'inline; filename="80g_certificate.pdf"',
  });
  res.send(Buffer.from(pdfBuffer));
});

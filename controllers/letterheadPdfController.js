import puppeteer from "puppeteer";
import { cloudinaryInstance } from "../config/cloudinary.js";
import PDFFile from "../models/pdfFile.js";
import fs from "fs/promises";
import path from "path";
import nodemailer from "nodemailer";
import axios from "axios";
import SentMessage from "../models/messageModel.js";
import { LetterHead } from "../models/letterHeadModel.js";

export const generateLetterheadPDF = async (req, res) => {
  console.log("📝 PDF Generation triggered");

  try {
    const { htmlContent, subject, letterHeadId } = req.body;

    if (!htmlContent || typeof htmlContent !== "string") {
      return res
        .status(400)
        .json({ status: false, error: "Valid HTML content is required" });
    }

    // Launch Puppeteer
    const browser = await puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });

    const page = await browser.newPage();

    // Prepare full HTML
    const fullHtml = generateFullHtml(htmlContent);

    // Set content and wait for rendering
    await page.setContent(fullHtml, { waitUntil: "networkidle0" });

    // Debugging rendered content size
    // const contentSize = await page.evaluate(() => {
    //   const { offsetWidth, offsetHeight } = document.body;
    //   return { width: offsetWidth, height: offsetHeight };
    // });
    // console.log("Rendered Content Size:", contentSize);

    // Generate PDF
    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: generateHeaderHtml(),
      margin: { top: "0px", right: "0px", bottom: "0px", left: "0px" },
    });

    await browser.close();

    if (!pdfBuffer || pdfBuffer.length === 0) {
      throw new Error("Generated PDF buffer is empty");
    }

    // Temporary directory setup
    const tmpDir = path.resolve("./tmp");
    await fs.mkdir(tmpDir, { recursive: true });

    const tempPath = path.join(tmpDir, `${Date.now()}-letterhead.pdf`);
    await fs.writeFile(tempPath, pdfBuffer);

    // Upload to Cloudinary
    const uploadResult = await cloudinaryInstance.uploader.upload(tempPath, {
      resource_type: "raw",
      folder: "letterheads",
    });

    // Remove temporary file
    await fs.unlink(tempPath);

    // Save metadata to the database
    const pdfRecord = await PDFFile.create({
      subject,
      cloudinary_url: uploadResult.secure_url,
      public_id: uploadResult.public_id,
      letter_head_id: letterHeadId,
    });

    // Respond with the Cloudinary URL
    res.status(201).json({
      message: "PDF generated successfully",
      status: true,
      url: uploadResult.secure_url,
    });
  } catch (err) {
    console.error("❌ PDF Generation Error:", err.message);
    res.status(500).json({ status: false, error: "Failed to generate PDF" });
  }
};

export const editLetterheadPDF = async (req, res) => {
  console.log("✏️ PDF Edit triggered");

  try {
    const { htmlContent, subject, letterHeadId } = req.body;

    if (!htmlContent || typeof htmlContent !== "string") {
      return res.status(400).json({ error: "Valid HTML content is required" });
    }

    console.log(`Editing PDF with ID: ${letterHeadId}`);
    console.log(`Subject: ${subject}`);

    // Check if the PDF exists in the database
    const existingPDF = await PDFFile.findOne({ letter_head_id: letterHeadId });
    if (!existingPDF) {
      return res.status(404).json({ error: "PDF not found" });
    }

    console.log(`Found existing PDF with public_id: ${existingPDF.public_id}`);

    // Launch Puppeteer
    const browser = await puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });

    const page = await browser.newPage();

    // Prepare full HTML content with A4 styling
    const fullHtml = generateFullHtml(htmlContent);

    await page.setContent(fullHtml, { waitUntil: "networkidle0" });

    // Generate new PDF buffer
    const pdfBuffer = await page.pdf({
      format: "A4",
      printBackground: true,
      margin: { top: "0px", right: "0px", bottom: "0px", left: "0px" },
      displayHeaderFooter: true,
      headerTemplate: generateHeaderHtml(),
    });

    await browser.close();

    if (!pdfBuffer || pdfBuffer.length === 0) {
      throw new Error("Generated PDF buffer is empty");
    }

    // Ensure tmp directory exists
    const tmpDir = path.resolve("./tmp");
    await fs.mkdir(tmpDir, { recursive: true });

    const tempPath = path.join(tmpDir, `${Date.now()}_edit.pdf`);
    await fs.writeFile(tempPath, pdfBuffer);

    // Delete the old PDF from Cloudinary
    if (existingPDF.public_id) {
      console.log(
        `Deleting old Cloudinary file with public_id: ${existingPDF.public_id}`
      );
      await cloudinaryInstance.uploader.destroy(existingPDF.public_id, {
        resource_type: "raw",
      });
    }

    // Upload the new PDF to Cloudinary
    const uploadResult = await cloudinaryInstance.uploader.upload(tempPath, {
      resource_type: "raw",
      folder: "letterheads",
    });

    // Clean up temporary file
    await fs.unlink(tempPath);

    // Update the existing PDF record
    existingPDF.subject = subject || existingPDF.subject;
    existingPDF.cloudinary_url = uploadResult.secure_url;
    existingPDF.public_id = uploadResult.public_id;
    await existingPDF.save();

    // Respond with the updated PDF URL
    res.status(200).json({
      message: "PDF updated successfully",
      url: uploadResult.secure_url,
    });
  } catch (err) {
    console.error("❌ PDF Edit Error:", err.message);
    res.status(500).json({ error: "Failed to update PDF" });
  }
};

export const sendMail = async (req, res) => {
  const { email, subject, message, cloudinaryUrl, letterHeadId } = req.body;
  console.log("Sending email...");
  try {
    if (!email || !subject || !message || !cloudinaryUrl || !letterHeadId) {
      return res.status(400).json({
        error:
          "All fields (email, subject, message, cloudinaryUrl) are required.",
      });
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({ error: "Invalid email format." });
    }

    const response = await axios.get(cloudinaryUrl, {
      responseType: "arraybuffer",
    });
    const pdfBuffer = Buffer.from(response.data, "binary");

    const mailOptions = {
      from: process.env.SMTP_MAIL,
      to: email,
      subject: subject,
      text: message,
      headers: {
        "X-Priority": "3",
        "X-MSMail-Priority": "Normal",
        Importance: "Normal",
      },
      attachments: [
        {
          filename: "letterhead.pdf",
          content: pdfBuffer,
          contentType: "application/pdf",
        },
      ],
    };

    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: process.env.SMTP_MAIL,
        pass: process.env.SMTP_PASSWORD,
      },
    });

    await transporter.sendMail(mailOptions);

    const letterHead = await LetterHead.findById({ _id: letterHeadId });
    if (!letterHead) {
      return res.status(400).json({ message: "Letterhead not found" });
    }
    letterHead.isSent = true;
    await letterHead.save();

    console.log("Email sent successfully.");

    await SentMessage.create({
      email,
      subject,
      message,
      cloudinaryUrl,
    });

    res.status(200).json({ message: "Email sent successfully." });
  } catch (err) {
    console.error("❌ Email Error:", err);
    res.status(500).json({ error: "Failed to send email" });
  }
};

export const getSentMessages = async (req, res) => {
  try {
    const { email } = req.body;

    let query = {};
    if (email) {
      query.email = email;
    }

    const sentMessages = await SentMessage.find(query);
    res.status(200).json(sentMessages);
  } catch (err) {
    console.error("❌ Get Sent Messages Error:", err);
    res.status(500).json({ error: "Failed to get sent messages" });
  }
};

export const getLetterHeads = async (req, res) => {
  try {
    const { id } = req.body;
    let query = {};
    if (id) {
      query._id = id;
    }
    const letterheads = await PDFFile.find(query);
    res.status(200).json(letterheads);
  } catch (err) {
    console.error("❌ Get Letterheads Error:", err);
    res.status(500).json({ error: "Failed to get letterheads" });
  }
};

/* Testing purpose only. */
export const viewLetterHead = async (req, res) => {
  try {
    const htmlContent = "<div></div>";
    if (!htmlContent || typeof htmlContent !== "string") {
      return res.status(400).json({ error: "Valid HTML content is required" });
    }

    // Launch Puppeteer
    const browser = await puppeteer.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-setuid-sandbox"],
    });

    const page = await browser.newPage();

    // Prepare full HTML content with A4 styling
    const fullHtml = generateFullHtml(htmlContent);

    await page.setContent(fullHtml, { waitUntil: "networkidle0" });

    const pdfBuffer = await page.pdf({
      format: "A4",
      displayHeaderFooter: true,
      headerTemplate: generateHeaderHtml(),
      printBackground: true,
    });

    await browser.close();

    if (!pdfBuffer || pdfBuffer.length === 0) {
      throw new Error("Generated PDF buffer is empty");
    }

    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", "inline; filename=letterhead.pdf");
    res.send(Buffer.from(pdfBuffer));
  } catch (err) {
    console.error("❌ View Letterhead Error:", err.message);
    res.status(500).json({ error: "Failed to view letterhead" });
  }
};

/* Generates full HTML from the htmlContent received from frontend (styled for A4 size) */
const generateFullHtml = (htmlContent) => {
  return `
      <!DOCTYPE html>
      <html lang="en">
        <head>
          <meta charset="UTF-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1.0" />
          <title>Letterhead</title>
          <link href="https://cdn.jsdelivr.net/npm/tailwindcss@2.2.19/dist/tailwind.min.css" rel="stylesheet">
          <style>
            @page :first {
              size: A4;
              padding-top: 0mm;
            }
            @page {
            padding-top: 15mm;
            padding-bottom: 15mm;
            }
            body {
              font-family: Arial, sans-serif;
              width: 210mm;
              box-sizing: border-box;
            }
          </style>
        </head>
        <body>
          <div class="content">${htmlContent}</div>
        </body>
      </html>
    `;
};

/* Generates full HTML for headerTemplate */
const generateHeaderHtml = () => {
  const directors = [
    {
      name: "Subodh Saxena",
      title: "Founder & Chief Executive Officer (CEO)",
    },
    { name: "Sumita Saxena", title: "Founder & Chief People Officer (CPO)" },
    {
      name: "Dipa Padmakumar",
      title: "Founder & Chief Operating Officer (COO)",
    },
    { name: "Baiju K J", title: "Founder & Chief Technology Officer (CTO)" },
    { name: "Shruti Lokre", title: "Founder & Chief Legal Officer (CLO)" },
  ];

  // Generate new PDF buffer
  const directorsHTML = directors
    .map(
      (director) => `
    <div style="margin-bottom: 160px; font-size: 10px;">
      <div style="font-weight: bold; font-size: 18px;">${director.name}</div>
      <div style="font-size: 10px; color: #666; line-height: 1.2;">${director.title}</div>
    </div>
  `
    )
    .join("");

  return `
    <style>
      html {
        -webkit-print-color-adjust: exact;
      }
      .directors-container {
        position: absolute;
        left: 0mm;
        top: 50mm;
        width: 55mm;
        padding-left: 25px;
        background: white;
        font-family: Arial, sans-serif;
        border-right: 4px solid rgb(229, 231, 235);
        z-index: 0;
      }
    </style>
    <div class="directors-container">
      ${directorsHTML}
    </div>
  `;
};

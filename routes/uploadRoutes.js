import express from "express";
import multer from "multer";
import {
  uploadImage,
  deleteImage,
  getImages,
  editImage,
  deleteFile,
  getFiles,
  uploadDocFile,
  getDocuments,
  createLetterHead,
  editLetterHead,
} from "../controllers/uploadController.js";
import { isAdminAuthenticated } from "../middlewares/authAdmin.js";

const router = express.Router();
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB in bytes
  },
  fileFilter: (req, file, cb) => {
    if (
      file.mimetype === "image/jpeg" ||
      file.mimetype === "image/png" ||
      file.mimetype === "image/jpg"
    ) {
      cb(null, true);
    } else {
      cb(new Error("Only JPEG, JPG, and PNG files are allowed!"), false);
    }
  },
});

const fileUpload = multer({
  storage,
  // No file size or type restrictions for files
  limits: {
    fileSize: 100 * 1024 * 1024, // Optional: 100 MB max file size
  },
});
// Signature routes
router.post(
  "/upload",
  isAdminAuthenticated,
  upload.single("image"),
  uploadImage
);
router.delete("/delete/:public_id(*)", isAdminAuthenticated, deleteImage);
router.get("/list", isAdminAuthenticated, getImages);
router.put(
  "/edit/:public_id(*)",
  isAdminAuthenticated,
  upload.single("image"),
  editImage
);

// Letter head routes
router.post(
  "/create-letterhead",
  isAdminAuthenticated,
  fileUpload.any(),
  createLetterHead
);
router.delete("/delete-file/:id", isAdminAuthenticated, deleteFile);
router.get("/list-files", isAdminAuthenticated, getFiles);
router.put(
  "/edit-letterhead/:id",
  isAdminAuthenticated,
  fileUpload.any(),
  editLetterHead
);

// Document routes
router.post(
  "/upload-documents",
  isAdminAuthenticated,
  fileUpload.single("documents"),
  uploadDocFile
);
router.get("/list-documents", isAdminAuthenticated, getDocuments);

export default router;

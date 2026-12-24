import multer from 'multer';
import path from 'path';

export const ALLOWED_EXTENSIONS = [
  '.pdf',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.txt',
  '.jpg',
  '.jpeg',
  '.png'
];

export const ALLOWED_MIME_TYPES = [
  'application/pdf',
  'application/x-pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain',
  'text/x-plain',
  'image/jpeg',
  'image/pjpeg',
  'image/png',
  'image/x-png',
  'application/octet-stream'
];

export const EXTENSION_TO_MIME = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.ppt': 'application/vnd.ms-powerpoint',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.txt': 'text/plain',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png'
};

export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

const storage = multer.memoryStorage();

const fileFilter = (req, file, cb) => {
  if (!file.originalname || file.originalname.includes('\0')) {
    const error = new Error('File name contains invalid characters');
    error.statusCode = 400;
    return cb(error, false);
  }

  const ext = path.extname(file.originalname).toLowerCase();
  // Strip optional MIME parameters such as "; charset=utf-8"
  const mime = (file.mimetype || '').split(';')[0].trim().toLowerCase();

  if (!ALLOWED_EXTENSIONS.includes(ext) || !ALLOWED_MIME_TYPES.includes(mime)) {
    const error = new Error('File type not supported. Allowed types: PDF, DOC, DOCX, PPT, PPTX, TXT, JPG, JPEG, PNG');
    error.statusCode = 400;
    return cb(error, false);
  }

  // Normalize generic/legacy browser MIME types so S3 serves the proper Content-Type
  if (
    mime === 'application/octet-stream' ||
    mime === 'application/x-pdf' ||
    mime === 'image/pjpeg' ||
    mime === 'image/x-png' ||
    mime === 'text/x-plain'
  ) {
    file.mimetype = EXTENSION_TO_MIME[ext] || mime;
  } else {
    file.mimetype = mime;
  }

  cb(null, true);
};

export const upload = multer({
  storage,
  limits: {
    fileSize: MAX_FILE_SIZE
  },
  fileFilter
});

export default upload;

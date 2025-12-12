const AWS = require('aws-sdk');
const fs = require('fs');
const path = require('path');

// Configure AWS SDK
const s3Config = {
  accessKeyId: process.env.AWS_ACCESS_KEY_ID,
  secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
  region: process.env.AWS_REGION || 'us-east-1'
};

// Only create S3 instance if AWS credentials are provided
const s3 = process.env.AWS_ACCESS_KEY_ID ? new AWS.S3(s3Config) : null;
const bucketName = process.env.AWS_S3_BUCKET;
const s3Prefix = process.env.JOB_RESULTS_S3_PREFIX || 'job-results/';

class S3Uploader {
  constructor() {
    this.isConfigured = Boolean(s3 && bucketName);
    
    if (!this.isConfigured) {
      console.warn('⚠️ S3 not configured - files will be stored locally');
    } else {
      console.log('✅ S3 uploader configured for bucket:', bucketName);
    }
  }

  /**
   * Upload a file stream to S3
   * @param {Stream} stream - File stream to upload
   * @param {string} key - S3 object key
   * @param {Object} options - Upload options
   * @returns {Promise<Object>} Upload result with key and URLs
   */
  async uploadStream(stream, key, options = {}) {
    if (!this.isConfigured) {
      throw new Error('S3 not configured - cannot upload stream');
    }

    const fullKey = s3Prefix + key;
    const {
      contentType = 'application/octet-stream',
      metadata = {},
      tagging,
      expirationDays = parseInt(process.env.JOB_RESULT_RETENTION_DAYS) || 7
    } = options;

    const uploadParams = {
      Bucket: bucketName,
      Key: fullKey,
      Body: stream,
      ContentType: contentType,
      Metadata: {
        uploadedAt: new Date().toISOString(),
        ...metadata
      }
    };

    // Add lifecycle/expiration tags if specified
    if (expirationDays > 0) {
      uploadParams.Tagging = `ExpirationDays=${expirationDays}`;
    }
    
    if (tagging) {
      uploadParams.Tagging = tagging;
    }

    try {
      console.log(`📤 Starting S3 upload: ${fullKey}`);
      const result = await s3.upload(uploadParams).promise();
      
      // Generate presigned download URL (valid for 24 hours)
      const downloadUrl = await this.getPresignedUrl(fullKey, 24 * 60 * 60);
      
      console.log(`✅ S3 upload completed: ${fullKey}`);
      
      return {
        success: true,
        key: fullKey,
        location: result.Location,
        downloadUrl,
        bucket: bucketName,
        etag: result.ETag
      };
      
    } catch (error) {
      console.error(`❌ S3 upload failed: ${fullKey}`, error.message);
      throw new Error(`S3 upload failed: ${error.message}`);
    }
  }

  /**
   * Upload a local file to S3
   * @param {string} filePath - Local file path
   * @param {string} key - S3 object key
   * @param {Object} options - Upload options
   * @returns {Promise<Object>} Upload result
   */
  async uploadFile(filePath, key, options = {}) {
    if (!this.isConfigured) {
      throw new Error('S3 not configured - cannot upload file');
    }

    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }

    const fileStream = fs.createReadStream(filePath);
    const stats = fs.statSync(filePath);
    
    const uploadOptions = {
      ...options,
      metadata: {
        ...options.metadata,
        originalFileName: path.basename(filePath),
        fileSize: stats.size.toString()
      }
    };

    return this.uploadStream(fileStream, key, uploadOptions);
  }

  /**
   * Generate presigned download URL
   * @param {string} key - S3 object key
   * @param {number} expiresIn - URL expiration in seconds
   * @returns {Promise<string>} Presigned URL
   */
  async getPresignedUrl(key, expiresIn = 3600) {
    if (!this.isConfigured) {
      throw new Error('S3 not configured - cannot generate presigned URL');
    }

    try {
      const url = await s3.getSignedUrlPromise('getObject', {
        Bucket: bucketName,
        Key: key,
        Expires: expiresIn
      });
      
      return url;
    } catch (error) {
      console.error(`❌ Failed to generate presigned URL for ${key}:`, error.message);
      throw new Error(`Failed to generate download URL: ${error.message}`);
    }
  }

  /**
   * Delete object from S3
   * @param {string} key - S3 object key
   * @returns {Promise<Object>} Deletion result
   */
  async deleteObject(key) {
    if (!this.isConfigured) {
      throw new Error('S3 not configured - cannot delete object');
    }

    try {
      const result = await s3.deleteObject({
        Bucket: bucketName,
        Key: key
      }).promise();
      
      console.log(`🗑️ S3 object deleted: ${key}`);
      return { success: true, key };
      
    } catch (error) {
      console.error(`❌ Failed to delete S3 object ${key}:`, error.message);
      throw new Error(`Failed to delete file: ${error.message}`);
    }
  }

  /**
   * Check if object exists in S3
   * @param {string} key - S3 object key
   * @returns {Promise<boolean>} True if object exists
   */
  async objectExists(key) {
    if (!this.isConfigured) {
      return false;
    }

    try {
      await s3.headObject({
        Bucket: bucketName,
        Key: key
      }).promise();
      
      return true;
    } catch (error) {
      if (error.statusCode === 404) {
        return false;
      }
      throw error;
    }
  }

  /**
   * Get local file storage path
   * @param {string} filename - File name
   * @returns {string} Local file path
   */
  getLocalPath(filename) {
    const tmpDir = path.join(process.cwd(), 'tmp', 'job-results');
    
    // Ensure directory exists
    if (!fs.existsSync(tmpDir)) {
      fs.mkdirSync(tmpDir, { recursive: true });
    }
    
    return path.join(tmpDir, filename);
  }

  /**
   * Clean up local files older than specified days
   * @param {number} daysOld - Age threshold in days
   */
  async cleanupLocalFiles(daysOld = 7) {
    const tmpDir = path.join(process.cwd(), 'tmp', 'job-results');
    
    if (!fs.existsSync(tmpDir)) {
      return;
    }

    const cutoffTime = Date.now() - (daysOld * 24 * 60 * 60 * 1000);
    const files = fs.readdirSync(tmpDir);
    
    let deletedCount = 0;
    
    for (const file of files) {
      const filePath = path.join(tmpDir, file);
      const stats = fs.statSync(filePath);
      
      if (stats.mtime.getTime() < cutoffTime) {
        try {
          fs.unlinkSync(filePath);
          deletedCount++;
        } catch (error) {
          console.error(`❌ Failed to delete local file ${filePath}:`, error.message);
        }
      }
    }
    
    if (deletedCount > 0) {
      console.log(`🧹 Cleaned up ${deletedCount} old local files`);
    }
  }
}

// Export singleton instance
module.exports = new S3Uploader();
# Background Worker System Integration Guide

## Overview
This document provides complete setup instructions for the FUNKY FOX e-commerce background worker system using Bull + Redis for handling long-running tasks like CSV exports, bulk operations, and email broadcasting.

## Prerequisites
- Node.js 16+ and npm
- Redis server (local or cloud)
- MongoDB (already configured)
- AWS S3 (optional, for file storage)

## Installation

### 1. Install Dependencies
```bash
cd backend
npm install bull ioredis csv-stringify aws-sdk
npm install --save-dev bull-board  # Optional: Web UI for queue monitoring
```

### 2. Environment Variables
Add these to your `.env` file:

```bash
# Redis Configuration
REDIS_URL=redis://localhost:6379
# Or individual Redis settings:
REDIS_HOST=localhost
REDIS_PORT=6379
REDIS_PASSWORD=

# AWS S3 Configuration (Optional)
AWS_S3_BUCKET=your-bucket-name
AWS_ACCESS_KEY_ID=your-access-key
AWS_SECRET_ACCESS_KEY=your-secret-key
AWS_REGION=us-east-1

# Job Configuration
JOB_RESULTS_S3_PREFIX=job-results/
JOB_RESULT_RETENTION_DAYS=7
JOB_CONCURRENCY=3
MAX_EXPORT_CONCURRENCY=2
MAX_DELETE_CONCURRENCY=1
MAX_EMAIL_CONCURRENCY=5

# Worker Health Check (Optional)
WORKER_HEALTH_PORT=3001

# Safety Controls
ENABLE_PERMANENT_DELETE=false  # Set to 'true' to enable permanent deletion

# Email Configuration (for email worker)
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_SECURE=false
EMAIL_USER=your-email@gmail.com
EMAIL_PASS=your-app-password
EMAIL_FROM=noreply@funkyfox.com
```

## Running the System

### 1. Start Redis Server
```bash
# Local Redis (if installed)
redis-server

# Or use Docker
docker run -d -p 6379:6379 redis:alpine
```

### 2. Start Backend API Server
```bash
cd backend
npm run dev
# Server runs on http://localhost:5000
```

### 3. Start Worker Processes (Separate Terminal)
```bash
cd backend
npm run start:workers
# Workers will connect to Redis and start processing jobs
```

### 4. Start Frontend
```bash
cd ..  # Back to root directory
npm run dev
# Frontend runs on http://localhost:5173
```

## Usage Examples

### Create Export Job (API)
```bash
curl -X POST http://localhost:5000/api/jobs/export-csv \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN" \
  -d '{
    "filters": {
      "startDate": "2024-01-01",
      "endDate": "2024-12-31",
      "status": "completed"
    },
    "options": {
      "includeFields": ["orderId", "customerEmail", "total"]
    }
  }'
```

### Check Job Status
```bash
curl http://localhost:5000/api/jobs/JOB_ID/status \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN"
```

### Download Result
```bash
curl -L http://localhost:5000/api/jobs/JOB_ID/download \
  -H "Authorization: Bearer YOUR_ADMIN_TOKEN" \
  -o export.csv
```

## Frontend Integration

### Accessing Job Management
1. Log into admin panel: `/admin/login`
2. Navigate to:
   - **Export Jobs**: `/admin/jobs/export` - Create and monitor CSV exports
   - **All Jobs**: `/admin/jobs/list` - View all background jobs

### Export Jobs Page Features
- Filter orders by date, status, customer, amount
- Select specific fields to export
- Real-time progress monitoring
- Download completed exports
- Cancel running jobs

### Jobs List Page Features
- View all background jobs with status
- Filter by job type, status, admin
- Pagination for large job lists
- Download results and view details
- Cancel active jobs

## Architecture Details

### Queue Structure
- **Export CSV Queue**: Handles large CSV generation
- **Bulk Delete Queue**: Processes mass delete operations
- **Email Broadcast Queue**: Sends bulk emails

### File Storage
- **With S3**: Files uploaded to S3, download via presigned URLs
- **Without S3**: Files stored in `/tmp/job-results/`, served directly

### Job States
- **waiting**: Queued, not started
- **active**: Currently processing
- **completed**: Finished successfully
- **failed**: Error occurred
- **cancelled**: Manually cancelled

### Progress Tracking
- Real-time progress updates via database
- Chunked processing for large datasets
- Detailed logging and error handling

## Production Deployment

### Process Management
Use PM2 for production:

```bash
# Install PM2
npm install -g pm2

# Create ecosystem file
cat > ecosystem.config.js << EOF
module.exports = {
  apps: [
    {
      name: 'funkyfox-api',
      script: 'backend/server.js',
      instances: 1,
      env: {
        NODE_ENV: 'production',
        PORT: 5000
      }
    },
    {
      name: 'funkyfox-workers',
      script: 'backend/workers/workerStarter.js',
      instances: 2,
      env: {
        NODE_ENV: 'production',
        JOB_CONCURRENCY: 5
      }
    }
  ]
};
EOF

# Start services
pm2 start ecosystem.config.js
pm2 save
pm2 startup
```

### Redis in Production
Use managed Redis service:
- **AWS ElastiCache**: Set REDIS_URL to cluster endpoint
- **Redis Cloud**: Use connection string
- **Docker**: Use Redis container with persistence

### S3 Configuration
For production file storage:
1. Create S3 bucket with lifecycle rules
2. Set up IAM user with S3 permissions
3. Configure CORS for download access
4. Set retention policies via environment variables

### Monitoring
Optional Bull Board setup:
```javascript
// Add to server.js for queue monitoring UI
const { createBullBoard } = require('@bull-board/api');
const { BullAdapter } = require('@bull-board/api/bullAdapter');
const { ExpressAdapter } = require('@bull-board/express');

const serverAdapter = new ExpressAdapter();
createBullBoard({
  queues: [
    new BullAdapter(exportCsvQueue),
    new BullAdapter(bulkDeleteQueue),
    new BullAdapter(emailBroadcastQueue),
  ],
  serverAdapter,
});

serverAdapter.setBasePath('/admin/queues');
app.use('/admin/queues', serverAdapter.getRouter());
```

Access queue dashboard at: `http://localhost:5000/admin/queues`

## Testing

### 1. Basic Functionality Test
```bash
# Start all services
redis-server &
cd backend && npm run dev &
cd backend && npm run start:workers &
cd .. && npm run dev &

# Test export job creation
curl -X POST http://localhost:5000/api/jobs/export-csv \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $(YOUR_TOKEN)" \
  -d '{"filters":{"status":"pending"}}'

# Monitor job progress
JOB_ID="job_id_from_response"
curl http://localhost:5000/api/jobs/$JOB_ID/status \
  -H "Authorization: Bearer $(YOUR_TOKEN)"

# Download when complete
curl -L http://localhost:5000/api/jobs/$JOB_ID/download \
  -H "Authorization: Bearer $(YOUR_TOKEN)" -o test.csv
```

### 2. Error Handling Test
```bash
# Stop workers mid-job to test failure handling
pm2 stop funkyfox-workers

# Verify job status shows failure and retry behavior
curl http://localhost:5000/api/jobs/$JOB_ID/status
```

### 3. Bulk Delete Test
```bash
# Create bulk delete job
curl -X POST http://localhost:5000/api/jobs/bulk-delete \
  -H "Content-Type: application/json" \
  -H "Authorization: Bearer $(YOUR_TOKEN)" \
  -d '{"ids":["ORDER_ID_1","ORDER_ID_2"],"options":{"reason":"Test deletion"}}'
```

### 4. Job Cancellation Test
```bash
# Cancel running job
curl -X POST http://localhost:5000/api/jobs/$JOB_ID/cancel \
  -H "Authorization: Bearer $(YOUR_TOKEN)"
```

### 5. S3 Integration Test
```bash
# Set AWS credentials and test upload
export AWS_ACCESS_KEY_ID=your_key
export AWS_SECRET_ACCESS_KEY=your_secret
export AWS_S3_BUCKET=your_bucket

# Run export job and verify S3 upload
curl -X POST http://localhost:5000/api/jobs/export-csv \
  -H "Authorization: Bearer $(YOUR_TOKEN)" \
  -d '{"filters":{}}'

# Check S3 bucket for uploaded file
aws s3 ls s3://your-bucket/job-results/
```

## Troubleshooting

### Common Issues

**Redis Connection Failed**
```bash
# Check Redis status
redis-cli ping  # Should return PONG

# Check Redis logs
redis-cli monitor
```

**Workers Not Processing**
```bash
# Check worker logs
pm2 logs funkyfox-workers

# Verify Redis queues
redis-cli
> KEYS bull:*
> LLEN bull:export-csv:waiting
```

**File Download Issues**
```bash
# Check tmp directory permissions
ls -la backend/tmp/job-results/

# Verify S3 configuration
aws s3 ls s3://your-bucket/ --region your-region
```

**High Memory Usage**
- Reduce JOB_CONCURRENCY
- Implement chunk size limits
- Add memory monitoring alerts

### Performance Tuning

**For High Volume**:
- Increase Redis memory limit
- Scale workers horizontally
- Use Redis clustering
- Implement job result cleanup

**For Large Files**:
- Stream processing for CSV generation
- Use S3 multipart uploads
- Implement download resumption
- Add compression for exports

## Security Considerations

- Admin authentication required for all job endpoints
- Job access control by admin ID
- Secure S3 presigned URLs with expiration
- Rate limiting on job creation
- Input validation on all job parameters
- Audit logging for all job operations

## Maintenance

### Cleanup Tasks
```bash
# Clean old job results (automated)
node -e "require('./backend/models/JobResult').cleanup(7)"

# Clean old local files
find backend/tmp/job-results -name "*.csv" -mtime +7 -delete

# Clean Redis completed jobs (automatic via Bull settings)
# Monitor with: redis-cli MEMORY USAGE bull:export-csv
```

### Health Monitoring
```bash
# Worker health check
curl http://localhost:3001/health

# Queue statistics
curl http://localhost:5000/admin/queues  # If Bull Board enabled
```

This system provides enterprise-grade background job processing with full monitoring, error handling, and scalability for the FUNKY FOX e-commerce platform.
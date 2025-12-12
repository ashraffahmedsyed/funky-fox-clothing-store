# Environment Variables to Add to backend/.env

# Email Configuration (required for order notifications)
MAIL_HOST=smtp.gmail.com
MAIL_PORT=587
MAIL_USER=your-email@gmail.com
MAIL_PASS=your-app-password
MAIL_FROM=your-email@gmail.com

# Admin Notification Recipients (optional, comma-separated)
ADMIN_NOTIFICATION_EMAILS=admin1@example.com,admin2@example.com

# Frontend URL for email links (optional)
FRONTEND_URL=http://localhost:5173

# Additional Production Dependencies to Install
# npm install express-rate-limit (for rate limiting in production)

# Manual Testing Plan:
# 1. Test Bulk Status Update:
#    - Select multiple orders using checkboxes
#    - Choose a new status from bulk actions dropdown
#    - Click "Update Status" and verify orders are updated
#    - Check that email notifications are not sent for status updates

# 2. Test Bulk Delete:
#    - Select multiple orders
#    - Click "Delete Selected" 
#    - Confirm deletion in modal
#    - Verify orders are removed from list

# 3. Test CSV Export:
#    - Apply filters (status, date, search)
#    - Click "Export CSV"
#    - Verify CSV file downloads with filtered data
#    - Check CSV contains: Order ID, Date, Customer, Items, Totals, Status, Address

# 4. Test Email Notifications:
#    - Create a new order from frontend
#    - Verify admin receives notification email
#    - Verify customer receives confirmation email (if email provided)
#    - Check email content includes order details and admin link

# Security Notes:
# - All bulk endpoints are protected with verifyAdmin middleware
# - Input validation prevents empty arrays and invalid status values
# - CSV export streams data to prevent memory issues
# - Email credentials should never be logged or exposed to client
# - Consider implementing request body size limits and rate limiting for production